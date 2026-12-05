'use strict';
// Render-friendly wrapper: the platform assigns $PORT and health-checks GET /.
// This process listens on $PORT: plain HTTP requests get 200 (health check),
// and WebSocket upgrades on /tk-rail are proxied byte-for-byte to the xray
// binary (listening on 127.0.0.1:8080), which performs the WS handshake itself.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const zlib = require('node:zlib');

const XRAY_PATH = path.join(__dirname, 'xray');
const XRAY_PORT = 8080;
const PUBLIC_PORT = Number(process.env.PORT || 8080);

function ensureXray() {
  if (fs.existsSync(XRAY_PATH)) return;
  const parts = [];
  for (let i = 0; ; i++) {
    const chunk = path.join(__dirname, `xray.b64.${String(i).padStart(2, '0')}`);
    if (!fs.existsSync(chunk)) break;
    parts.push(fs.readFileSync(chunk, 'utf8'));
  }
  if (parts.length === 0) throw new Error('xray binary missing and no xray.b64.* chunks found');
  const gz = Buffer.from(parts.join('').replace(/\s/g, ''), 'base64');
  const bin = zlib.gunzipSync(gz);
  fs.writeFileSync(XRAY_PATH, bin);
  fs.chmodSync(XRAY_PATH, 0o755);
  console.log(`Reassembled xray binary (${bin.length} bytes) from ${parts.length} chunks`);
}

ensureXray();

const uuid = process.env.UUID;
if (!uuid) {
  console.error('FATAL: UUID env var is not set');
  process.exit(1);
}

const config = {
  log: { loglevel: 'warning' },
  inbounds: [
    {
      listen: '127.0.0.1',
      port: XRAY_PORT,
      protocol: 'vless',
      settings: { clients: [{ id: uuid }], decryption: 'none' },
      streamSettings: { network: 'ws', wsSettings: { path: '/tk-rail' } }
    }
  ],
  outbounds: [{ tag: 'freedom', protocol: 'freedom' }],
  routing: {
    domainStrategy: 'AsIs',
    rules: [{ type: 'field', port: '0-65535', outboundTag: 'freedom' }]
  }
};

const configPath = path.join(__dirname, 'config.json');
fs.writeFileSync(configPath, JSON.stringify(config));

console.log(`Starting xray on 127.0.0.1:${XRAY_PORT} (vless+ws /tk-rail)`);
const child = spawn('./xray', ['run', '-c', configPath], { stdio: 'inherit' });
child.on('exit', (code, signal) => {
  console.error(`xray exited code=${code} signal=${signal}`);
  process.exit(code === null ? 1 : code);
});
process.on('SIGTERM', () => child.kill('SIGTERM'));

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ok\n');
});

server.on('upgrade', (req, socket, head) => {
  let pathname = '';
  try {
    pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  } catch (e) { /* fall through */ }
  if (pathname !== '/tk-rail') {
    socket.destroy();
    return;
  }
  const upstream = net.connect(XRAY_PORT, '127.0.0.1', () => {
    const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(lines.join('\r\n') + '\r\n\r\n');
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  const onErr = () => {
    try { socket.destroy(); } catch (e) {}
    try { upstream.destroy(); } catch (e) {}
  };
  socket.on('error', onErr);
  upstream.on('error', onErr);
});

server.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(`Listening on :${PUBLIC_PORT} (health: GET / -> 200, WS /tk-rail -> xray)`);
});
