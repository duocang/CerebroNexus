// A reverse proxy under a path prefix, the way Shiny Server (`/app/`), Posit
// Connect (`/content/<id>/`) and a company's own nginx put an app: the prefix is
// removed before the request reaches the app, and the app does not know it.
// A request without the trailing slash is sent to the one with it. WebSocket
// upgrades are passed on byte for byte.
import http from "node:http";
import net from "node:net";

/** Starts the proxy; resolves to `{ port, requests, stop }`. */
export function startProxy({ prefix, target }) {
  const requests = [];
  const strip = (url) => (url.startsWith(prefix) ? url.slice(prefix.length - 1) : null);
  const server = http.createServer((req, res) => {
    const bare = prefix.slice(0, -1);
    if (req.url === bare || req.url.startsWith(`${bare}?`)) {
      res.writeHead(301, { location: `${prefix}${req.url.slice(bare.length)}` }).end();
      return;
    }
    const inner = strip(req.url);
    requests.push({ method: req.method, url: req.url, inner });
    if (inner === null) {
      res.writeHead(404).end("outside the prefix");
      return;
    }
    const up = http.request({ host: "127.0.0.1", port: target, method: req.method, path: inner, headers: { ...req.headers, host: `127.0.0.1:${target}` } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on("error", () => res.writeHead(502).end());
    req.pipe(up);
  });
  server.on("upgrade", (req, socket, head) => {
    const inner = strip(req.url);
    requests.push({ method: "UPGRADE", url: req.url, inner });
    if (inner === null) {
      socket.destroy();
      return;
    }
    const up = net.connect(target, "127.0.0.1", () => {
      const headers = Object.entries({ ...req.headers, host: `127.0.0.1:${target}` })
        .map(([k, v]) => `${k}: ${v}`)
        .join("\r\n");
      up.write(`${req.method} ${inner} HTTP/1.1\r\n${headers}\r\n\r\n`);
      if (head.length) up.write(head);
      socket.pipe(up).pipe(socket);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        requests,
        stop: () => new Promise((r) => (server.closeAllConnections(), server.close(() => r()))),
      });
    });
  });
}
