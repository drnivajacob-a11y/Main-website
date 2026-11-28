import {DOCTOR_INFO, SERVICES} from '../data/initialData';

export function publicStructuredData(origin: string) {
  const url = (path: string) => new URL(path, origin).href;
  const id = (fragment: string) => url('/#' + fragment);
  const reference = (fragment: string) => ({'@id': id(fragment)});
  const offerId = (serviceId: string) => 'offer-' + serviceId;
  const serviceId = (serviceId: string) => 'service-' + serviceId;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Person', '@id': id('doctor'), name: DOCTOR_INFO.name,
        jobTitle: ['Psychiatrist', 'Sexologist', 'Therapist'],
        url: url('/#introduction'), image: url('/images/dr-niva-social.jpg'),
        worksFor: reference('practice'),
        sameAs: ['https://www.instagram.com/thecurlyshrink/', 'https://www.youtube.com/@thecurlyshrink'],
      },
      {
        '@type': 'MedicalOrganization', '@id': id('practice'), name: DOCTOR_INFO.name,
        url: url('/'), email: 'drnivajacob@gmail.com',
        image: url('/images/dr-niva-social.jpg'),
        hasOfferCatalog: reference('services'),
      },
      {
        '@type': 'WebSite', '@id': id('website'), name: DOCTOR_INFO.name,
        url: url('/'), inLanguage: 'en', publisher: reference('practice'),
      },
      {
        '@type': 'WebPage', '@id': id('webpage'), url: url('/'),
        name: 'Dr. Niva Jacob | Online Psychiatrist, Sexologist & Therapist',
        isPartOf: reference('website'), about: reference('doctor'),
        mainEntity: reference('services'), inLanguage: 'en',
      },
      {
        '@type': 'OfferCatalog', '@id': id('services'), name: 'Consultations & Therapy',
        url: url('/#consultations'),
        itemListElement: SERVICES.map(service => reference(offerId(service.id))),
      },
      ...SERVICES.flatMap(service => [
        {
          '@type': 'Service', '@id': id(serviceId(service.id)), name: service.name,
          description: service.description,
          serviceType: service.category === 'psychiatric' ? 'Online psychiatric consultation' : 'Online therapy',
          url: id(serviceId(service.id)), provider: reference('practice'),
          availableChannel: {'@type': 'ServiceChannel', serviceUrl: url('/#booking')},
          offers: reference(offerId(service.id)),
        },
        {
          '@type': 'Offer', '@id': id(offerId(service.id)),
          price: service.fee, priceCurrency: 'INR',
          description: `${service.durationMin} minutes · Online`,
          url: id(serviceId(service.id)), itemOffered: reference(serviceId(service.id)),
        },
      ]),
    ],
  };
}

// JSON-LD is data, never executable script. Escape HTML-significant characters.
export const structuredDataJson = (origin: string) => JSON.stringify(publicStructuredData(origin))
  .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
