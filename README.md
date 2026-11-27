# Dr. Niva Jacob — online practice

React/TypeScript frontend with a Node 24 Express booking API. Vercel serves the frontend and runs the API as a Function; shared Postgres stores bookings, sessions, approvals and event registrations. Local development uses encrypted SQLite by default.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open localhost:3000. The local gateway forwards to a private API on 127.0.0.1:3001 and Vite on 127.0.0.1:3002. The development admin password is `2026`; override ADMIN_PASSWORD in `.env.local`.

For Vercel, configure production-only DATABASE_URL (or POSTGRES_URL), ADMIN_PASSWORD (at least 12 characters), DATA_ENCRYPTION_KEY (64 hex characters), APP_URL (the public HTTPS origin), CRON_SECRET and NODEJS_HELPERS=0. Deploy the existing project with its included `vercel.json`. `/api/*` routes to `api/index.js`; frontend routes retain their SPA fallback. The function uses Node 24 in Singapore (`sin1`). Preview deployments need their own isolated database and environment settings and fail closed until configured.

The appointment flow is request → admin approval → Google Calendar appointment and Google Meet link → confirmation email. Appointment checkout is disabled; fees are handled directly by the practice during the session. Calendar, email and event payment adapters are implemented but intentionally disabled until their accounts are configured. Missing providers report setup pending; queued work remains retryable.

```sh
npm test
npm run lint
npm run build
```

See [backend setup and API guide](server/README.md) and [security boundaries](server/SECURITY.md). `npm start` remains available for a persistent Node installation with the local filtering gateway; Vercel uses the exported Function instead.

## Page metadata and moving hosts

Set `SITE_URL` to the final public HTTPS origin (for example, `https://your-domain.com`) **before building** on the new host. Do not include a path, query or fragment. The build uses `SITE_URL`, then `APP_URL`, then `VERCEL_PROJECT_PRODUCTION_URL` or `VERCEL_URL`. Keep the backend's `APP_URL` set to the same live origin for cookies, request validation and emailed booking links. These values are public origins, not credentials. Redeploy after changing them.

The build writes complete titles, descriptions, canonical URLs, Open Graph and Twitter tags directly into HTML, along with `robots.txt` and `sitemap.xml`. No JavaScript is needed to read sharing metadata. `/portal` and `/portal/` serve a separate noindex document; the public sitemap includes only the homepage and privacy notice. Vercel Preview builds are noindex and disallow crawling. Booking is a fragment view of the homepage, so its canonical stays at `/`; the browser title updates when entering booking or the portal.

The 1200 × 630 sharing image is `public/images/dr-niva-social.jpg`. Its editable layout is `docs/social-card.html`, which can be previewed through the local Vite server and captured at exactly 1200 × 630. It uses the existing hero portrait and brand fonts; no domain is printed in the image. The canonical and sharing-image URLs adapt to `SITE_URL` at build time. Social platforms may cache earlier previews until they re-fetch the page.
