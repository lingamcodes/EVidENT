// Writes public/config.js from Vercel environment variables, so no keys live in git.
// Vercel → Project → Settings → Environment Variables:
//   SUPABASE_URL       e.g. https://<ref>.supabase.co   (dev now, prod before launch)
//   SUPABASE_ANON_KEY  the publishable / anon key — never the service_role key
const fs = require('fs');
const path = require('path');

// Trim: values pasted into Vercel easily pick up stray spaces/tabs/newlines.
const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_ANON_KEY || '').trim();
if (!url || !key) {
  // Names only, never values: says what to fix in Vercel → Settings → Environment Variables.
  const missing = [!url && 'SUPABASE_URL', !key && 'SUPABASE_ANON_KEY'].filter(Boolean);
  const similar = Object.keys(process.env).filter((n) => /supabase/i.test(n));
  console.error(`Missing for the "${process.env.VERCEL_ENV || 'local'}" environment (branch ${process.env.VERCEL_GIT_COMMIT_REF || '?'}): ${missing.join(' and ')}.`);
  console.error(`Names containing "supabase" that this build can see: ${similar.join(', ') || 'none'}.`);
  process.exit(1);
}

// Everything in config.js is public, so stop the build if someone pastes a secret key.
const jwtRole = (() => {
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch { return null; }
})();
if (key.startsWith('sb_secret_') || jwtRole === 'service_role') {
  console.error('SUPABASE_ANON_KEY is a SECRET key. Use the publishable / anon key instead.');
  process.exit(1);
}

const out = path.join(__dirname, 'public', 'config.js');
// Optional store links for the website's "Get the app" buttons (once the app is listed).
const iosStoreUrl = (process.env.IOS_STORE_URL || '').trim() || undefined;
const androidStoreUrl = (process.env.ANDROID_STORE_URL || '').trim() || undefined;
fs.writeFileSync(out, `window.EVIDENT_CONFIG = ${JSON.stringify({ supabaseUrl: url, supabaseKey: key, iosStoreUrl, androidStoreUrl })};\n`);
console.log('Wrote', out);

// robots.txt and sitemap.xml need the full site address: SITE_URL if set (own domain),
// otherwise Vercel's production address. /invite and /web are noindex, and Terms / Privacy
// are drafts, so only the home page is listed until those are final.
const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'evident-app-ruby.vercel.app';
const site = `https://${host.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
const pages = ['/'];
fs.writeFileSync(path.join(__dirname, 'public', 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
fs.writeFileSync(path.join(__dirname, 'public', 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${site}${p}</loc></url>\n`).join('')}</urlset>\n`);
console.log('Wrote robots.txt and sitemap.xml for', site);
