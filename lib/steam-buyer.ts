// What the steam-buyer bot on the owner's PC reports. The bot makes every
// buying decision; this app can only ask it to change a setting.
export const BUYER_KEY = 'steam-buyer';
export const MAX_DAILY_PESOS = 7000; // the bot enforces its own copy of this

export interface BuyerSpend {
  id: string; at: number; name: string; cents: number; float?: number; page?: string; status: 'bought' | 'unknown' | 'failed';
}
export interface BuyerState {
  updatedAt: number; on: boolean; stopped: string | null; dailyCents: number; maxDailyCents: number; spentCents: number;
  off: string[]; skins: string[]; sweepAt: number | null; limitedUntil: number | null; spends: BuyerSpend[]; notes: { at: number; text: string }[];
}
export type BuyerCommand =
  | { type: 'on' } | { type: 'off' } | { type: 'daily'; pesos: number } | { type: 'skin'; name: string; buy: boolean };
