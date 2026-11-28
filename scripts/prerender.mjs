import {readFile, writeFile, rm} from 'node:fs/promises';
import {createServer} from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({
  mode: 'production',
  logLevel: 'error',
  appType: 'custom',
  server: {middlewareMode: true, hmr: false, watch: null},
});
try {
  const {renderPublicHome} = await server.ssrLoadModule('/src/entry-server.tsx');
  const {SERVICES} = await server.ssrLoadModule('/src/data/initialData.ts');
  let markup = renderPublicHome();
  const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'));
  for (const [source, entry] of Object.entries(manifest)) {
    if (!entry.file || !/\.(?:webp|jpe?g|png|svg)$/.test(source)) continue;
    markup = markup.replaceAll('/' + source, '/' + entry.file);
  }
  if (markup.includes('/src/assets/')) throw new Error('A prerendered image was not resolved to its production asset.');
  const escape = value => value.replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;'}[character]));
  for (const service of SERVICES) {
    assert.ok(markup.includes(`id="service-${service.id}"`), `Missing public service: ${service.id}`);
    for (const paragraph of service.description.split('\n\n')) {
      assert.ok(markup.includes(escape(paragraph)), `Missing original service text: ${service.id}`);
    }
  }
  assert.equal(markup.match(/<h1\b/g)?.length, 1);
  assert.doesNotMatch(markup, /type="password"|bookingPolicyAcceptedAt|accessHash|patientEmail/);
  const html = await readFile('dist/index.html', 'utf8');
  if (!html.includes('<div id="root"></div>')) throw new Error('The public render target is missing.');
  await writeFile('dist/index.html', html.replace('<div id="root"></div>', `<div id="root" data-prerender="home">${markup}</div>`));
  // The manifest is only needed by this build step, never by the public site.
  await rm('dist/.vite', {recursive: true, force: true});
  console.log('Prerendered the existing public homepage for users and search engines.');
} finally {
  await server.close();
}
