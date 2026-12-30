/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { version } from './package.json';

// Изображения машин: цвет по умолчанию каждой модели — в предзагрузке (офлайн сразу),
// остальные цвета кэшируются после первого показа.
const carAssets = JSON.parse(readFileSync('src/data/carAssets.json', 'utf8')) as Record<
  string,
  { colors: Record<string, string>; defaultColor: string; createdAt: string; mask?: string }
>;
const carPrecache = Object.values(carAssets).flatMap((a) =>
  [a.colors[a.defaultColor], a.mask].filter((path): path is string => !!path)
    .map((url) => ({ url, revision: a.createdAt })),
);

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'WASHFLOW — помощник на мойке',
        short_name: 'WASHFLOW',
        description: 'Пошаговая мойка автомобиля: точные дозировки химии для вашего оборудования',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b1013',
        theme_color: '#0b1013',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/icon-1024.png', sizes: '1024x1024', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        additionalManifestEntries: carPrecache,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // фото товаров с сайтов производителей: после первого показа доступны офлайн
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/cars/'),
            handler: 'CacheFirst',
            options: { cacheName: 'car-images', expiration: { maxEntries: 400 } },
          },
          {
            urlPattern: ({ request, sameOrigin }) => !sameOrigin && request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'product-images',
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/src/data/vehicleData.ts')) return 'vehicle-catalog';
          if (id.endsWith('/src/data/catalog.json') || id.endsWith('/src/data/shop.json')) return 'wash-catalog';
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
});
