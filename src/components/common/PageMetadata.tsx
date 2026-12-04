import { useEffect } from 'react';
import type { AppView } from '../../types';
import { PAGE_METADATA } from '../../utils/siteMetadata';
import {structuredDataJson} from '../../utils/structuredData';

export function PageMetadata({ view }: { view: AppView }) {
  useEffect(() => {
    const page = PAGE_METADATA[view === 'admin' || view === 'admin-login' ? 'portal' : view === 'patient-booking' ? 'booking' : view === 'patient-review' ? 'review' : 'home'];
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const origin = canonical ? new URL(canonical.href).origin : window.location.origin;
    const url = new URL(page.path, origin).href;
    const robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    document.title = page.title;
    const existingData = document.getElementById('niva-structured-data');
    if (view === 'patient-home') {
      const script = existingData || document.createElement('script');
      script.id = 'niva-structured-data';
      script.setAttribute('type', 'application/ld+json');
      script.textContent = structuredDataJson(origin);
      if (!existingData) document.head.append(script);
    } else {
      existingData?.remove();
    }
    if (canonical) canonical.href = url;
    const values = {
      description: page.description,
      robots: page.private || robots?.dataset.deploymentNoindex === 'true' ? 'noindex, nofollow' : 'index, follow',
      'og:title': page.title,
      'og:description': page.description,
      'og:url': url,
      'twitter:title': page.title,
      'twitter:description': page.description,
    };
    for (const [key, value] of Object.entries(values)) {
      const meta = document.querySelector<HTMLMetaElement>(`meta[${key.startsWith('og:') ? 'property' : 'name'}="${key}"]`);
      if (meta) meta.content = value;
    }
  }, [view]);
  return null;
}
