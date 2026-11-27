import test from 'node:test';
import assert from 'node:assert/strict';
import { pathForView, resolveAppView } from './routes';

test('the direct portal path requires a verified session, including on reload', () => {
  for (const pathname of ['/portal', '/portal/']) {
    assert.equal(resolveAppView(pathname, '', false), 'admin-login');
    assert.equal(resolveAppView(pathname, '', true), 'admin');
    assert.equal(resolveAppView(pathname, '#booking', false), 'admin-login');
  }
});

test('public website hashes cannot open the portal, even for a signed-in doctor', () => {
  for (const hash of ['', '#admin', '#admin-portal', '#portal', '#login', '#about']) {
    assert.equal(resolveAppView('/', hash, false), 'patient-home');
    assert.equal(resolveAppView('/', hash, true), 'patient-home');
  }
  assert.equal(resolveAppView('/', '#booking', false), 'patient-booking');
  assert.equal(resolveAppView('/', '#book', true), 'patient-booking');
});

test('navigation uses the portal slug and leaves it for public views', () => {
  assert.equal(pathForView('admin-login'), '/portal');
  assert.equal(pathForView('admin'), '/portal');
  assert.equal(pathForView('patient-home'), '/');
  assert.equal(pathForView('patient-booking'), '/#booking');
});
