import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';
import { ServiceWorkerRegistrar } from '@/components/install-app';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'ARKO', template: '%s · ARKO' },
  description: 'ARKO-WEB — personeels- en werkplekbeheer voor het schildersbedrijf',
  applicationName: 'ARKO',
  appleWebApp: { capable: true, title: 'ARKO', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#1d4ed8',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <body className="min-h-screen font-sans">
        {children}
        <ServiceWorkerRegistrar />
        <Toaster richColors position="top-center" closeButton />
      </body>
    </html>
  );
}
