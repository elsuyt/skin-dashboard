import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { withApiErrors } from '@/lib/api-handler';
import { limitCents, type SteamListing, type SteamSkin } from '@/lib/steam-listings';
import { GROUPS, INPUTS, isFieldTested, type GroupKey } from '@/lib/trade-groups';

// Cheapest live Steam listings per skin with their floats, in the owner's
// wallet currency (PHP). Read-only and anonymous; this never buys anything.
//
// Steam retired /listings/<name>/render/ (it now redirects to an HTML page).
// This is the lookup its own market page makes. eResult 10 means "busy, ask
// again" and arrives with HTTP 200, so it must be retried and never cached.
export const maxDuration = 60;

const PHP = 12;
const USD = 1;
const FRESH_MS = 5 * 60_000;
const PAGE = 20;
const MAX_PAGES = 5;
const BUDGET_MS = 42_000; // start nothing new after this; the app asks again for what is missing
const RATE_SKIN = 'P250 | Lotus Imprint (Field-Tested)';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface RawListing {
  listingid: string; unPricePerUnit: number; unFeePerUnit: number; eCurrency: number;
  description?: { market_hash_name?: string; market_bucket_group_id?: string };
  asset?: { asset_properties?: { propertyid: number; float_value?: number }[] };
}

// Steam sends at most 20 per request whatever `count` says.
async function fetchPage(hashName: string, start: number): Promise<{ listings: RawListing[]; more: boolean }> {
  const query = [{
    appid: 730, strItemName: hashName, disableGrouping: true,
    sort: { field: 0, direction: 0 }, count: PAGE, start,
  }];
  const url = `https://steamcommunity.com/market/actions?${new URLSearchParams({
    country: 'PH', currency: String(PHP), q: 'QueryListingsForItem', qp: JSON.stringify(query),
  })}`;
  for (let n = 0; n < 6; n++) {
    if (n) await wait(1500);
    const res = await fetch(url, {
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(9000),
      headers: { 'x-valve-request-type': 'queryAction' },
    });
    if (!res.ok) throw new Error(`Steam answered ${res.status}`);
    const { data } = await res.json();
    if (data?.eResult === 10) continue;
    if (data?.eResult !== 1) throw new Error(`Steam eResult ${data?.eResult}`);
    return { listings: data.listings, more: !!data.more };
  }
  throw new Error('Steam stayed busy');
}

async function fetchSkin(hashName: string): Promise<SteamSkin> {
  const found = new Map<string, SteamListing>();
  let page = hashName, more = true;
  for (let n = 0; more && n < MAX_PAGES; n++) {
    const res = await fetchPage(hashName, n * PAGE);
    more = res.more && res.listings.length > 0;
    for (const l of res.listings) {
      if (l.description?.market_hash_name !== hashName) continue;
      // A price in the wrong currency would make every comparison wrong.
      if (l.eCurrency !== PHP) throw new Error('Steam answered in another currency');
      page = l.description.market_bucket_group_id ?? page;
      const f = l.asset?.asset_properties?.find((p) => p.propertyid === 2)?.float_value;
      found.set(l.listingid, {
        id: l.listingid, cents: l.unPricePerUnit + l.unFeePerUnit,
        float: typeof f === 'number' && f > 0 && f < 1 ? f : null,
      });
    }
    // Steam's price order is off by up to ~1% (sellers list in many currencies),
    // so only stop once this page ends clearly past the limit.
    const prices = [...found.values()].map((l) => l.cents);
    const last = res.listings.at(-1);
    if (last && last.unPricePerUnit + last.unFeePerUnit > limitCents(Math.min(...prices)) * 1.02) break;
  }
  return { at: Date.now(), page, more, listings: [...found.values()].sort((a, b) => a.cents - b.cents) };
}

// The time slot is part of the key, so an old slot is a miss (unstable_cache
// would otherwise hand back the stale copy first). Throwing keeps failures out.
const cachedSkin = unstable_cache(
  async (hashName: string, slot: number) => { void slot; return fetchSkin(hashName); },
  ['steam-listings-v2'], { revalidate: 600 },
);

async function lowest(currency: number) {
  const q = new URLSearchParams({ appid: '730', country: 'PH', currency: String(currency), market_hash_name: RATE_SKIN });
  try {
    const res = await fetch(`https://steamcommunity.com/market/priceoverview/?${q}`, {
      next: { revalidate: 21600 }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    // "P1,085.44" / "$10.89"
    return Number(String((await res.json())?.lowest_price ?? '').match(/\d[\d,]*(\.\d+)?/)?.[0].replace(/,/g, '')) || null;
  } catch { return null; }
}

export const GET = withApiErrors(async (req: NextRequest) => {
  const group = req.nextUrl.searchParams.get('group') as GroupKey;
  if (group !== 'ft' && group !== 'mw') return NextResponse.json({ error: 'unknown group' }, { status: 400 });
  const queue = Object.keys(INPUTS).filter((n) => isFieldTested(n) === (group === 'ft'))
    .map((n) => `${n} (${GROUPS[group].exterior})`);

  // One skin priced both ways gives Steam's own exchange rate.
  const [php, usd] = await Promise.all([lowest(PHP), lowest(USD)]);
  const started = Date.now();
  const slot = Math.floor(started / FRESH_MS);
  const skins: Record<string, SteamSkin | null> = {};
  let limited = false;
  // Two at a time: Steam limits bursts per address.
  await Promise.all([0, 1].map(async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      const name = n;
      if (limited || Date.now() - started > BUDGET_MS) { skins[name] = null; continue; }
      skins[name] = await cachedSkin(name, slot).catch((e) => {
        console.warn('steam-listings', name, String(e));
        // Asking for the rest would only keep the limit alive.
        if (String(e).includes('answered 429')) limited = true;
        return null;
      });
    }
  }));
  return NextResponse.json({ skins, limited, phpPerUsd: php && usd ? php / usd : null });
});
