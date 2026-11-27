import test from 'node:test';
import assert from 'node:assert/strict';
import { siteOrigin, withPageMetadata } from './siteMetadata';

const html = '<!doctype html><html><head><meta charset="UTF-8"><title>Old</title><meta name="description" content="old"><meta property="og:title" content="old"><meta name="twitter:card" content="summary"><link rel="canonical" href="https://old.example/"></head><body><script src="/assets/app.js"></script></body></html>';

test('a new hosting origin replaces every canonical and social URL without changing the app assets', () => {
  const page = withPageMetadata(html, 'home', 'https://new-practice.example');
  assert.ok(page.includes('href="https://new-practice.example/"'));
  assert.ok(page.includes('content="https://new-practice.example/images/dr-niva-social.jpg"'));
  assert.ok(page.includes('content="1200"') && page.includes('content="630"'));
  assert.ok(page.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(page.includes('Psychiatrist, Sexologist &amp; Therapist'));
  assert.equal((page.match(/<title>/g) || []).length, 1);
  assert.equal((page.match(/name="description"/g) || []).length, 1);
  assert.equal((page.match(/property="og:title"/g) || []).length, 1);
  assert.ok(!page.includes('old.example'));
  assert.ok(page.indexOf('charset="UTF-8"') < 100);
  assert.ok(page.includes('<script src="/assets/app.js"></script>'));
  assert.equal(withPageMetadata(page, 'home', 'https://new-practice.example').match(/name="robots"/g)?.length, 1);
});

test('portal and preview responses are noindex while the privacy page has its own metadata', () => {
  const portal = withPageMetadata(html, 'portal', 'https://practice.example');
  const privacy = withPageMetadata(html, 'privacy', 'https://practice.example');
  assert.ok(portal.includes('<title>Doctor Portal | Dr. Niva Jacob</title>'));
  assert.ok(portal.includes('content="noindex, nofollow"'));
  assert.ok(portal.includes('href="https://practice.example/portal"'));
  assert.ok(privacy.includes('<title>Privacy Notice | Dr. Niva Jacob</title>'));
  assert.ok(privacy.includes('href="https://practice.example/privacy.html"'));
  assert.ok(privacy.includes('content="index, follow"'));
  const preview = withPageMetadata(html, 'home', 'https://practice.example', true);
  assert.ok(preview.includes('content="noindex, nofollow" data-deployment-noindex="true"'));
});

test('site origin is configurable and rejects credentials, insecure public URLs and paths', () => {
  assert.equal(siteOrigin({SITE_URL:'https://new.example/',APP_URL:'https://old.example'}), 'https://new.example');
  assert.equal(siteOrigin({APP_URL:'https://practice.example'}), 'https://practice.example');
  assert.equal(siteOrigin({VERCEL_PROJECT_PRODUCTION_URL:'new-project.vercel.app',VERCEL_URL:'preview.vercel.app'}), 'https://new-project.vercel.app');
  assert.equal(siteOrigin({VERCEL_URL:'preview.vercel.app'}), 'https://preview.vercel.app');
  assert.equal(siteOrigin({}), 'http://localhost:3000');
  for (const SITE_URL of ['http://public.example', 'https://user:password@practice.example', 'https://practice.example/path', 'https://practice.example/?x=1', 'https://practice.example/#token', 'javascript:alert(1)']) {
    assert.throws(() => siteOrigin({SITE_URL}));
  }
});
