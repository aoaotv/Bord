const http = require('http');
const https = require('https');
const tls = require('tls');
const crypto = require('crypto');

const TARGET_HOST = process.env.TARGET_HOST || 'suica-1.tailce8348.ts.net';
const TARGET_PREFIX = process.env.TARGET_PREFIX || '/novnc';
const PORT = process.env.PORT || 10000;
// Optional second gate in front of the VNC password. Set both on Render
// (Environment) to enable; when unset, behaviour is unchanged.
const PROXY_USER = process.env.PROXY_USER || '';
const PROXY_PASS = process.env.PROXY_PASS || '';

// Only the noVNC client itself may pass. Anything else (including ../
// tricks that could reach other paths on the Pi) is refused here,
// before it ever leaves this proxy.
const ALLOWED = [
  /^\/vnc\.html$/,
  /^\/app\/[\w.\/-]+$/,
  /^\/core\/[\w.\/-]+$/,
  /^\/vendor\/[\w.\/-]+$/,
  /^\/websockify$/,
];

function mapPath(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl, 'http://proxy.local');
  } catch {
    return null;
  }
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (path.includes('\\') || path.includes('\0')) return null;
  if (path === '/' || path === '') path = '/vnc.html';
  if (path === TARGET_PREFIX || path === TARGET_PREFIX + '/') path = '/vnc.html';
  else if (path.startsWith(TARGET_PREFIX + '/')) path = path.slice(TARGET_PREFIX.length);
  // Reject dot segments outright instead of normalising them away.
  if (path.split('/').some((seg) => seg === '..' || seg === '.')) return null;
  if (!ALLOWED.some((re) => re.test(path))) return null;
  return TARGET_PREFIX + path + url.search;
}

function safeEqual(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function authorized(req) {
  if (!PROXY_USER || !PROXY_PASS) return true;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;
  let decoded = '';
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const idx = decoded.indexOf(':');
  if (idx < 0) return false;
  return safeEqual(decoded.slice(0, idx), PROXY_USER) && safeEqual(decoded.slice(idx + 1), PROXY_PASS);
}

const server = http.createServer((req, res) => {
  // Root / bare vnc.html: send the client in with auto-connect and
  // auto-reconnect, so a sleeping free instance waking up (or a dropped
  // socket) retries by itself instead of showing "socket not connected".
  try {
    const u = new URL(req.url, 'http://proxy.local');
    if ((u.pathname === '/' || u.pathname === '/vnc.html') && !u.searchParams.has('autoconnect')) {
      res.writeHead(302, { location: '/vnc.html?autoconnect=true&resize=scale&reconnect=true&reconnect_delay=2000' });
      res.end();
      return;
    }
  } catch {}
  if (!authorized(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="suica-novnc"', 'content-type': 'text/plain' });
    res.end('authentication required');
    return;
  }
  const path = mapPath(req.url);
  if (!path) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    res.end('forbidden');
    return;
  }
  const headers = { ...req.headers, host: TARGET_HOST };
  delete headers['accept-encoding'];
  delete headers.authorization;
  const up = https.request({ host: TARGET_HOST, port: 443, path, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('proxy error: ' + e.message);
  });
  req.pipe(up);
});

server.on('upgrade', (req, socket, head) => {
  if (!authorized(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm="suica-novnc"\r\n\r\n');
    socket.destroy();
    return;
  }
  const path = mapPath(req.url);
  if (!path || !path.startsWith(TARGET_PREFIX + '/websockify')) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  const up = tls.connect(443, TARGET_HOST, { servername: TARGET_HOST }, () => {
    const lines = [req.method + ' ' + path + ' HTTP/1.1'];
    for (const [k, v] of Object.entries(req.headers)) {
      if (k.toLowerCase() === 'authorization') continue;
      lines.push(k + ': ' + (k.toLowerCase() === 'host' ? TARGET_HOST : v));
    }
    up.write(lines.join('\r\n') + '\r\n\r\n');
    if (head && head.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
});

server.listen(PORT, () => console.log('listening', PORT, '->', TARGET_HOST + TARGET_PREFIX, PROXY_USER ? '(basic auth on)' : '(basic auth off)'));
