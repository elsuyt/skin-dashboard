import raw from '@/data/tradeup-pools.json';

// The two contracts this app is set up for (owner's call, 2026-12-30). Ids are
// the bot's own watch ids; everything else on the watchlist stays on the full
// dashboard. data/tradeup-pools.json is cut from TradeUpGG's collections/caps.
export const TRADE_BOT = 'skin-sniper';

export type GroupKey = 'ft' | 'mw';

export interface PoolSkin { skin: string; min: number; max: number }
export interface InputSkin { rarity: string; min: number; max: number; collection: string }

const data = raw as { inputs: Record<string, InputSkin>; pools: Record<string, PoolSkin[]> };
export const INPUTS = data.inputs;
export const POOLS = data.pools;

const FT_IDS = new Set([
  'cz75-auto-hydraulics-field-tested',
  'nova-smart-gun-field-tested',
  'p250-lotus-imprint-field-tested',
  'glock-18-ifrit-lattice-field-tested',
  'aug-lapis-lazuli-field-tested',
]);

export const GROUPS: Record<GroupKey, { label: string; exterior: string; has: (id: string) => boolean }> = {
  ft: { label: 'Arabesque + Spy Tech', exterior: 'Field-Tested', has: (id) => FT_IDS.has(id) },
  mw: { label: 'Minimal Wear', exterior: 'Minimal Wear', has: (id) => id.endsWith('-minimal-wear-75') },
};

// Which contract an input skin belongs to; everything not Field-Tested is MW.
export const isFieldTested = (name: string) =>
  FT_IDS.has(`${name}-field-tested`.toLowerCase().replace(/[^a-z0-9]+/g, '-'));

export const WEARS = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred'] as const;

export const shortCollection = (c: string) => c.replace(/^The /, '').replace(/ Collection$/, '');
