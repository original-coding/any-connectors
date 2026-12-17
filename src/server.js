import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
if (config.host !== "127.0.0.1" && config.host !== "::1") throw new Error("Refusing to bind outside loopback.");
const app = createApp(config);
await app.start();

const server = createServer(async (req, res) => {
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > config.maxBodyBytes) {
        res.writeHead(413, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "payload_too_large", message: "Request body too large." } }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) for (const item of value) headers.append(name, item);
      else headers.set(name, value);
    }
    const url = `${config.publicOrigin}${req.url || "/"}`;
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
    const request = new Request(url, { method: req.method, headers, body });
    const response = await app.fetch(request);
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    if (req.method === "HEAD" || response.status === 204 || response.status === 304) {
      res.end();
      return;
    }
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    app.logger.error("server_request_error", { message: error.message });
    if (!res.headersSent) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: "internal_error", message: "本地服务处理请求失败。" } }));
    } else {
      res.end();
    }
  }
});
server.keepAliveTimeout = 5_000;
server.requestTimeout = 120_000;
server.listen(config.port, config.host, () => {
  app.logger.info("server_listening", { host: config.host, port: config.port });
  console.log(`Any Connectors listening on ${config.publicOrigin}`);
  console.log(`Data directory: ${config.dataDir}`);
  console.log("Run `npm run token` to display the local runtime token.");
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await new Promise((resolve) => server.close(resolve));
  await app.close();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
