'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BanknotesIcon, BoltIcon, ClockIcon, ShoppingCartIcon, Squares2X2Icon } from '@heroicons/react/24/outline';
import { api } from '@/lib/api-client';
import { GROUPS, INPUTS, TRADE_BOT, type GroupKey } from '@/lib/trade-groups';
import type { PriceBook, Slot } from '@/lib/tradeup-math';
import type { WatchItem, WatchMatch, WatchlistState } from '@/lib/types';
import { Segmented, ago } from './bits';
import { LimitSheet, Snipe, type Row } from './Snipe';
import { Builder } from './Builder';
import { SteamTab } from './Steam';
import { BoughtTab, CartTab } from './Tabs';

const TABS = [
  { key: 'snipe', label: 'Snipe', icon: BoltIcon },
  { key: 'build', label: 'Trade-up', icon: Squares2X2Icon },
  { key: 'steam', label: 'Steam', icon: BanknotesIcon },
  { key: 'cart', label: 'Cart', icon: ShoppingCartIcon },
  { key: 'bought', label: 'Bought', icon: ClockIcon },
] as const;
type Tab = (typeof TABS)[number]['key'];
type Patch = { maxPrice: number; maxFloat: number; enabled: boolean };
type Slots = Record<GroupKey, Slot[]>;

const HOUR = 60 * 60 * 1000;
const STORE = 'tradeups:v1';

function loadSlots(): Slots {
  const empty: Slots = { ft: [], mw: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    const clean = (a: unknown): Slot[] => (Array.isArray(a) ? a : []).filter(
      (s) => s && INPUTS[s.name] && isFinite(s.float) && isFinite(s.price)).slice(0, 10);
    return raw ? { ft: clean(raw.ft), mw: clean(raw.mw) } : empty;
  } catch { return empty; }
}

// Refraction needs an SVG backdrop filter, which only Chromium draws. Safari
// gets the frosted version, which is what iPhones will show.
const canRefract = () => /Chrome\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#a)');

