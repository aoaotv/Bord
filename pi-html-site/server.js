// Suica Pi HTML site: static pages + server-side Pi API proxy.
// The Pi API token lives ONLY in the LCD_TOKEN environment variable
// (set on Render). It is never sent to the browser.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 10000;
const TARGET_HOST = process.env.TARGET_HOST || 'suica-1.tailce8348.ts.net';
const LCD_TOKEN = process.env.LCD_TOKEN || '';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

function proxy(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const targetPath = url.pathname.replace(/^\/api/, '') || '/';
  url.searchParams.delete('token');
  const qs = url.searchParams.toString();
  const headers = { ...req.headers, host: TARGET_HOST, 'x-lcd-token': LCD_TOKEN };
  delete headers['accept-encoding'];
  const upstream = https.request(
    { host: TARGET_HOST, path: targetPath + (qs ? '?' + qs : ''), method: req.method, headers },
    (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('proxy error'); });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return proxy(req, res);
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('not found');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => console.log(`listening ${PORT} -> ${TARGET_HOST} (token ${LCD_TOKEN ? 'set' : 'MISSING'})`));
