import test from 'node:test';
import assert from 'node:assert/strict';
import {SERVICES} from '../data/initialData';
import {publicStructuredData, structuredDataJson} from './structuredData';
import {withPageMetadata} from './siteMetadata';

test('doctor identity and every offer match the visible service catalogue without adding credentials or ratings', () => {
  const {['@graph']: graph} = publicStructuredData('https://practice.example');
  const doctor = graph.find(node => node['@type'] === 'Person')!;
  assert.equal(doctor.name, 'Dr. Niva Jacob');
  assert.ok(graph.find(node => node['@type'] === 'MedicalOrganization'));
  const services = graph.filter(node => node['@type'] === 'Service');
  const offers = graph.filter(node => node['@type'] === 'Offer');
  assert.equal(services.length, 7);
  for (const source of SERVICES) {
    const service = services.find(node => node['@id'] === `https://practice.example/#service-${source.id}`)!;
    const offer = offers.find(node => node['@id'] === `https://practice.example/#offer-${source.id}`)!;
    assert.ok('description' in service);
    assert.ok('price' in offer && 'priceCurrency' in offer && 'description' in offer);
    assert.equal(service.name, source.name);
    assert.equal(service.description, source.description);
    assert.equal(offer.price, source.fee);
    assert.equal(offer.priceCurrency, 'INR');
    assert.equal(offer.description, `${source.durationMin} minutes · Online`);
  }
  const json = structuredDataJson('https://practice.example');
  assert.doesNotMatch(json, /aggregateRating|reviewRating|KMC-|registrationNo|telephone|streetAddress/);
  const ids = new Set(graph.map(node => node['@id']));
  const checkReferences = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) return value.forEach(checkReferences);
    const item = value as Record<string, unknown>;
    if (item['@id'] && !item['@type']) assert.ok(ids.has(item['@id'] as string), `Missing entity: ${item['@id']}`);
    Object.values(item).forEach(checkReferences);
  };
  checkReferences(graph);
});

test('structured data is safe HTML data, emitted once and omitted from private or policy screens', () => {
  assert.doesNotMatch(structuredDataJson('https://practice.example'), /<|\u2028|\u2029/);
  const first = withPageMetadata('<html><head></head><body></body></html>', 'home', 'https://practice.example');
  const again = withPageMetadata(first, 'home', 'https://practice.example');
  assert.equal(again.match(/type="application\/ld\+json"/g)?.length, 1);
  assert.equal(again.match(/name="author"/g)?.length, 1);
  const raw = again.match(/<script id="niva-structured-data"[^>]*>(.*?)<\/script>/)![1];
  assert.equal(JSON.parse(raw)['@graph'].filter((node: any) => node['@type'] === 'Service').length, 7);
  for (const page of ['portal', 'booking', 'privacy', 'policies', 'cancellation'] as const) {
    assert.doesNotMatch(withPageMetadata(first, page, 'https://practice.example'), /application\/ld\+json/);
  }
});
