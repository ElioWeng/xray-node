# xray-node

NodeJS wrapper that runs [Xray-core](https://github.com/XTLS/Xray-core) (VLESS + WebSocket) as a plain NodeJS app, so it can be deployed on platforms that only accept NodeJS source (e.g. Crane Cloud MIRA, Render) without building a Docker image.

- `server.js` reassembles the xray binary from the `xray.b64.*` chunks (gzip + base64), writes the config from the `UUID` environment variable, and spawns xray listening on `127.0.0.1:8080`.
- It also listens on `$PORT` (or 8080): plain HTTP requests get `200 ok` (platform health checks), and WebSocket upgrades on `/tk-rail` are proxied byte-for-byte to xray, which performs the WS handshake itself.
- No secrets are stored in this repo: the client UUID must be passed as the `UUID` env var at deploy time.
- xray version 26.11.9, licensed under MPL-2.0 (see LICENSE).
