'use client';
import { useCallback, useEffect, useState } from 'react';
import { AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import { MAX_DAILY_PESOS, type BuyerCommand, type BuyerState } from '@/lib/steam-buyer';
import { NumberField, Sheet, ago, splitName, validNum } from './bits';

const php = (cents: number) => `₱${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const QUIET_MS = 10 * 60_000;

export function SteamBuyer() {
  const [s, setS] = useState<BuyerState | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState(false);
  const [arming, setArming] = useState(false);
  const [msg, setMsg] = useState('');
  const [fastUntil, setFastUntil] = useState(0);
  // What was asked for but not yet reported back by the bot.
  const [want, setWant] = useState<{ on?: boolean; daily?: number; skins: Record<string, boolean> }>({ skins: {} });

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/steam-buyer');
      if (!res.ok) throw new Error();
      const { state } = (await res.json()) as { state: BuyerState | null };
      setS(state); setNow(Date.now());
      if (state) setWant((w) => ({
        on: w.on === state.on ? undefined : w.on,
        daily: w.daily === state.dailyCents / 100 ? undefined : w.daily,
        skins: Object.fromEntries(Object.entries(w.skins).filter(([n, buy]) => buy === state.off.includes(n))),
      }));
    } catch { setMsg('Could not reach the buyer. Showing the last thing it said.'); }
  }, []);
  useEffect(() => {
    const tick = () => { if (!document.hidden) void load(); };
    const first = setTimeout(tick, 0);
    const fast = fastUntil > Date.now();
    const id = setInterval(tick, fast ? 10_000 : 60_000);
    // If the bot never answers, stop pretending the change is on its way.
    const stop = fast ? setTimeout(() => { setFastUntil(0); setWant({ skins: {} }); setMsg(''); }, fastUntil - Date.now()) : undefined;
    return () => { clearTimeout(first); clearInterval(id); clearTimeout(stop); };
  }, [load, fastUntil]);

  async function send(cmd: BuyerCommand, mark: () => void) {
    try {
      const res = await fetch('/api/steam-buyer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `error ${res.status}`);
      mark(); setMsg('Sent. Your PC picks it up within about 2 minutes.'); setFastUntil(Date.now() + 240_000);
    } catch (e) { setMsg(`Not sent: ${e instanceof Error ? e.message : e}`); }
  }

  if (s === undefined) return <div className="tg-glass tg-buyer" role="status">Checking auto-buy</div>;
  if (!s) return <div className="tg-glass tg-buyer"><strong>Auto-buy is not running</strong><small>Start the steam-buyer bot on your PC to use it.</small></div>;
  const quiet = now - s.updatedAt > QUIET_MS;
  const daily = want.daily ?? s.dailyCents / 100;
  const buys = s.spends.filter((x) => x.status !== 'failed').slice(0, 5);
  const status = want.on === true ? 'Turning on' : want.on === false ? 'Turning off' : s.on ? 'Auto-buy is on' : 'Auto-buy is off';

  return (
    <div className="tg-glass tg-buyer" data-on={s.on && !quiet}>
      <div className="tg-buyer-top">
        <div className="tg-grow">
          <strong>{status}</strong>
          <small>{php(s.spentCents)} of {php(s.dailyCents)} used in the last 24 hours</small>
        </div>
        <button type="button" className="tg-icon" aria-label="Auto-buy settings" onClick={() => setSheet(true)}><AdjustmentsHorizontalIcon aria-hidden="true" /></button>
      </div>
      <span className="tg-buyer-bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, s.dailyCents ? s.spentCents / s.dailyCents : 1)})` }} /></span>
      {quiet && <p className="tg-note">Your PC last answered {ago(s.updatedAt, now)}. It can&apos;t buy while the PC is off, and it may not see changes.</p>}
      {s.stopped && !s.on && <p className="tg-note">It stopped itself: {s.stopped}</p>}
      {s.on && s.limitedUntil && s.limitedUntil > now && <p className="tg-note">Steam is limiting lookups. It continues by itself.</p>}
      {arming ? (
        <div className="tg-buyer-ask" role="group" aria-label="Confirm auto-buy">
          <p>Your PC will spend up to <b>{php(daily * 100)}</b> of Steam wallet money every 24 hours without asking you. Steam doesn&apos;t allow buying bots and could restrict your account.</p>
          <div className="tg-actions">
            <button type="button" className="tg-btn tg-btn-main" onClick={() => { setArming(false); void send({ type: 'on' }, () => setWant((w) => ({ ...w, on: true }))); }}>Yes, turn it on</button>
            <button type="button" className="tg-btn" onClick={() => setArming(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="tg-actions">
          {s.on || want.on
            ? <button type="button" className="tg-btn tg-btn-main" disabled={want.on === false} onClick={() => void send({ type: 'off' }, () => setWant((w) => ({ ...w, on: false })))}>Turn off</button>
            : <button type="button" className="tg-btn tg-btn-main" disabled={quiet} onClick={() => setArming(true)}>Turn on auto-buy</button>}
        </div>
      )}
      {msg && <p className="tg-foot" role="status">{msg}</p>}
      {buys.length > 0 && (
        <ul className="tg-buyer-list" aria-label="Latest buys">
          {buys.map((b) => <li key={b.id}><span className="tg-grow"><b>{splitName(b.name).skin}</b><small>{ago(b.at, Math.max(now, b.at))}{b.float != null && `, float ${b.float.toFixed(4)}`}</small></span>
            <span>{php(b.cents)}{b.status === 'unknown' && <small className="tg-warn">check Steam</small>}</span></li>)}
        </ul>
      )}
      {sheet && <Settings s={s} want={want} daily={daily} onClose={() => setSheet(false)}
        onDaily={(pesos) => void send({ type: 'daily', pesos }, () => setWant((w) => ({ ...w, daily: pesos })))}
        onSkin={(name, buy) => void send({ type: 'skin', name, buy }, () => setWant((w) => ({ ...w, skins: { ...w.skins, [name]: buy } })))} msg={msg} />}
    </div>
  );
}

function Settings({ s, want, daily, onClose, onDaily, onSkin, msg }: {
  s: BuyerState; want: { skins: Record<string, boolean> }; daily: number; msg: string;
  onClose: () => void; onDaily: (pesos: number) => void; onSkin: (name: string, buy: boolean) => void;
}) {
  const [value, setValue] = useState(String(daily));
  const ok = validNum(value, 0, MAX_DAILY_PESOS) && Number.isInteger(Number(value));
  return (
    <Sheet title="Auto-buy settings" onClose={onClose}>
      <NumberField label="Most to spend in 24 hours" prefix="₱" value={value} onChange={setValue} step={500} min={0} max={MAX_DAILY_PESOS} digits={0} hint="Whole pesos. No single skin over ₱800." />
      <button type="button" className="tg-btn tg-btn-main tg-wide" disabled={!ok || Number(value) === daily} onClick={() => onDaily(Number(value))}>Save daily limit</button>
      {msg && <p className="tg-foot" role="status">{msg}</p>}
      <h3 className="tg-h3">Skins it can buy</h3>
      <ul className="tg-switches">
        {s.skins.map((name) => {
          const buy = want.skins[name] ?? !s.off.includes(name);
          const { gun, skin } = splitName(name);
          return (
            <li key={name}>
              <button type="button" role="switch" aria-checked={buy} onClick={() => onSkin(name, !buy)}>
                <span className="tg-grow"><strong>{skin.replace(/ \(.*\)$/, '')}</strong><small>{gun}, {name.endsWith('(Field-Tested)') ? 'Field-Tested' : 'Minimal Wear'}</small></span>
                <i aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
