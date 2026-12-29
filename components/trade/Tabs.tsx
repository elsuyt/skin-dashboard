'use client';
import { useState } from 'react';
import { TrashIcon } from '@heroicons/react/24/outline';
import { SiteLogo } from '@/components/SiteLogo';
import type { BotEvent, BuyingConfig, CartItem, Purchase } from '@/lib/types';
import { Sheet, SkinArt, ago, usd } from './bits';

export function CartTab({ items, buying, onRemove, onCheckout, queued }: {
  items: CartItem[]; buying: BuyingConfig | null; onRemove: (key: string) => void; onCheckout: () => void; queued: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const buyable = items.filter((i) => i.canBuy && (!buying || i.price <= buying.maxBuyUsd));
  const total = buyable.reduce((s, i) => s + i.price, 0);
  return (
    <>
      <section className="tg-glass tg-result">
        <p className="tg-sub">{items.length} in cart</p>
        <p className="tg-big">{usd(total)}</p>
        <button type="button" className="tg-btn tg-btn-main tg-wide" disabled={!buyable.length || queued || !buying?.enabled} onClick={() => setConfirm(true)}>
          {queued ? 'Sent to the bot' : `Buy ${buyable.length || ''} now`}
        </button>
        {buying && !buying.enabled && <p className="tg-note">Buying is turned off in the bot.</p>}
      </section>
      {!items.length ? <p className="tg-glass tg-empty">Your cart is empty. Add a find from the Snipe tab.</p> : (
        <ul className="tg-glass tg-list">
          {items.map((i) => (
            <li key={i.key}>
              <SkinArt src={i.image} name={i.name} />
              <span className="tg-grow"><strong>{i.name}</strong>
                <small>{i.lastError ?? (i.canBuy ? `Float ${i.float?.toFixed(4) ?? 'not shown'}` : 'Buy this one on the site')}</small></span>
              <strong>{usd(i.price)}</strong>
              <button type="button" className="tg-icon" aria-label={`Remove ${i.name}`} onClick={() => onRemove(i.key)}><TrashIcon aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      {confirm && (
        <Sheet title="Buy these now?" onClose={() => setConfirm(false)}>
          <p className="tg-text">This spends <strong>{usd(total)}</strong> of real money on {buyable.length} {buyable.length === 1 ? 'skin' : 'skins'}. The bot buys whatever is in its cart when it next checks in.</p>
          <div className="tg-actions">
            <button type="button" className="tg-btn tg-btn-main" onClick={() => { setConfirm(false); onCheckout(); }}>Buy for {usd(total)}</button>
            <button type="button" className="tg-btn" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

export function BoughtTab({ purchases, events, now }: { purchases: Purchase[]; events: BotEvent[]; now: number }) {
  // The bot has logged one DMarket item several times on different days. Same
  // site + same exact float = same physical skin, so show it once and say so.
  const groups = new Map<string, { p: Purchase; n: number }>();
  for (const p of purchases) {
    const key = p.float != null ? `${p.site}:${p.float}` : p.id;
    const g = groups.get(key);
    if (g) g.n++; else groups.set(key, { p, n: 1 });
  }
  const problems = events.filter((e) => e.level === 'bad' || e.level === 'warn').slice(0, 5);
  return (
    <>
      <section aria-labelledby="h-b">
        <h2 id="h-b" className="tg-h2">Bought <span>{groups.size}</span></h2>
        {!groups.size ? <p className="tg-glass tg-empty">No buys for this trade-up yet.</p> : (
          <ul className="tg-glass tg-list">
            {[...groups.values()].map(({ p, n }) => (
              <li key={p.id}>
                <SkinArt src={p.image} name={p.name} />
                <span className="tg-grow"><strong>{p.name.replace(/ \([^)]*\)$/, '')}</strong>
                  <small>{p.float?.toFixed(4) ?? 'Float not shown'}, {ago(p.at, now)}</small>
                  {n > 1 && <small className="tg-warn">Logged {n} times. Check it really arrived.</small>}</span>
                <span className="tg-limit"><strong>{usd(p.price)}</strong><small><SiteLogo site={p.site} withLabel={false} /></small></span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {problems.length > 0 && (
        <section aria-labelledby="h-p">
          <h2 id="h-p" className="tg-h2">Problems</h2>
          <ul className="tg-glass tg-list">
            {problems.map((e) => (
              <li key={e.id}><span className="tg-grow"><strong>{e.text}</strong><small>{e.detail ? `${e.detail}, ` : ''}{ago(e.at, now)}</small></span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
