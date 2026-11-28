# Public website SEO

The visible website wording remains the source of truth. The service names, descriptions, fees and durations are maintained in `src/data/initialData.ts`; structured data reads that same catalogue. Do not add invented credentials, ratings, addresses or treatment outcomes to the metadata.

## Rendering and discoverability

`npm run build` generates the public page metadata, then prerenders the existing React homepage into `dist/index.html`. The browser hydrates this public snapshot; booking and portal views mount separately. The render runs without browser storage or API requests. Never add authenticated or patient-specific content to this build step.

All seven service descriptions remain in the initial HTML, with the existing expandable interface. Service fragments have stable IDs. Navigation and footer section links use ordinary anchors. The public sitemap contains real public pages, rather than separate URLs for hash fragments. The portal remains noindex, and robots.txt excludes portal and API paths, with an explicit exception for the public event feed needed to render an enabled event on the homepage.

`SITE_URL` should be `https://drnivajacob.com`. Canonical, social-sharing and structured-data URLs all use this configured origin. Preview deployments remain noindex.

## Structured data

The public homepage includes a Person for Dr. Niva Jacob, a MedicalOrganization for the online practice, a WebSite, a WebPage and an OfferCatalog connecting the seven Services and their Offers. An online practice does not acquire an invented street address or local-business reviews. No booking details or private meeting links are included. The catalogue is removed from booking/portal views and is not duplicated on policy pages.

## Verification

- `npm run lint`
- `npm test`
- `SITE_URL=https://drnivajacob.com npm run build`
- The build fails if service descriptions, public image paths or the public render target are missing.
- Check the raw production HTML, not just the JavaScript-rendered DOM, for the doctor, service descriptions and JSON-LD.
- Confirm that hydration, mobile navigation, service expansion and the booking acknowledgement still work in the production build.

Once the site owner has verified the domain in Google Search Console, submit `https://drnivajacob.com/sitemap.xml` and inspect the homepage URL. Structured data supports interpretation of the existing content; it does not guarantee a rich result or a ranking.

References: [Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [Google structured-data policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies), [Schema.org Service](https://schema.org/Service).
