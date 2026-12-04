import type { MetadataRoute } from 'next';

/** Web App Manifest: lets painters install ARKO on the home screen without Play Store / App Store. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'ARKO Schilders',
    short_name: 'ARKO',
    description: 'Check in op je werkadres en vraag Extra aan',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f8fafc',
    theme_color: '#1d4ed8',
    lang: 'nl',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
