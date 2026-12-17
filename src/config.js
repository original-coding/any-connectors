import { resolve } from "node:path";

export function loadConfig(env = process.env) {
  const port = Number(env.ANY_CONNECTORS_PORT ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("ANY_CONNECTORS_PORT must be a valid TCP port.");
  const host = env.ANY_CONNECTORS_HOST ?? "127.0.0.1";
  if (!["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("Any Connectors only listens on a loopback address.");
  }
  const dataDir = resolve(env.ANY_CONNECTORS_DATA_DIR ?? "data/default");
  const publicOrigin = env.ANY_CONNECTORS_PUBLIC_ORIGIN ?? `http://${host === "::1" ? "[::1]" : host}:${port}`;
  return {
    port,
    host,
    dataDir,
    publicOrigin,
    runtimeToken: env.ANY_CONNECTORS_TOKEN,
    version: "0.1.0",
    openConnectorVersion: "1.12.1",
    maxBodyBytes: 64 * 1024 * 1024,
  };
}
