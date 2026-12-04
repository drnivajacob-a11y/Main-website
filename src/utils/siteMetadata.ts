import {structuredDataJson} from './structuredData';

export const SITE_NAME = 'Dr. Niva Jacob';
export const SOCIAL_IMAGE = '/images/dr-niva-social.jpg';
export const SOCIAL_IMAGE_ALT = 'Dr. Niva Jacob — Psychiatrist, Sexologist and Therapist. Care that understands you.';

export const PAGE_METADATA = {
  home: {
    title: 'Dr. Niva Jacob | Online Psychiatrist, Sexologist & Therapist',
    description: 'Online psychiatric consultations, anxiety therapy, couple therapy and sexual health support with Dr. Niva Jacob. Consult online through Google Meet.',
    path: '/',
    private: false,
  },
  booking: {
    title: 'Book an Appointment | Dr. Niva Jacob',
    description: 'Request an online consultation or therapy session with Dr. Niva Jacob. Choose your service and preferred time for review by the practice.',
    path: '/', // Booking uses a fragment on the same public page.
    private: false,
  },
  review: {
    title: 'Private Feedback | Dr. Niva Jacob',
    description: 'Share private feedback about your online consultation with Dr. Niva Jacob.',
    path: '/review',
    private: true,
  },
  privacy: {
    title: 'Privacy Notice | Dr. Niva Jacob',
    description: 'How Dr. Niva Jacob’s online practice uses appointment information, protects booking access, and connects Google Calendar, Meet and Gmail.',
    path: '/privacy.html',
    private: false,
  },
  policies: {
    title: 'Consultation Policies | Dr. Niva Jacob',
    description: 'Read about online consultations with Dr. Niva Jacob, Google Meet, clinical suitability, and the scope and limitations of care.',
    path: '/policies.html',
    private: false,
  },
  cancellation: {
    title: 'Cancellation & Rescheduling | Dr. Niva Jacob',
    description: 'Dr. Niva Jacob’s 36-hour cancellation and no-show policy, one free reschedule with more than 36 hours’ notice, and fees for further changes.',
    path: '/cancellation-rescheduling.html',
    private: false,
  },
  portal: {
    title: 'Doctor Portal | Dr. Niva Jacob',
    description: 'Private sign-in for Dr. Niva Jacob’s appointment workspace.',
    path: '/portal',
    private: true,
  },
} as const;
export type MetadataPage = keyof typeof PAGE_METADATA;

export function siteOrigin(env: Record<string, string | undefined>): string {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  const value = env.SITE_URL || env.APP_URL || (host ? `https://${host}` : 'http://localhost:3000');
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) ||
      url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SITE_URL must be the public HTTPS origin, without a path, query, credentials or fragment.');
  }
  return url.origin;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]!));

export function withPageMetadata(html: string, page: MetadataPage, origin: string, deploymentNoindex = false): string {
  const data = PAGE_METADATA[page];
  const absolute = (path: string) => new URL(path, origin).href;
  const meta = (key: string, value: string, property = false, extra = '') =>
    `<meta ${property ? 'property' : 'name'}="${key}" content="${escapeHtml(value)}"${extra}>`;
  const tags = [
    `<title>${escapeHtml(data.title)}</title>`,
    meta('description', data.description),
    meta('robots', data.private || deploymentNoindex ? 'noindex, nofollow' : 'index, follow', false,
      ` data-deployment-noindex="${deploymentNoindex}"`),
    `<link rel="canonical" href="${escapeHtml(absolute(data.path))}">`,
    meta('og:site_name', SITE_NAME, true),
    meta('og:title', data.title, true),
    meta('og:description', data.description, true),
    meta('og:type', 'website', true),
    meta('og:locale', 'en_IN', true),
    meta('og:url', absolute(data.path), true),
    meta('og:image', absolute(SOCIAL_IMAGE), true),
    meta('og:image:secure_url', absolute(SOCIAL_IMAGE), true),
    meta('og:image:type', 'image/jpeg', true),
    meta('og:image:width', '1200', true),
    meta('og:image:height', '630', true),
    meta('og:image:alt', SOCIAL_IMAGE_ALT, true),
    meta('twitter:card', 'summary_large_image'),
    meta('twitter:title', data.title),
    meta('twitter:description', data.description),
    meta('twitter:image', absolute(SOCIAL_IMAGE)),
    meta('twitter:image:alt', SOCIAL_IMAGE_ALT),
    meta('theme-color', '#FAF7F0'),
    meta('author', SITE_NAME),
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
    ...(page === 'home' ? [`<script id="niva-structured-data" type="application/ld+json">${structuredDataJson(origin)}</script>`] : []),
  ];
  return html
    .replace(/<meta\b[^>]*charset\s*=[^>]*>/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:description|robots|author|theme-color|og:[^"']*|twitter:[^"']*)["'][^>]*>/gi, '')
    .replace(/<script\b[^>]*id=["']niva-structured-data["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*rel\s*=\s*["'](?:canonical|icon)["'][^>]*>/gi, '')
    .replace(/<head\b[^>]*>/i, head => `${head}\n    <meta charset="UTF-8">\n    ${tags.join('\n    ')}`);
}
