import { NextResponse } from 'next/server';
import { withApiErrors } from '@/lib/api-handler';
import { INPUTS, POOLS, WEARS } from '@/lib/trade-groups';
import { skinImage } from '@/lib/skin-images';
import type { PriceBook } from '@/lib/tradeup-math';

// Outcome prices from the same public mirror the bot already uses for CS.MONEY.
// Each file is ~5MB, over Next's fetch-cache limit, so only the few hundred
// names we need are kept, in memory, for 30 minutes per server instance.
const FEED = 'https://prices.csgotrader.app/latest';
const TTL = 30 * 60 * 1000;
export const maxDuration = 30;

interface Payload { asOf: number; prices: PriceBook; images: Record<string, string | null> }
let cache: { at: number; payload: Payload } | null = null;

const num = (x: unknown) => (typeof x === 'number' && isFinite(x) && x > 0 ? x : null);

async function feed(name: string) {
  const res = await fetch(`${FEED}/${name}.json`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`price feed ${name}: HTTP ${res.status}`);
  return { json: await res.json(), at: Date.parse(res.headers.get('last-modified') ?? '') || Date.now() };
}

export const GET = withApiErrors(async () => {
  if (!cache || Date.now() - cache.at > TTL) {
    try {
      const [steam, csfloat] = await Promise.all([feed('steam'), feed('csfloat')]);
      const skins = [...new Set(Object.values(POOLS).flat().map((o) => o.skin))];
      const prices: PriceBook = {};
      for (const skin of [...skins, ...Object.keys(INPUTS)]) {
        for (const wear of WEARS) {
          const key = `${skin} (${wear})`;
          const s = steam.json[key];
          const p = { steam: num(s?.last_24h) ?? num(s?.last_7d), csfloat: num(csfloat.json[key]?.price) };
          if (p.steam || p.csfloat) prices[key] = p;
        }
      }
      const images = Object.fromEntries([...skins, ...Object.keys(INPUTS)].map((s) => [s, skinImage(s)]));
      cache = { at: Date.now(), payload: { asOf: Math.min(steam.at, csfloat.at), prices, images } };
    } catch (err) {
      if (!cache) throw err; // older prices, with their own date, beat none
    }
  }
  return NextResponse.json(cache.payload);
});
