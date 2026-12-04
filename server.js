'use strict';
// NodeJS wrapper: MIRA builds this as a NodeJS app and runs `npm start`.
// It reassembles the xray binary from base64 chunks (xray.b64.* hold a
// gzip-compressed xray binary), writes the xray config from the UUID env
// var, and spawns xray (VLESS + WebSocket on :8080, path /tk-rail).
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const XRAY_PATH = path.join(__dirname, 'xray');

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
      port: 8080,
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

console.log('Starting xray on :8080 (vless+ws /tk-rail)');
const child = spawn('./xray', ['run', '-c', configPath], { stdio: 'inherit' });
child.on('exit', (code, signal) => {
  console.error(`xray exited code=${code} signal=${signal}`);
  process.exit(code === null ? 1 : code);
});
process.on('SIGTERM', () => child.kill('SIGTERM'));