export function TradeApp() {
  const [tab, setTab] = useState<Tab>('snipe');
  const [group, setGroup] = useState<GroupKey>('ft');
  const [data, setData] = useState<WatchlistState | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [prices, setPrices] = useState<{ asOf: number; prices: PriceBook; images: Record<string, string | null> } | null>(null);
  const [priceError, setPriceError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [edits, setEdits] = useState<Record<string, Patch>>({});
  const [staged, setStaged] = useState<Set<string>>(new Set());
  const [boostUntil, setBoostUntil] = useState(0);
  const [queued, setQueued] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [slots, setSlotsState] = useState<Slots>(loadSlots);
  const [refract] = useState(canRefract);

  const setSlots = (s: Slot[]) => setSlotsState((prev) => {
    const next = { ...prev, [group]: s };
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* private mode: keep it in memory */ }
    return next;
  });

  const load = useCallback(async () => {
    try {
      const s = await api.getWatchlist(TRADE_BOT);
      setData(s);
      setNow(Date.now());
      setError('');
      // Drop each optimistic edit once the bot reports the same numbers back.
      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([id, p]) => {
        const w = s.watches.find((x) => x.id === id);
        return w && (w.maxPrice !== p.maxPrice || w.maxFloat !== p.maxFloat || w.enabled !== p.enabled);
      })));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // A full page load on purpose: the login gate lives in proxy.ts.
      if (msg === 'unauthorized') { window.location.assign('/login?next=%2Ftrade'); return; }
      setError(msg);
    }
  }, []);

  useEffect(() => {
    const tick = () => { if (!document.hidden) void load(); };
    const first = setTimeout(tick, 0);
    // The bot syncs every 90s; look faster only while a change is in flight.
    const id = setInterval(tick, boostUntil > Date.now() ? 5000 : 60000);
    const stop = boostUntil > Date.now() ? setTimeout(() => setBoostUntil(0), boostUntil - Date.now()) : undefined;
    document.addEventListener('visibilitychange', tick);
    return () => { clearTimeout(first); clearInterval(id); clearTimeout(stop); document.removeEventListener('visibilitychange', tick); };
  }, [load, boostUntil]);

  useEffect(() => {
    fetch('/api/trade-prices').then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(setPrices, () => setPriceError(true));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const allRows = useMemo<Record<GroupKey, Row[]>>(() => {
    const build = (g: GroupKey): Row[] => (data?.watches ?? []).filter((w) => GROUPS[g].has(w.id)).map((w) => {
      const patch = edits[w.id];
      const watch: WatchItem = patch ? { ...w, ...patch } : w;
      const matches = !watch.enabled ? [] : (data?.matches ?? []).filter((m) => m.watchId === w.id
        && now - m.seenAt < HOUR && m.price <= watch.maxPrice
        && (m.float == null || watch.maxFloat == null || m.float <= watch.maxFloat)).sort((a, b) => a.price - b.price);
      return { watch, matches, saving: !!patch };
    }).sort((a, b) => a.watch.maxPrice - b.watch.maxPrice);
    return { ft: build('ft'), mw: build('mw') };
  }, [data, edits, now]);
  const rows = allRows[group];

  const purchases = useMemo(() => {
    const names = new Set(rows.map((r) => `${r.watch.name} (${r.watch.exterior})`));
    return (data?.purchases ?? []).filter((p) => names.has(p.name));
  }, [data, rows]);

  // Skins you can actually put in this contract: one per real float, and never a
  // StatTrak the bot picked up by mistake (its event log names what it bought).
  const bought = useMemo<Slot[]>(() => {
    const st = (data?.events ?? []).filter((e) => e.text.startsWith('Auto-bought StatTrak')).map((e) => e.at);
    const seen = new Set<number>();
    return purchases.filter((p) => {
      if (p.float == null || seen.has(p.float) || st.some((t) => Math.abs(t - p.at) < 5000)) return false;
      seen.add(p.float);
      return true;
    }).map((p) => ({ name: p.name.replace(/ \([^)]*\)$/, ''), float: p.float!, price: p.price }));
  }, [data, purchases]);

  const cart = data?.cart ?? [];
  const inCart = new Set([...cart.map((c) => c.key), ...staged]);
  const stale = data && data.updatedAt > 0 && now - data.updatedAt > 10 * 60 * 1000;
  const boost = () => setBoostUntil(Date.now() + 200000);
  const editRow = rows.find((r) => r.watch.id === editing);

  async function save(id: string, patch: Patch) {
    setEdits((p) => ({ ...p, [id]: patch }));
    try { await api.updateWatch(TRADE_BOT, id, patch); setToast('Saved. The bot picks it up on its next check-in.'); boost(); }
    catch (e) {
      setEdits((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== id)));
      setToast(`Not saved: ${e instanceof Error ? e.message : e}`);
    }
  }
  async function add(w: WatchItem, m: WatchMatch) {
    setStaged((s) => new Set(s).add(m.matchId));
    try { await api.addToCart(TRADE_BOT, w.id, m.matchId); setToast('Added to cart. Nothing is bought yet.'); boost(); }
    catch (e) {
      setStaged((s) => new Set([...s].filter((x) => x !== m.matchId)));
      setToast(`Not added: ${e instanceof Error ? e.message : e}`);
    }
  }
  async function remove(key: string) {
    try { await api.removeFromCart(TRADE_BOT, key); setToast('Removing it from the cart.'); boost(); }
    catch (e) { setToast(`Not removed: ${e instanceof Error ? e.message : e}`); }
  }
  async function checkout() {
    setQueued(true);
    try { await api.checkout(TRADE_BOT); setToast('Sent. Results show up in Bought and on Telegram.'); boost(); setTimeout(() => setQueued(false), 200000); }
    catch (e) { setQueued(false); setToast(`Nothing was bought: ${e instanceof Error ? e.message : e}`); }
  }
  const go = (t: Tab) => { setTab(t); window.scrollTo(0, 0); };

  const ambient = rows.filter((r) => r.watch.image).slice(-2).map((r) => r.watch.image!);
  return (
    <div className="tg" data-group={group}>
      <div className="tg-ambient" aria-hidden="true">
        {ambient.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={`${group}${i}`} src={src} alt="" />
        ))}
      </div>
      <header className="tg-head">
        <div className="tg-title">
          <h1>{tab === 'build' ? 'Trade-up' : TABS.find((t) => t.key === tab)!.label}</h1>
          <p className={stale ? 'tg-warn' : ''}><i data-on={!!data && !stale} aria-hidden="true" />{data ? `Bot ${data.updatedAt ? ago(data.updatedAt, now) : 'never seen'}` : 'Connecting'}</p>
        </div>
        {tab !== 'cart' && (
          <Segmented label="Trade-up" value={group} onChange={setGroup}
            options={[{ value: 'ft', label: 'Field-Tested' }, { value: 'mw', label: 'Minimal Wear' }]} />
        )}
      </header>

      <div className="tg-main">
        {error && (
          <div className="tg-glass tg-alert" role="alert"><p>Could not load: {error}</p>
            <button type="button" className="tg-btn" onClick={() => void load()}>Try again</button></div>
        )}
        {stale && <p className="tg-glass tg-alert">The bot last checked in {ago(data.updatedAt, now)}. Finds may be old, and changes wait until it is back.</p>}
        {!data && !error && <div className="tg-stack" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="tg-glass tg-skel" />)}</div>}
        {data && tab === 'snipe' && <Snipe rows={rows} now={now} inCart={inCart} onAdd={add} onEdit={(w) => setEditing(w.id)} />}
        {data && tab === 'build' && (
          <Builder key={group} rows={rows} slots={slots[group]} setSlots={setSlots} bought={bought}
            book={prices?.prices ?? {}} images={prices?.images ?? {}}
            pricesNote={prices ? `Prices from ${ago(prices.asOf, now)}.` : priceError ? 'Outcome prices could not load.' : 'Loading prices.'} />
        )}
        {data && tab === 'steam' && <SteamTab key={group} group={group} rows={rows} now={now} />}
        {data && tab === 'cart' && <CartTab items={cart} buying={data.buying} onRemove={remove} onCheckout={checkout} queued={queued} />}
        {data && tab === 'bought' && <BoughtTab purchases={purchases} events={data.events ?? []} now={now} />}
      </div>

      <nav className={`tg-tabs ${refract ? 'tg-refract' : ''}`} aria-label="Main">
        <span className="tg-tabs-thumb" aria-hidden="true" style={{ transform: `translateX(${TABS.findIndex((t) => t.key === tab) * 100}%)` }} />
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => go(key)}>
            <Icon aria-hidden="true" />{label}
            {key === 'cart' && cart.length > 0 && <b aria-label={`${cart.length} items`}>{cart.length}</b>}
          </button>
        ))}
      </nav>
      <p className="tg-toast tg-glass" role="status" data-show={!!toast}>{toast}</p>
      {editing && editRow && (
        <LimitSheet key={editing} watch={editRow.watch} matches={editRow.matches} onClose={() => setEditing(null)} onSave={(p) => void save(editing, p)} />
      )}
      {refract && <Lens />}
    </div>
  );
}

// Displacement map: red pushes sideways, green up/down, neutral grey in the
// middle, so only the rim of the tab bar bends what scrolls under it.
const MAP = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='380' height='68'><defs><linearGradient id='x'><stop stop-color='#f00'/><stop offset='1' stop-color='#000'/></linearGradient><linearGradient id='y' x2='0' y2='1'><stop stop-color='#0f0'/><stop offset='1' stop-color='#000'/></linearGradient><filter id='b'><feGaussianBlur stdDeviation='7'/></filter></defs><rect width='380' height='68' fill='url(#x)'/><rect width='380' height='68' fill='url(#y)' style='mix-blend-mode:screen'/><rect x='12' y='12' width='356' height='44' rx='22' fill='#808000' filter='url(#b)'/></svg>`)}`;
function Lens() {
  return (
    <svg width="0" height="0" className="tg-lens" aria-hidden="true">
      <filter id="tg-lens" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feImage href={MAP} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="46" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
