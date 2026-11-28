import {readdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export function publicBuildIssue(file, content, environment = process.env) {
  const normalized = file.replaceAll('\\', '/');
  if (normalized.split('/').some(part => part.startsWith('.') || /^(?:server|scripts|src|data|backups|node_modules|dist-server)$/i.test(part))) {
    return 'a private or source directory';
  }
  if (!/\.(?:html|css|js|jpg|jpeg|png|webp|svg|ico|txt|xml|woff2?|webmanifest)$/i.test(normalized)) {
    return 'an unexpected public file type';
  }
  if (/(?:^|\/)(?:package(?:-lock)?|tsconfig|vercel)\.json$/i.test(normalized)) return 'a project configuration file';
  for (const pattern of [
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
    /GOCSPX-[A-Za-z0-9_-]{20,}/,
    /1\/\/[A-Za-z0-9_-]{30,}/,
    /AIza[0-9A-Za-z_-]{35}/,
  ]) {
    if (pattern.test(content.toString('utf8'))) return 'a credential signature';
  }
  for (const key of ['ADMIN_PASSWORD', 'DATA_ENCRYPTION_KEY', 'DATABASE_URL', 'POSTGRES_URL', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'RESEND_API_KEY', 'RAZORPAY_KEY_SECRET', 'CRON_SECRET', 'GATEWAY_SECRET']) {
    const value = environment[key];
    if (value && value.length >= 10 && content.includes(Buffer.from(value))) return `the server-only variable ${key}`;
  }
  return null;
}

export async function checkPublicBuild(directory = 'dist', environment = process.env) {
  let count = 0;
  async function walk(folder, prefix = '') {
    for (const entry of await readdir(folder, {withFileTypes: true})) {
      const relative = path.posix.join(prefix, entry.name);
      const absolute = path.join(folder, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Refusing to publish a symlink: ${relative}`);
      if (entry.isDirectory()) await walk(absolute, relative);
      else {
        const issue = publicBuildIssue(relative, await readFile(absolute), environment);
        if (issue) throw new Error(`Public build blocked: ${relative} contains ${issue}. No credential values are logged.`);
        count++;
      }
    }
  }
  await walk(directory);
  console.log(`Checked ${count} public files: no private files or matching server credentials.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await checkPublicBuild();
