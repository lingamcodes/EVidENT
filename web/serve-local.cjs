// Serves the website on this computer, with the same short addresses as Vercel
// (/web, /staff, /invite/<code>, …) read from vercel.json. Run: npm run web:local
// Needs web/public/config.js (not in git): copy the dev URL and publishable key into it,
//   window.EVIDENT_CONFIG = { supabaseUrl: 'https://<dev-ref>.supabase.co', supabaseKey: 'sb_publishable_…' };
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'public');
const { rewrites } = JSON.parse(fs.readFileSync(path.join(__dirname, 'vercel.json'), 'utf8'));
const port = Number(process.env.PORT) || 3000;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml' };

function resolve(urlPath) {
  for (const r of rewrites) {
    const re = new RegExp('^' + r.source.replace(/:[a-z]+/gi, '[^/]+') + '$');
    if (re.test(urlPath)) return r.destination;
  }
  return urlPath === '/' ? '/index.html' : urlPath;
}

http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.normalize(path.join(root, resolve(urlPath)));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
}).listen(port, '127.0.0.1', () => console.log(`Website on http://localhost:${port}  (staff page: http://localhost:${port}/staff)`));
