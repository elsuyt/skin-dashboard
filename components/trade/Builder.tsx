'use client';
import { useMemo, useState } from 'react';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { computeContract, type PriceBook, type SellOn, type Slot } from '@/lib/tradeup-math';
import { INPUTS, shortCollection } from '@/lib/trade-groups';
import { NumberField, Segmented, Sheet, SkinArt, signed, splitName, usd, validNum } from './bits';
import type { Row } from './Snipe';

const SIZE = 10;

export function Builder({ rows, slots, setSlots, bought, book, images, pricesNote }: {
  rows: Row[]; slots: Slot[]; setSlots: (s: Slot[]) => void; bought: Slot[];
  book: PriceBook; images: Record<string, string | null>; pricesNote: string;
}) {
  const [sellOn, setSellOn] = useState<SellOn>('csfloat');
  const [editing, setEditing] = useState<number | null>(null);
  const contract = useMemo(() => computeContract(slots, book, sellOn), [slots, book, sellOn]);
  const full = slots.length === SIZE;

  // Each live find is one real skin, so it can fill one slot only. After those
  // run out, assume you pay your limit at your limit float.
  const slotFor = (r: Row, have: Slot[]): Slot => {
    const m = r.matches.find((x) => x.float != null && !have.some((s) => s.name === r.watch.name && s.float === x.float));
    return { name: r.watch.name, float: m?.float ?? r.watch.maxFloat ?? 0.15, price: m?.price ?? r.watch.maxPrice };
  };
  const fill = () => {
    const last = slots[slots.length - 1];
    const row = rows.find((r) => r.watch.name === last?.name) ?? rows[0]; // rows are cheapest limit first
    if (!row) return;
    const next = [...slots];
    while (next.length < SIZE) next.push(slotFor(row, next));
    setSlots(next);
  };

  const tone = contract?.profit == null ? '' : contract.profit > 0 ? 'tg-up' : 'tg-down';
  return (
    <>
      <section className="tg-glass tg-result" aria-live="polite">
        <p className="tg-sub">{full ? 'Average result per contract' : `${slots.length} of ${SIZE} skins in`}</p>
        <p className={`tg-big ${tone}`}>{full ? signed(contract?.profit) : `${SIZE - slots.length} to go`}</p>
        <dl className="tg-facts">
          <div><dt>Cost</dt><dd>{usd(contract?.cost ?? 0)}</dd></div>
          <div><dt>Avg float</dt><dd>{contract ? contract.avgFloat.toFixed(4) : '—'}</dd></div>
          <div><dt>Profit chance</dt><dd>{full && contract?.winChance != null ? `${Math.round(contract.winChance * 100)}%` : '—'}</dd></div>
        </dl>
        {full && contract?.profit != null && (
          <p className="tg-note">Break-even: pay {usd((contract.profit + contract.cost) / SIZE)} or less per skin on average.</p>
        )}
      </section>

      <section aria-labelledby="h-contract">
        <h2 id="h-contract" className="tg-h2">Contract</h2>
        <div className="tg-glass tg-contract">
          <ol className="tg-slots">
            {Array.from({ length: SIZE }, (_, i) => slots[i] ?? null).map((s, i) => (
              <li key={i}>
                {s ? (
                  <button type="button" className="tg-slot tg-slot-on" onClick={() => setEditing(i)}
                    aria-label={`Slot ${i + 1}: ${s.name}, float ${s.float.toFixed(4)}, ${usd(s.price)}. Edit`}>
                    <SkinArt src={images[s.name]} name={s.name} />
                    <span>{s.float.toFixed(3)}</span>
                  </button>
                ) : <span className="tg-slot" aria-label={`Slot ${i + 1}, empty`}>{i + 1}</span>}
              </li>
            ))}
          </ol>
          <div className="tg-actions">
            <button type="button" className="tg-btn tg-btn-main" disabled={full || !rows.length} onClick={fill}>Fill to 10</button>
            {bought.length > 0 && (
              <button type="button" className="tg-btn" onClick={() => setSlots(bought.slice(0, SIZE))}>Use my {Math.min(SIZE, bought.length)} buys</button>
            )}
            <button type="button" className="tg-btn tg-btn-square" aria-label="Clear contract" disabled={!slots.length} onClick={() => setSlots([])}>
              <TrashIcon aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="h-add">
        <h2 id="h-add" className="tg-h2">Tap to add</h2>
        <div className="tg-tray">
          {rows.map((r) => {
            const s = slotFor(r, slots);
            const count = slots.filter((x) => x.name === s.name).length;
            return (
              <button key={r.watch.id} type="button" className="tg-glass tg-chip" disabled={full} onClick={() => setSlots([...slots, s])}
                aria-label={`Add ${s.name} at ${usd(s.price)}, ${count} in contract`}>
                <span className="tg-chip-n">{count || <PlusIcon aria-hidden="true" />}</span>
                <SkinArt src={r.watch.image} name={s.name} />
                <strong>{splitName(s.name).skin}</strong>
                <small>{usd(s.price)}</small>
                <small>{shortCollection(INPUTS[s.name]?.collection ?? '')}</small>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="h-out">
        <h2 id="h-out" className="tg-h2">What you can get</h2>
        <Segmented label="Sell on" value={sellOn} onChange={setSellOn}
          options={[{ value: 'csfloat', label: 'Sell on CSFloat' }, { value: 'steam', label: 'Sell on Steam' }]} />
        {!contract ? <p className="tg-glass tg-empty">Add skins above to see every outcome and its odds.</p> : (
          <ul className="tg-glass tg-list tg-outcomes">
            {contract.outcomes.map((o) => {
              const { gun, skin } = splitName(o.skin);
              return (
                <li key={o.skin}>
                  <SkinArt src={images[o.skin]} name={o.skin} />
                  <span className="tg-grow">
                    <strong>{skin}</strong>
                    <small>{gun}, {o.wear}, {o.float.toFixed(4)}</small>
                    <span className="tg-odds" aria-hidden="true"><i style={{ transform: `scaleX(${o.p})` }} /></span>
                  </span>
                  <span className="tg-limit">
                    <strong>{(o.p * 100).toFixed(o.p < 0.1 ? 1 : 0)}%</strong>
                    <small>{usd(o.net)}</small>
                    {full && o.profit != null && <small className={o.profit > 0 ? 'tg-up' : 'tg-down'}>{signed(o.profit)}</small>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="tg-foot">Prices are after the {sellOn === 'steam' ? 'Steam fee (15%)' : 'CSFloat fee (2%)'}. {pricesNote} An average, not a promise.</p>
      </section>

      {editing != null && slots[editing] && (
        <SlotSheet key={editing} slot={slots[editing]} index={editing} onClose={() => setEditing(null)}
          same={slots.filter((s) => s.name === slots[editing].name).length}
          onRemove={() => { setSlots(slots.filter((_, i) => i !== editing)); setEditing(null); }}
          onSave={(s, all) => { setSlots(slots.map((x, i) => (i === editing || (all && x.name === s.name) ? s : x))); setEditing(null); }} />
      )}
    </>
  );
}

function SlotSheet({ slot, index, same, onSave, onRemove, onClose }: {
  slot: Slot; index: number; same: number; onSave: (s: Slot, all: boolean) => void; onRemove: () => void; onClose: () => void;
}) {
  const [float, setFloat] = useState(String(slot.float));
  const [price, setPrice] = useState(slot.price.toFixed(2));
  const [all, setAll] = useState(false);
  const lim = INPUTS[slot.name];
  const ok = validNum(float, lim.min, lim.max) && validNum(price, 0, 1000);
  return (
    <Sheet title={`Slot ${index + 1}: ${slot.name}`} onClose={onClose}>
      <NumberField label="Float" value={float} onChange={setFloat} step={0.005} min={lim.min} max={lim.max} digits={4} hint="Copy the exact float from your skin" />
      <NumberField label="Price paid" prefix="$" value={price} onChange={setPrice} step={0.05} min={0} max={1000} digits={2} />
      {same > 1 && (
        <label className="tg-switch"><span>Change all {same} of this skin</span>
          <input type="checkbox" role="switch" checked={all} onChange={(e) => setAll(e.target.checked)} /></label>
      )}
      <div className="tg-actions">
        <button type="button" className="tg-btn tg-btn-main" disabled={!ok} onClick={() => onSave({ ...slot, float: Number(float), price: Number(price) }, all)}>Save slot</button>
        <button type="button" className="tg-btn" onClick={onRemove}>Remove</button>
      </div>
    </Sheet>
  );
}
