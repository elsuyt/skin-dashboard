'use client';
import { useState } from 'react';
import { ArrowTopRightOnSquareIcon, CheckIcon, PlusIcon, AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import { SiteLogo } from '@/components/SiteLogo';
import { csfloatLink, dmarketLink, lisskinsLink, steamLink } from '@/lib/links';
import type { WatchItem, WatchMatch } from '@/lib/types';
import { NumberField, Sheet, SkinArt, ago, splitName, usd, validNum } from './bits';

export interface Row { watch: WatchItem; matches: WatchMatch[]; saving: boolean }

export function Snipe({ rows, now, inCart, onAdd, onEdit }: {
  rows: Row[]; now: number; inCart: Set<string>;
  onAdd: (w: WatchItem, m: WatchMatch) => void; onEdit: (w: WatchItem) => void;
}) {
  const live = rows.filter((r) => r.matches.length);
  const waiting = rows.filter((r) => !r.matches.length);
  return (
    <>
      <section aria-labelledby="h-live">
        <h2 id="h-live" className="tg-h2">Under your limit <span>{live.length}</span></h2>
        {!live.length && (
          <p className="tg-glass tg-empty">Nothing under your limits yet. The bot keeps looking, and finds show up here.</p>
        )}
        <div className="tg-stack">
          {live.map(({ watch, matches }) => {
            const m = matches[0];
            const { gun, skin } = splitName(watch.name);
            const pct = m.steamPrice ? Math.round((m.price / m.steamPrice) * 100) : null;
            const staged = inCart.has(m.matchId);
            return (
              <article key={watch.id} className="tg-glass tg-find">
                <SkinArt src={watch.image} name={watch.name} className="tg-find-art" />
                <div className="tg-find-top">
                  <div>
                    <p className="tg-sub">{gun}</p>
                    <h3>{skin}</h3>
                  </div>
                  <p className="tg-price">{usd(m.price)}<small>limit {usd(watch.maxPrice)}</small></p>
                </div>
                <dl className="tg-facts">
                  <div><dt>Float</dt><dd>{m.float != null ? m.float.toFixed(4) : 'Not shown'}</dd></div>
                  <div><dt>Of Steam</dt><dd>{pct != null ? `${pct}%` : '—'}</dd></div>
                  <div><dt>Seen</dt><dd>{ago(m.seenAt, now)}</dd></div>
                </dl>
                {m.float == null && <p className="tg-note">Check the float on the site before you buy.</p>}
                <div className="tg-actions">
                  {m.url && (
                    <a className="tg-btn tg-btn-main" href={m.url} target="_blank" rel="noreferrer">
                      <SiteLogo site={m.site} withLabel={false} /> Open <ArrowTopRightOnSquareIcon aria-hidden="true" />
                    </a>
                  )}
                  {m.cartable && m.stageable !== false && (
                    <button type="button" className="tg-btn" disabled={staged} onClick={() => onAdd(watch, m)}>
                      {staged ? <><CheckIcon aria-hidden="true" /> In cart</> : <><PlusIcon aria-hidden="true" /> Cart</>}
                    </button>
                  )}
                  <button type="button" className="tg-btn tg-btn-square" aria-label={`Change limits for ${watch.name}`} onClick={() => onEdit(watch)}>
                    <AdjustmentsHorizontalIcon aria-hidden="true" />
                  </button>
                </div>
                {matches.length > 1 && <p className="tg-more">{matches.length - 1} more under your limit, from {usd(matches[1].price)}</p>}
              </article>
            );
          })}
        </div>
      </section>

      {waiting.length > 0 && (
        <section aria-labelledby="h-wait">
          <h2 id="h-wait" className="tg-h2">Still looking <span>{waiting.length}</span></h2>
          <ul className="tg-glass tg-list">
            {waiting.map(({ watch, saving }) => {
              const { gun, skin } = splitName(watch.name);
              return (
                <li key={watch.id}>
                  <button type="button" onClick={() => onEdit(watch)}>
                    <SkinArt src={watch.image} name={watch.name} />
                    <span className="tg-grow"><strong>{skin}</strong><small>{gun}{!watch.enabled && ', paused'}</small></span>
                    <span className="tg-limit">
                      <strong>{usd(watch.maxPrice)}</strong>
                      <small>{saving ? 'Saving' : `under ${watch.maxFloat ?? 'any'}`}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

const LINKS = [
  ['csfloat', 'CSFloat', csfloatLink], ['dmarket', 'DMarket', dmarketLink],
  ['lisskins', 'LIS-Skins', lisskinsLink], ['steam', 'Steam', steamLink],
] as const;

export function LimitSheet({ watch, matches, onSave, onClose }: {
  watch: WatchItem; matches: WatchMatch[]; onClose: () => void;
  onSave: (patch: { maxPrice: number; maxFloat: number; enabled: boolean }) => void;
}) {
  const [price, setPrice] = useState(watch.maxPrice.toFixed(2));
  const [float, setFloat] = useState(String(watch.maxFloat ?? 1));
  const [enabled, setEnabled] = useState(watch.enabled);
  const ok = validNum(price, 0.03, 1000) && validNum(float, 0.001, 1);
  const linkable = { ...watch, maxPrice: ok ? Number(price) : watch.maxPrice, maxFloat: ok ? Number(float) : watch.maxFloat };
  return (
    <Sheet title={watch.name} onClose={onClose}>
      <div className="tg-sheet-art"><SkinArt src={watch.image} name={watch.name} /></div>
      <NumberField label="Max price" prefix="$" value={price} onChange={setPrice} step={watch.maxPrice >= 3 ? 0.25 : 0.05} min={0.03} max={1000} digits={2} hint={`Now ${usd(watch.maxPrice)}`} />
      <NumberField label="Max float" value={float} onChange={setFloat} step={0.005} min={0.001} max={1} digits={3} hint={`Now ${watch.maxFloat ?? 'any'}, ${watch.exterior}`} />
      <label className="tg-switch">
        <span>Keep looking for this skin</span>
        <input type="checkbox" role="switch" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      </label>
      <button type="button" className="tg-btn tg-btn-main tg-wide" disabled={!ok}
        onClick={() => { onSave({ maxPrice: Number(price), maxFloat: Number(float), enabled }); onClose(); }}>
        Save limits
      </button>
      {matches.length > 0 && (
        <>
          <h3 className="tg-h3">Under your limit now</h3>
          <ul className="tg-rows">
            {matches.map((m) => (
              <li key={m.matchId}>
                <a href={m.url ?? undefined} target="_blank" rel="noreferrer">
                  <SiteLogo site={m.site} /><span className="tg-grow">{m.float?.toFixed(4) ?? 'Float not shown'}</span><strong>{usd(m.price)}</strong>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="tg-h3">Search it yourself</h3>
      <div className="tg-links">
        {LINKS.map(([key, label, link]) => (
          <a key={key} className="tg-btn" href={link(linkable)} target="_blank" rel="noreferrer">
            <SiteLogo site={key} withLabel={false} /> {label}
          </a>
        ))}
      </div>
    </Sheet>
  );
}
