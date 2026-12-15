const http = require('http');
const https = require('https');

// WebDAV reverse proxy: Render (443, onrender.com) -> Pi WebDAV via
// Tailscale Funnel :8443. Exists because some networks block the
// ts.net host / port 8443, which makes iOS Files say the socket is
// not connected. Auth (Basic) is passed through untouched; the Pi
// still checks it. Upstream connection errors are retried for
// idempotent methods (Funnel cold start can drop the first try).
const TARGET_HOST = process.env.TARGET_HOST || 'suica-1.tailce8348.ts.net';
const TARGET_PORT = Number(process.env.TARGET_PORT || 8443);
const PORT = process.env.PORT || 10000;
const IDEMPOTENT = new Set(['GET', 'HEAD', 'OPTIONS', 'PROPFIND', 'PROPPATCH']);

function attempt(req, res, body, triesLeft) {
  const headers = { ...req.headers, host: TARGET_HOST + ':' + TARGET_PORT };
  delete headers['accept-encoding'];
  if (body) headers['content-length'] = body.length;
  const upstream = https.request(
    { host: TARGET_HOST, port: TARGET_PORT, method: req.method, path: req.url, headers, timeout: 30000 },
    (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', (err) => {
    if (triesLeft > 0 && !res.headersSent) {
      setTimeout(() => attempt(req, res, body, triesLeft - 1), 800);
      return;
    }
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('upstream error: ' + err.message);
  });
  if (body) upstream.end(body);
  else req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const len = Number(req.headers['content-length'] || 0);
  if (IDEMPOTENT.has(req.method) || len <= 10 * 1024 * 1024) {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => attempt(req, res, Buffer.concat(chunks), IDEMPOTENT.has(req.method) ? 3 : 1));
  } else {
    attempt(req, res, null, 0);
  }
});
server.listen(PORT, () => console.log(`files proxy listening ${PORT} -> ${TARGET_HOST}:${TARGET_PORT}`));
