# Deployment and source protection

## Repository visibility

The primary repository is `drnivajacob-a11y/Main-website`. Only its owner or an administrator can change its visibility. The connected collaborator has write permission, not administration permission; the owner is handling the visibility change manually. The older `Jackjack80085/niva` repository is a separate copy and must also be made private if source privacy is required. A private repository does not remove copies previously downloaded or independently forked.

## Private files

- Environment files, local credentials, keys, databases and backup exports are excluded from Git.
- Vite production source maps are explicitly disabled.
- The prerender manifest is removed after it is used to resolve image assets.
- The production build checks every public artifact. It rejects private/source directories, unexpected file types, symlinks, common credential signatures, and exact matches for configured server-only secrets. The check logs file names and variable names, never credential values.
- Vercel routes requests for source, configuration, database, backup and source-map paths to the existing function's early 404 response. These requests do not reach database initialization.
- The public output directory remains `dist`. The backend bundle stays outside it in `dist-server` and is used only by the serverless function.

The browser must download the public interface's HTML, CSS, JavaScript and images. Those files cannot be made confidential while keeping the website public. Authorization, session validation, database access and provider credentials must remain on the server; minifying frontend code is not an access control.

## Verification

Run `npm run lint`, `npm test`, `npm run build`, and `npm audit --omit=dev` before publishing. Confirm that normal pages and booking APIs still work, and that `/.env`, `/.git/config`, `/.vite/manifest.json`, `/server/app.ts`, `/src/App.tsx`, `/data/niva.sqlite`, `/dist-server/vercel.js` and source-map URLs return 404 without file content.

The local audit checked the available Git history for common secret signatures and matching values from ignored local configuration. A clean pattern scan and dependency audit reduce risk; they are not a guarantee that a system has no vulnerabilities. Any credential known to have been exposed should be revoked or rotated; removing a file from the current branch is insufficient.

References: [GitHub repository visibility](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility), [Vercel environment variables](https://vercel.com/docs/environment-variables).
