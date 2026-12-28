import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Canada Job Radar — Cybersecurity & PM',
    short_name: 'CA Job Radar',
    description:
      'Scheduled radar for Cybersecurity and Project Manager openings across Canada.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#0f172a',
    orientation: 'portrait-primary',
    categories: ['business', 'productivity'],
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Cybersecurity Jobs',
        short_name: 'Cybersecurity',
        url: '/?category=cybersecurity',
      },
      {
        name: 'Project Manager Jobs',
        short_name: 'Project Mgr',
        url: '/?category=project_manager',
      },
    ],
  };
}
