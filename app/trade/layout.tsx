import type { Metadata, Viewport } from 'next';
import './glass.css';

export const metadata: Metadata = {
  title: 'Trade-Ups',
  description: 'Snipe inputs and plan contracts',
  manifest: '/trade/app.webmanifest',
  icons: { icon: '/trade/icon-192.png', apple: '/trade/icon-180.png' },
  appleWebApp: { capable: true, title: 'Trade-Ups', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0d12',
};

export default function TradeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
