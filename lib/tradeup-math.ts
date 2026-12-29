import { INPUTS, POOLS } from './trade-groups';

// Same rules as TradeUpGG's computeOutcomes (src/lib/tradeup.js): each input is
// 1/N of the odds for its collection, split equally over that collection's
// next-tier skins; output float = average normalised input float * range + min.
export interface Slot { name: string; float: number; price: number }
export type SellOn = 'steam' | 'csfloat';
export type PriceBook = Record<string, { steam: number | null; csfloat: number | null }>;

// What you keep after the market's cut. Steam: 5% + CS2's 10% on top of the
// seller's price, so net = gross / 1.15. CSFloat: 2% seller fee.
export const keepAfterFee = (gross: number, on: SellOn) => (on === 'steam' ? gross / 1.15 : gross * 0.98);

const BRACKETS: [number, string][] = [
  [0.07, 'Factory New'], [0.15, 'Minimal Wear'], [0.38, 'Field-Tested'], [0.45, 'Well-Worn'],
];
// Decided in float32, as the game does.
export function wearOf(f: number): string {
  const x = Math.fround(f);
  for (const [max, name] of BRACKETS) if (x < Math.fround(max)) return name;
  return 'Battle-Scarred';
}

export interface Outcome {
  skin: string; collection: string; p: number; float: number; wear: string;
  net: number | null; profit: number | null;
}
export interface Contract {
  outcomes: Outcome[]; cost: number; avgFloat: number;
  ev: number | null; profit: number | null; winChance: number | null;
}

export function computeContract(slots: Slot[], book: PriceBook, on: SellOn): Contract | null {
  const n = slots.length;
  if (!n || slots.some((s) => !INPUTS[s.name])) return null;

  const cost = slots.reduce((s, x) => s + x.price, 0);
  const counts = new Map<string, number>();
  let norm = 0;
  for (const s of slots) {
    const i = INPUTS[s.name];
    counts.set(i.collection, (counts.get(i.collection) ?? 0) + 1);
    norm += (s.float - i.min) / (i.max - i.min);
  }
  norm /= n;

  const outcomes: Outcome[] = [];
  for (const [collection, count] of counts) {
    const pool = POOLS[collection] ?? [];
    for (const o of pool) {
      const float = norm * (o.max - o.min) + o.min;
      const wear = wearOf(float);
      const gross = book[`${o.skin} (${wear})`]?.[on] ?? null;
      const net = gross == null ? null : keepAfterFee(gross, on);
      outcomes.push({ skin: o.skin, collection, p: count / n / pool.length, float, wear, net, profit: net == null ? null : net - cost });
    }
  }
  outcomes.sort((a, b) => (b.net ?? -1) - (a.net ?? -1) || b.p - a.p);

  // A partial expected value would look like a real one, so it is all or nothing.
  const complete = outcomes.every((o) => o.net != null);
  const ev = complete ? outcomes.reduce((s, o) => s + o.p * o.net!, 0) : null;
  return {
    outcomes, cost, avgFloat: slots.reduce((s, x) => s + x.float, 0) / n,
    ev, profit: ev == null ? null : ev - cost,
    winChance: complete ? outcomes.reduce((s, o) => s + (o.profit! > 0 ? o.p : 0), 0) : null,
  };
}
