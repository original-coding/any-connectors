import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const packageVersion = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

function parseOpenConnectorFlag(value) {
  if (value === undefined) return false;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

function parseTrustedHosts(value) {
  return String(value ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
}

function parseNonNegativeInteger(value, name, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${name} must be a non-negative integer.`);
  return parsed;
}

export function loadConfig(env = process.env) {
  const port = Number(env.ANY_CONNECTORS_PORT ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("ANY_CONNECTORS_PORT must be a valid TCP port.");
  const host = env.ANY_CONNECTORS_HOST ?? "127.0.0.1";
  if (!["127.0.0.1", "::1"].includes(host)) {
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
    // This project defaults to allowing self-hosted/internal Provider targets.
    // When the OpenConnector variable is set, use its normal truthy semantics to override it.
    allowPrivateNetwork: env.OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK === undefined
      ? true
      : parseOpenConnectorFlag(env.OOMOL_CONNECT_ALLOW_PRIVATE_NETWORK),
    trustedHosts: parseTrustedHosts(env.OOMOL_CONNECT_EGRESS_TRUSTED_HOSTS),
    healthCheckIntervalMs: parseNonNegativeInteger(
      env.ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS ?? env.ANY_CONNECTORS_MCP_CHECK_INTERVAL_MS,
      "ANY_CONNECTORS_HEALTH_CHECK_INTERVAL_MS",
      60_000,
    ),
    version: packageVersion,
    openConnectorVersion: "1.12.1",
    maxBodyBytes: 64 * 1024 * 1024,
  };
}
