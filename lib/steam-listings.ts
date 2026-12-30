// The owner's rule (2026-12-30): with the lowest listing at 700, anything up to
// 735 is in range. So the limit is 5% ABOVE the lowest listing, included.
export const OVER = 0.05;

export interface SteamListing { id: string; cents: number; float: number | null }
export interface SteamSkin { at: number; page: string; more: boolean; listings: SteamListing[] }
export interface SteamListings { skins: Record<string, SteamSkin | null>; limited: boolean; phpPerUsd: number | null }

// Rounded before flooring so 700.00 * 1.05 can't land on 734.99.
export const limitCents = (low: number) => Math.floor(Math.round(low * (1 + OVER) * 100) / 100);

// An unknown float never counts as a fit.
export const fits = (l: SteamListing, maxFloat: number | null | undefined) =>
  maxFloat == null || (l.float != null && l.float < maxFloat);

export function inRange(listings: SteamListing[], maxFloat: number | null | undefined) {
  if (!listings.length) return null;
  const sorted = [...listings].sort((a, b) => a.cents - b.cents);
  const low = sorted[0].cents;
  const limit = limitCents(low);
  const within = sorted.filter((l) => l.cents <= limit);
  return {
    low, limit,
    good: within.filter((l) => fits(l, maxFloat)),
    rest: within.filter((l) => !fits(l, maxFloat)),
    // Cheapest one with the right float when it costs more than the limit.
    next: sorted.find((l) => l.cents > limit && fits(l, maxFloat)) ?? null,
    // Every listing fetched was in range, so there may be more behind them.
    full: within.length === sorted.length,
  };
}
