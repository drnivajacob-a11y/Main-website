import test from 'node:test';
import assert from 'node:assert/strict';
import {publicBuildIssue} from '../../scripts/check-public-build.mjs';

test('the public artifact guard blocks source, secrets, maps and backups while allowing site assets', () => {
  for (const file of ['.env', '.git/config', '.vite/manifest.json', 'server/app.js', 'src/App.tsx', 'data/backup.sql', 'assets/app.js.map', 'backup.dump', 'package.json']) {
    assert.ok(publicBuildIssue(file, Buffer.from('content'), {}), file);
  }
  for (const file of ['index.html', 'portal.html', 'policies.css', 'robots.txt', 'sitemap.xml', 'assets/app.js', 'images/doctor.webp']) {
    assert.equal(publicBuildIssue(file, Buffer.from('public content'), {}), null, file);
  }
  assert.ok(publicBuildIssue('assets/app.js', Buffer.from('example-server-only-value'), {ADMIN_PASSWORD: 'example-server-only-value'}));
  assert.ok(publicBuildIssue('index.html', Buffer.from('-----BEGIN PRIVATE KEY-----'), {}));
});
