'use client';
import { useCallback, useEffect, useState } from 'react';
import { ArrowPathIcon, ArrowTopRightOnSquareIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import { steamLink } from '@/lib/links';
import { OVER, fits, inRange, type SteamListing, type SteamListings } from '@/lib/steam-listings';
import type { GroupKey } from '@/lib/trade-groups';
import type { Row } from './Snipe';
import { SteamBuyer } from './SteamBuyer';
import { SkinArt, ago, splitName, usd } from './bits';

const BUSY_MS = 30_000; // Steam is often busy for a few seconds
const LIMIT_MS = 75_000; // its rate limit takes over a minute to clear
const MAX_RETRIES = 4;
const SHOWN = 4;

const php = (cents: number) =>
  `₱${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const over = (cents: number, low: number) => (cents === low ? 'lowest' : `+${((cents / low - 1) * 100).toFixed(1)}%`);

export function SteamTab({ group, rows, now }: { group: GroupKey; rows: Row[]; now: number }) {
  const [data, setData] = useState<SteamListings | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [tries, setTries] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/steam-listings?group=${group}`);
      if (!res.ok) throw new Error(`Steam listings did not load (${res.status})`);
      const next: SteamListings = await res.json();
      // Keep what we already have when Steam skips a skin this time.
      setData((prev) => ({
        limited: next.limited,
        phpPerUsd: next.phpPerUsd ?? prev?.phpPerUsd ?? null,
        skins: { ...prev?.skins, ...Object.fromEntries(Object.entries(next.skins).filter(([k, v]) => v || !prev?.skins[k])) },
      }));
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }, [group]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  const missing = data ? Object.values(data.skins).filter((v) => !v).length : 0;
  useEffect(() => {
    if (!missing || tries >= MAX_RETRIES) return;
    const id = setTimeout(() => { setTries((n) => n + 1); void load(); }, data?.limited ? LIMIT_MS : BUSY_MS);
    return () => clearTimeout(id);
  }, [missing, tries, load, data]);

  const items = rows.map(({ watch }) => {
    const hash = `${watch.name} (${watch.exterior})`;
    const skin = data?.skins[hash] ?? null;
    return { watch, hash, skin, range: skin && inRange(skin.listings, watch.maxFloat) };
  }).sort((a, b) => (b.range?.good.length ?? -1) - (a.range?.good.length ?? -1) || (a.range?.low ?? Infinity) - (b.range?.low ?? Infinity));
  const loaded = items.filter((i) => i.skin);
  const oldest = loaded.length ? Math.min(...loaded.map((i) => i.skin!.at)) : null;
  const total = items.reduce((n, i) => n + (i.range?.good.length ?? 0), 0);
  const dollars = (cents: number) => (data?.phpPerUsd ? `about ${usd(cents / data.phpPerUsd / 100)}` : '');

  return (
    <section aria-labelledby="h-steam">
      <SteamBuyer />
      <div className="tg-glass tg-steam-top">
        <div className="tg-grow">
          <h2 id="h-steam">{oldest ? `${total} ${total === 1 ? 'listing fits' : 'listings fit'}` : 'Steam listings'}</h2>
          <small>{busy ? 'Checking Steam' : oldest ? `Checked ${ago(oldest, Math.max(now, oldest))}` : 'Nothing loaded yet'}</small>
        </div>
        <button type="button" className="tg-icon" aria-label="Refresh Steam listings" disabled={busy} onClick={() => { setBusy(true); setTries(0); void load(); }}>
          <ArrowPathIcon aria-hidden="true" />
        </button>
      </div>
      {error && <p className="tg-glass tg-alert" role="alert">{error}</p>}
      <p className="tg-foot">Shows every listing up to {OVER * 100}% above the lowest one. A tick means the float is under your limit. Tap one to buy it yourself on Steam.</p>
      <div className="tg-stack tg-steam-list">
        {items.map(({ watch, hash, skin, range }) => {
          const { gun, skin: title } = splitName(watch.name);
          const all = range ? [...range.good, ...range.rest] : [];
          const shown = open[hash] ? all : all.slice(0, SHOWN);
          const link = (l: SteamListing) => `https://steamcommunity.com/market/listings/730/${encodeURIComponent(skin!.page)}?detail=${l.id}`;
          return (
            <article key={watch.id} className="tg-glass tg-steam">
              <div className="tg-steam-row">
                <SkinArt src={watch.image} name={watch.name} />
                <div className="tg-grow"><strong>{title}</strong><small>{gun}, {watch.maxFloat == null ? 'any float' : `float under ${watch.maxFloat}`}</small></div>
              </div>
              {range ? (
                <>
                  <dl className="tg-steam-prices">
                    <div><dt>Buy up to</dt><dd className="tg-price">{php(range.limit)}</dd><dd><small>{dollars(range.limit)}</small></dd></div>
                    <div><dt>Lowest listing</dt><dd>{php(range.low)}</dd></div>
                  </dl>
                  <ul className="tg-steam-offers">
                    {shown.map((l) => {
                      const ok = fits(l, watch.maxFloat);
                      return (
                        <li key={l.id}>
                          <a href={link(l)} target="_blank" rel="noreferrer" data-ok={ok}
                            aria-label={`${php(l.cents)}, float ${l.float?.toFixed(4) ?? 'unknown'}, ${ok ? 'fits your float' : 'float too high'}. Open on Steam`}>
                            {ok ? <CheckCircleIcon aria-hidden="true" /> : <span className="tg-steam-gap" />}
                            <span className="tg-grow"><b>{php(l.cents)}</b><small>{over(l.cents, range.low)}</small></span>
                            <span className="tg-steam-float"><b>{l.float?.toFixed(4) ?? 'unknown'}</b><small>{ok ? 'fits' : l.float == null ? 'check on Steam' : 'float too high'}</small></span>
                            <ArrowTopRightOnSquareIcon aria-hidden="true" />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                  {all.length > SHOWN && (
                    <button type="button" className="tg-btn tg-steam-more" aria-expanded={!!open[hash]} onClick={() => setOpen((o) => ({ ...o, [hash]: !o[hash] }))}>
                      {open[hash] ? 'Show fewer' : `Show all ${all.length}${range.full && skin!.more ? '+' : ''}`}
                    </button>
                  )}
                  {!range.good.length && (
                    <p className="tg-note">{range.next
                      ? <>No good float in range. <a href={link(range.next)} target="_blank" rel="noreferrer">Cheapest is {php(range.next.cents)}</a> ({over(range.next.cents, range.low)}, float {range.next.float?.toFixed(4)}).</>
                      : `No good float in the ${skin!.listings.length} cheapest listings.`}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="tg-note">{skin ? 'Nobody is selling this on Steam right now.' : busy ? 'Checking the listings' : tries < MAX_RETRIES ? 'Steam is limiting lookups. This loads by itself in a minute or so.' : 'Steam gave no answer. Tap refresh.'}</p>
                </>
              )}
              <div className="tg-actions"><a className="tg-btn" href={steamLink(watch)} target="_blank" rel="noreferrer">{watch.maxFloat == null ? 'See all on Steam' : `All floats under ${watch.maxFloat}`} <ArrowTopRightOnSquareIcon aria-hidden="true" /></a></div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
