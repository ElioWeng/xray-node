# xray-node

NodeJS wrapper that runs [Xray-core](https://github.com/XTLS/Xray-core) (VLESS + WebSocket) as a plain NodeJS app, so it can be deployed on platforms that only accept NodeJS source (e.g. Crane Cloud MIRA) without building a Docker image.

- `server.js` reassembles the xray binary from the `xray.b64.*` chunks (gzip + base64), writes the config from the `UUID` environment variable, and spawns xray listening on `:8080`, path `/tk-rail`.
- No secrets are stored in this repo: the client UUID must be passed as the `UUID` env var at deploy time.
- xray version 26.11.9, licensed under MPL-2.0 (see LICENSE).
