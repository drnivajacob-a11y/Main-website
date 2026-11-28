import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { siteOrigin, withPageMetadata } from './src/utils/siteMetadata';

export default defineConfig(({mode}) => {
  const env = {...loadEnv(mode, process.cwd(), ['SITE_URL', 'APP_URL', 'VERCEL_']), ...process.env};
  const origin = siteOrigin(env);
  const deploymentNoindex = env.VERCEL_ENV === 'preview';
  let outDir = '';
  let building = false;
  const metadata: Plugin = {
    name: 'niva-site-metadata',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir); building = config.command === 'build'; },
    transformIndexHtml(html, context) {
      return withPageMetadata(html, /^\/portal\/?$/.test(context.path) ? 'portal' : 'home', origin, deploymentNoindex);
    },
    async closeBundle() {
      if (!building) return;
      const home = await readFile(path.join(outDir, 'index.html'), 'utf8');
      const publicPages = [
        ['privacy.html', 'privacy'],
        ['policies.html', 'policies'],
        ['cancellation-rescheduling.html', 'cancellation'],
      ] as const;
      await Promise.all([
        writeFile(path.join(outDir, 'portal.html'), withPageMetadata(home, 'portal', origin, deploymentNoindex)),
        ...publicPages.map(async ([file, page]) => {
          const filePath = path.join(outDir, file);
          const html = await readFile(filePath, 'utf8');
          await writeFile(filePath, withPageMetadata(html, page, origin, deploymentNoindex));
        }),
        writeFile(path.join(outDir, 'robots.txt'), deploymentNoindex ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /portal\nAllow: /api/events$\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`),
        writeFile(path.join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url>${publicPages.map(([file]) => `<url><loc>${origin}/${file}</loc></url>`).join('')}</urlset>\n`),
      ]);
    },
  };
  return {
    build: { manifest: true, sourcemap: false },
    plugins: [react(), tailwindcss(), metadata],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      strictPort: true,
      fs: { strict: true, allow: [process.cwd()], deny: ['**/.env', '**/.env.*', '**/*.{key,pem,crt,sqlite,sqlite-wal,sqlite-shm}', path.resolve(process.cwd(), 'data') + '/**', '**/server/**', '**/scripts/**', '**/.git/**'] },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
