'use client';
import { useCallback, useEffect, useState } from 'react';
import { ArrowPathIcon, ArrowTopRightOnSquareIcon, CheckIcon, ClipboardIcon } from '@heroicons/react/24/outline';
import { api } from '@/lib/api-client';
import { steamLink } from '@/lib/links';
import type { GroupKey } from '@/lib/trade-groups';
import type { OrderItem } from '@/lib/types';
import type { Row } from './Snipe';
import { SkinArt, ago, splitName, usd } from './bits';

// The owner's rule: pay at least 5% under the lowest Steam listing.
const UNDER = 0.05;
const RETRY_MS = 65_000; // Steam's rate limit clears after about a minute
const MAX_RETRIES = 4;
const STEAM_BOT = 'main-steam-skins'; // the same Steam account as the sniper

interface Lows { lows: Record<string, { cents: number; at: number } | null>; phpPerUsd: number | null }

export const php = (cents: number) =>
  `₱${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const targetCents = (lowCents: number) => Math.floor(Math.round(lowCents * (1 - UNDER) * 100) / 100);

export function SteamTab({ group, rows, now }: { group: GroupKey; rows: Row[]; now: number }) {
  const [data, setData] = useState<Lows | null>(null);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState('');
  const [tries, setTries] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/steam-lows?group=${group}`);
      if (!res.ok) throw new Error(`Steam prices did not load (${res.status})`);
      const next: Lows = await res.json();
      // Keep a price we already have when Steam skips it this time.
      setData((prev) => ({
        phpPerUsd: next.phpPerUsd ?? prev?.phpPerUsd ?? null,
        lows: { ...prev?.lows, ...Object.fromEntries(Object.entries(next.lows).filter(([k, v]) => v || !prev?.lows[k])) },
      }));
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }, [group]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    // Orders are a bonus: if that bot is offline the prices still work.
    api.getOrders(STEAM_BOT).then((s) => setOrders(s.orders), () => {});
    return () => clearTimeout(id);
  }, [load]);

  const missing = data ? Object.values(data.lows).filter((v) => !v).length : 0;
  useEffect(() => {
    if (!missing || tries >= MAX_RETRIES) return;
    const id = setTimeout(() => { setTries((n) => n + 1); void load(); }, RETRY_MS);
    return () => clearTimeout(id);
  }, [missing, tries, load]);

  async function copy(name: string, cents: number) {
    try {
      await navigator.clipboard.writeText((cents / 100).toFixed(2));
      setCopied(name);
      setTimeout(() => setCopied(''), 2000);
    } catch { setError('Copy is blocked in this browser. Type the price in by hand.'); }
  }

  const items = rows.map(({ watch }) => {
    const hash = `${watch.name} (${watch.exterior})`;
    return { watch, hash, low: data?.lows[hash] ?? null, order: orders.find((o) => o.hashName === hash && o.myCents != null) };
  }).sort((a, b) => (a.low?.cents ?? Infinity) - (b.low?.cents ?? Infinity));
  const priced = items.filter((i) => i.low);
  const oldest = priced.length ? Math.min(...priced.map((i) => i.low!.at)) : null;

  return (
    <section aria-labelledby="h-steam">
      <div className="tg-glass tg-steam-top">
        <div className="tg-grow">
          <h2 id="h-steam">5% under the lowest listing</h2>
          <small>{busy ? 'Checking Steam' : oldest ? `Steam prices from ${ago(oldest, Math.max(now, oldest))}` : 'No prices yet'}</small>
        </div>
        <button type="button" className="tg-icon" aria-label="Refresh Steam prices" disabled={busy} onClick={() => { setBusy(true); setTries(0); void load(); }}>
          <ArrowPathIcon aria-hidden="true" />
        </button>
      </div>
      {error && <p className="tg-glass tg-alert" role="alert">{error}</p>}
      <p className="tg-foot">A Steam buy order can&apos;t pick a float, so you can get any float in that wear. To choose the float, buy from the listings.</p>
      <div className="tg-stack tg-steam-list">
        {items.map(({ watch, hash, low, order }) => {
          const { gun, skin } = splitName(watch.name);
          const target = low ? targetCents(low.cents) : null;
          return (
            <article key={watch.id} className="tg-glass tg-steam">
              <div className="tg-steam-row">
                <SkinArt src={watch.image} name={watch.name} />
                <div className="tg-grow"><strong>{skin}</strong><small>{gun}, wants float under {watch.maxFloat ?? 'any'}</small></div>
              </div>
              {low && target != null ? (
                <dl className="tg-steam-prices">
                  <div><dt>Your price</dt><dd className="tg-price">{php(target)}</dd>
                    {data?.phpPerUsd && <dd><small>about {usd(target / data.phpPerUsd / 100)}</small></dd>}</div>
                  <div><dt>Lowest listing</dt><dd>{php(low.cents)}</dd></div>
                </dl>
              ) : <p className="tg-note">{busy ? 'Checking the price' : tries < MAX_RETRIES ? 'Steam is limiting lookups. Trying again in a minute.' : 'Steam gave no price. Tap refresh.'}</p>}
              {order && <p className="tg-note">You already have a buy order at {php(order.myCents!)}.</p>}
              <div className="tg-actions">
                <a className="tg-btn tg-btn-main" href={steamLink(watch)} target="_blank" rel="noreferrer">
                  Open Steam <ArrowTopRightOnSquareIcon aria-hidden="true" />
                </a>
                {target != null && (
                  <button type="button" className="tg-btn" onClick={() => void copy(hash, target)} aria-label={`Copy your price for ${watch.name}`}>
                    {copied === hash ? <><CheckIcon aria-hidden="true" /> Copied</> : <><ClipboardIcon aria-hidden="true" /> Price</>}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
