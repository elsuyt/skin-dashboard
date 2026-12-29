'use client';
import dynamic from 'next/dynamic';

// Client-only: the saved contract lives in localStorage, so there is nothing
// useful to render on the server and rendering it would mismatch on load.
const TradeApp = dynamic(() => import('@/components/trade/TradeApp').then((m) => m.TradeApp), {
  ssr: false,
  loading: () => <div className="tg"><p className="tg-boot" role="status">Loading your trade-ups</p></div>,
});

export default function TradePage() {
  return <TradeApp />;
}
