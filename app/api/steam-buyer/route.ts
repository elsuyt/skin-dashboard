import { NextRequest, NextResponse } from 'next/server';
import { withApiErrors } from '@/lib/api-handler';
import { requireRedis } from '@/lib/kv';
import { BUYER_KEY, MAX_DAILY_PESOS, type BuyerCommand, type BuyerState } from '@/lib/steam-buyer';
import { GROUPS, INPUTS, isFieldTested } from '@/lib/trade-groups';

// proxy.ts requires a login for this route. It never buys: it leaves a request
// that the bot reads, and the bot ignores anything but "off" once it is old.
const NAMES = new Set(Object.keys(INPUTS).map((n) => `${n} (${GROUPS[isFieldTested(n) ? 'ft' : 'mw'].exterior})`));

function clean(b: Record<string, unknown>): BuyerCommand | null {
  if (b?.type === 'on' || b?.type === 'off') return { type: b.type };
  if (b?.type === 'daily' && Number.isInteger(b.pesos) && (b.pesos as number) >= 0 && (b.pesos as number) <= MAX_DAILY_PESOS) {
    return { type: 'daily', pesos: b.pesos as number };
  }
  if (b?.type === 'skin' && typeof b.name === 'string' && NAMES.has(b.name) && typeof b.buy === 'boolean') {
    return { type: 'skin', name: b.name, buy: b.buy };
  }
  return null;
}

export const GET = withApiErrors(async () =>
  NextResponse.json({ state: (await requireRedis().get<BuyerState>(`state:${BUYER_KEY}`)) ?? null }));

export const POST = withApiErrors(async (req: NextRequest) => {
  const cmd = clean(await req.json().catch(() => ({})));
  if (!cmd) return NextResponse.json({ error: 'That setting is not allowed.' }, { status: 400 });
  await requireRedis().rpush(`commands:${BUYER_KEY}`, JSON.stringify({ ...cmd, at: Date.now() }));
  return NextResponse.json({ ok: true });
});
