import { NextRequest, NextResponse } from 'next/server';
import { withApiErrors } from '@/lib/api-handler';
import { GROUPS, INPUTS, isFieldTested, type GroupKey } from '@/lib/trade-groups';

// Lowest live Steam listing per skin, in the owner's wallet currency (PHP).
// Read-only and anonymous. Each lookup is cached for 10 minutes by Next, and
// only 200s are cached, so skins Steam rate-limited are retried on next load.
export const maxDuration = 60;

const PHP = 12;
const USD = 1;

// One busy skin priced both ways gives Steam's own exchange rate. Fetched
// first and kept for 6 hours, so a rate limit can't take it away.
const RATE_SKIN = 'P250 | Lotus Imprint (Field-Tested)';

async function lowest(hashName: string, currency: number, revalidate = 600) {
  const q = new URLSearchParams({ appid: '730', country: 'PH', currency: String(currency), market_hash_name: hashName });
  try {
    const res = await fetch(`https://steamcommunity.com/market/priceoverview/?${q}`, {
      next: { revalidate }, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    // "P1,085.44" / "₱1,085.44" / "$10.89" -> cents
    const n = Number(String(body?.lowest_price ?? '').match(/\d[\d,]*(\.\d+)?/)?.[0].replace(/,/g, ''));
    return n > 0 ? { cents: Math.round(n * 100), at: Date.parse(res.headers.get('date') ?? '') || Date.now() } : null;
  } catch {
    return null;
  }
}

export const GET = withApiErrors(async (req: NextRequest) => {
  const group = req.nextUrl.searchParams.get('group') as GroupKey;
  if (group !== 'ft' && group !== 'mw') return NextResponse.json({ error: 'unknown group' }, { status: 400 });
  const names = Object.keys(INPUTS).filter((n) => isFieldTested(n) === (group === 'ft'))
    .map((n) => `${n} (${GROUPS[group].exterior})`);

  const [ratePhp, rateUsd] = await Promise.all([lowest(RATE_SKIN, PHP, 21600), lowest(RATE_SKIN, USD, 21600)]);
  const lows: Record<string, { cents: number; at: number } | null> = {};
  const queue = [...names];
  // Three at a time: Steam limits bursts per address.
  await Promise.all([0, 1, 2].map(async () => {
    for (let n = queue.shift(); n; n = queue.shift()) lows[n] = await lowest(n, PHP);
  }));

  return NextResponse.json({ lows, phpPerUsd: ratePhp && rateUsd ? ratePhp.cents / rateUsd.cents : null });
});
