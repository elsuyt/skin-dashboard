'use client';
import { useEffect, useRef, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';

export const usd = (n: number | null | undefined) => (n == null ? '—' : `$${n.toFixed(2)}`);
export const signed = (n: number | null | undefined) =>
  n == null ? '—' : `${n < 0 ? '−' : '+'}$${Math.abs(n).toFixed(2)}`;
export const splitName = (n: string) => {
  const [gun, skin] = n.split(' | ');
  return { gun, skin: skin ?? gun };
};
export function ago(at: number, now: number) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export function SkinArt({ src, name, className = '' }: { src?: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`tg-art ${className}`}>
      {src && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        : <span aria-hidden="true">{splitName(name).skin.slice(0, 2)}</span>}
    </span>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div className="tg-seg" role="group" aria-label={label} style={{ '--n': options.length, '--at': at } as React.CSSProperties}>
      <span className="tg-seg-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

// Native <dialog>: focus trap, Escape and inert background come for free.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="tg-sheet" aria-label={title} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="tg-sheet-body">
        <div className="tg-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="tg-icon" aria-label="Close" onClick={() => ref.current?.close()}>
            <XMarkIcon aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

// Text state, not number state, so "0." and "" can exist while typing.
export function NumberField({ label, hint, value, onChange, step, min, max, digits, prefix }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void;
  step: number; min: number; max: number; digits: number; prefix?: string;
}) {
  const n = Number(value);
  const bad = value.trim() === '' || !isFinite(n) || n < min || n > max;
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const bump = (d: number) =>
    onChange(Math.min(max, Math.max(min, (isFinite(n) ? n : min) + d)).toFixed(digits));
  return (
    <div className="tg-field">
      <label htmlFor={id}>{label}</label>
      <div className="tg-stepper">
        <button type="button" aria-label={`Lower ${label}`} onClick={() => bump(-step)}>−</button>
        <span className="tg-input">
          {prefix && <span aria-hidden="true">{prefix}</span>}
          <input id={id} inputMode="decimal" autoComplete="off" value={value} aria-invalid={bad}
            aria-describedby={`${id}-h`} onChange={(e) => onChange(e.target.value.replace(',', '.'))} />
        </span>
        <button type="button" aria-label={`Raise ${label}`} onClick={() => bump(step)}>+</button>
      </div>
      <p id={`${id}-h`} className={bad ? 'tg-bad' : ''}>{bad ? `Enter a number from ${min} to ${max}` : hint}</p>
    </div>
  );
}
export const validNum = (v: string, min: number, max: number) =>
  v.trim() !== '' && isFinite(Number(v)) && Number(v) >= min && Number(v) <= max;
