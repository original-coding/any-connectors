import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BackupService } from "./backup-service.js";
import { ConnectorService } from "./connector-service.js";
import { RunLogger } from "./logger.js";
import { PackageManager } from "./package-manager.js";
import { RuntimeManager } from "./runtime-manager.js";
import { SettingsStore } from "./settings.js";
import { WecomScanService } from "./wecom-scan-service.js";
import { isActionId, isServiceId } from "./identifiers.js";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "..", "public");
const bundledPackagesDir = join(here, "..", "packages");

const UNAUTHORIZED_MESSAGE = "A valid local bearer token is required.";
const EDGE_SECURITY_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function adminError(status, code, message, headers = {}) {
  return json({ error: { code, message } }, status, headers);
}

function envelopeError(code, message, status = 400, data = null, headers = {}) {
  return json({ success: false, message, data, errorCode: code, meta: {} }, status, headers);
}

function notFound() {
  return adminError(404, "not_found", "Not found.");
}

/** Binary zip attachment for Provider package exports (edge-local, never forwarded). */
function packageExportResponse({ buffer, filename, sha256 }) {
  return new Response(buffer, {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${filename}"`,
      "content-length": String(buffer.length),
      "x-package-sha256": sha256,
      "cache-control": "no-store",
    },
  });
}

function unauthorized(pathname) {
  const headers = { "www-authenticate": "Bearer" };
  if (pathname.startsWith("/v1/")) return envelopeError("unauthorized", UNAUTHORIZED_MESSAGE, 401, null, headers);
  return adminError(401, "unauthorized", UNAUTHORIZED_MESSAGE, headers);
}

function safeError(error) {
  return {
    status: error.status && Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500,
    code: error.code && typeof error.code === "string" ? error.code : "internal_error",
    message: error.status ? error.message : "本地服务处理请求失败。",
  };
}

function constantTimeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Match the runtime's Bearer parsing exactly: one space, case-insensitive scheme, verbatim credential. */
function readBearerCredential(request) {
  const authorization = request.headers.get("authorization") || "";
  const separator = authorization.indexOf(" ");
  if (separator < 0 || authorization.slice(0, separator).toLowerCase() !== "bearer") return "";
  return authorization.slice(separator + 1);
}

function decodePathSegment(value) {
  try { return decodeURIComponent(value); } catch { return undefined; }
}

/** Decode the captured path segment and accept it only when it is a valid runtime service id. */
function isServicePath(pathname, pattern) {
  const match = pattern.exec(pathname);
  return match !== null && isServiceId(decodePathSegment(match[1]));
}

function isAllowedV1Path(pathname) {
  if (pathname === "/v1/health" || pathname === "/v1/providers" || pathname === "/v1/actions") return true;
  if (pathname === "/v1/actions/search") return true;
  if (isServicePath(pathname, /^\/v1\/providers\/([^/]+)\/setup$/)) return true;
  const action = /^\/v1\/actions\/([^/]+)$/.exec(pathname);
  if (action) return isActionId(decodePathSegment(action[1]) ?? "");
  return false;
}

/**
 * Target runtime control-plane routes listed by the trimmed OpenAPI document.
 * They are forwarded after edge authentication so `/openapi.json` matches what
 * the edge actually exposes; every other `/api/*` route stays 404.
 */
function isForwardableControlPlanePath(method, pathname) {
  if (pathname === "/api/actions" || pathname === "/api/actions/search") return method === "GET";
  if (pathname === "/api/providers") return method === "GET";
  if (isServicePath(pathname, /^\/api\/providers\/([^/]+)$/)) return method === "GET";
  if (pathname === "/api/connections") return method === "GET";
  if (isServicePath(pathname, /^\/api\/connections\/([^/]+)$/)) return method === "PUT" || method === "PATCH" || method === "DELETE";
  // Runtime/OpenAPI accept only GET on the collection and PUT/PATCH/DELETE on an item.
  if (pathname === "/api/oauth/configs") return method === "GET";
  if (isServicePath(pathname, /^\/api\/oauth\/configs\/([^/]+)$/)) return method === "PUT" || method === "DELETE";
  if (pathname === "/api/oauth/authorizations") return method === "POST";
  if (pathname === "/api/custom-mcp") return method === "GET" || method === "POST";
  if (isServicePath(pathname, /^\/api\/custom-mcp\/([^/]+)\/sync$/)) return method === "POST";
  if (isServicePath(pathname, /^\/api\/custom-mcp\/([^/]+)$/)) return method === "GET" || method === "PATCH" || method === "DELETE";
  return false;
}

export class App {
  constructor(config, { logger } = {}) {
    this.config = config;
    this.logger = logger ?? new RunLogger(join(config.dataDir, "logs"));
    this.settings = new SettingsStore(config.dataDir, config.runtimeToken);
    this.logger.addSecret(this.settings.token());
    this.packages = new PackageManager({ dataDir: config.dataDir, logger: this.logger, bundledDir: bundledPackagesDir });
    this.runtime = new RuntimeManager({ settings: this.settings, packages: this.packages, logger: this.logger, config });
    this.connectors = new ConnectorService({ runtime: this.runtime, packages: this.packages, logger: this.logger });
    this.backups = new BackupService({
      config, settings: this.settings, runtime: this.runtime, logger: this.logger, packages: this.packages,
    });
    this.wecomScan = new WecomScanService({ connectors: this.connectors, logger: this.logger });
  }

  async start() {
    await this.runtime.start();
    this.startHealthMonitor();
    this.logger.info("server_ready", { version: this.config.version, openConnectorVersion: this.config.openConnectorVersion });
  }

  startHealthMonitor() {
    const interval = this.config.healthCheckIntervalMs;
    if (!Number.isFinite(interval) || interval <= 0) return;
    this.healthTimer = setInterval(() => this.runHealthCheck("periodic"), interval);
    this.healthTimer.unref?.();
    this.runHealthCheck("startup");
  }

  runHealthCheck(reason) {
    if (this.healthCheckPromise) return;
    this.healthCheckPromise = this.connectors.refreshConnectorHealth({ reason })
      .catch((error) => this.logger.warn("connector_health_check_failed", { reason, errorCode: error?.code }))
      .finally(() => { this.healthCheckPromise = undefined; });
  }

  async close() {
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = undefined;
    }
    if (this.healthCheckPromise) await this.healthCheckPromise.catch(() => {});
    await this.runtime.stop();
  }

  authorized(request) {
    const credential = readBearerCredential(request);
    return Boolean(credential && constantTimeEqual(credential, this.settings.token()));
  }

  /**
   * Forward to the runtime unchanged apart from the two edge safety headers that
   * every response carries (see `fetch`); runtime status, body and its own
   * headers are preserved.
   */
  async forward(request, options) {
    return this.runtime.forward(request, options);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    let response;
    try {
      response = await this.route(request, url);
    } catch (error) {
      this.logger.error("request_failed", { path, code: error.code, status: error.status });
      const safe = safeError(error);
      if (path.startsWith("/v1/")) {
        response = envelopeError(safe.code, safe.message, safe.status);
      } else if (path === "/mcp") {
        response = json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } }, safe.status);
      } else if (path.startsWith("/api/")) {
        response = adminError(safe.status, safe.code, safe.message);
      } else {
        response = new Response("Internal Server Error", { status: 500 });
      }
    }
    if (response) {
      // Applied uniformly, forwarded runtime responses included; only these two
      // edge headers are added so runtime headers stay otherwise intact.
      for (const [name, value] of Object.entries(EDGE_SECURITY_HEADERS)) response.headers.set(name, value);
    }
    return response;
  }

  async route(request, url) {
    const { pathname } = url;
    const { method } = request;

    // Public: edge health check.
    if (pathname === "/health") {
      if (method === "GET") return json({ ok: true, version: this.config.version });
      if (method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
        });
      }
      return notFound();
    }

    // Public: static console assets.
    if ((method === "GET" || method === "HEAD") && isStaticPath(pathname)) {
      return this.staticResponse(pathname, method === "HEAD");
    }

    // Public: provider OAuth callback (handler enforces state/code).
    if ((method === "GET" || method === "HEAD") && (pathname === "/oauth/callback" || pathname.startsWith("/oauth/callback/"))) {
      return this.forward(request);
    }

    // Public discovery document: the edge injects the local token so browsers can open it directly.
    if (pathname === "/openapi.json") return this.forward(request, { token: this.settings.token() });

    // Everything below requires the single local bearer token, including /mcp*, /v1/*, /api/* and unknown paths.
    if (!this.authorized(request)) return unauthorized(pathname);

    if (pathname === "/mcp" || pathname === "/mcp/tools") return this.forward(request);
    if (pathname.startsWith("/mcp/")) return notFound();

    if (pathname.startsWith("/v1/")) {
      if (isAllowedV1Path(pathname)) return this.forward(request);
      return notFound();
    }

    if (pathname.startsWith("/api/")) return this.routeAdmin(request, url);

    return notFound();
  }

  async routeAdmin(request, url) {
    const { pathname } = url;
    const { method } = request;

    if (method === "GET" && pathname === "/api/status") return json(await this.status());
    if (method === "GET" && pathname === "/api/connectors") {
      const query = (url.searchParams.get("q") || "").trim().toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const connectors = await this.connectors.listConnectors();
      const filtered = connectors.filter((connector) => {
        if (status !== "all" && connector.status !== status) return false;
        if (!query) return true;
        return connector.service.includes(query) || connector.displayName.toLowerCase().includes(query);
      });
      return json({ connectors: filtered, total: connectors.length, matched: filtered.length });
    }
    const connector = /^\/api\/connectors\/([^/]+)(?:\/(.+))?$/.exec(pathname);
    if (connector) {
      const service = decodePathSegment(connector[1]);
      if (!isServiceId(service)) return notFound();
      const rest = connector[2] || "";
      if (method === "GET" && rest === "") return json(await this.connectors.detail(service));
      if (method === "PUT" && rest === "connection") return json(await this.connectors.saveConnection(service, await this.readJson(request)));
      if (method === "POST" && rest === "connection/check") {
        const body = await this.readJson(request, true);
        const connectionName = typeof body.connectionName === "string" && body.connectionName.trim()
          ? body.connectionName.trim()
          : (url.searchParams.get("connectionName") || undefined);
        return json(await this.connectors.checkConnection(service, connectionName));
      }
      if (method === "PATCH" && rest === "connection") {
        const body = await this.readJson(request, true);
        if (typeof body.enabled !== "boolean") return adminError(400, "invalid_input", "enabled 必须是布尔值。");
        return json(await this.connectors.setConnectionEnabled(service, body.connectionName, body.enabled));
      }
      if (method === "DELETE" && rest === "connection") {
        const contentType = request.headers.get("content-type") || "";
        const body = contentType.includes("application/json") ? await this.readJson(request, true) : {};
        const connectionName = typeof body.connectionName === "string" && body.connectionName.trim()
          ? body.connectionName.trim()
          : (url.searchParams.get("connectionName") || undefined);
        return json(await this.connectors.deleteConnection(service, connectionName));
      }
      if (method === "PUT" && rest === "oauth/config") return json(await this.connectors.saveOAuthConfig(service, await this.readJson(request)));
      if (method === "POST" && rest === "oauth/start") return json(await this.connectors.startOAuth(service, await this.readJson(request, true)));
      if (method === "POST" && rest === "enable") return json(await this.connectors.enableConnector(service));
      if (method === "POST" && rest === "disable") return json(await this.connectors.disableConnector(service));
      if (method === "POST" && rest === "sync") return json(await this.connectors.syncMcpService(service));
      if (method === "POST" && rest === "test") return json(await this.connectors.syncMcpService(service, { test: true }));
      if (method === "POST" && rest === "scan" && service === "wecom_bot") return json(await this.wecomScan.startScan(await this.readJson(request, true)));
      const scan = /^scan\/([^/]+)$/.exec(rest);
      if (method === "GET" && scan && service === "wecom_bot") return json(await this.wecomScan.poll(decodePathSegment(scan[1]) ?? ""));
    }

    // Runtime control-plane routes listed by the trimmed OpenAPI document (providers,
    // actions collection/search, connections, OAuth configs/authorizations, custom MCP).
    if (isForwardableControlPlanePath(method, pathname)) return this.forward(request);

    // Action detail and guide: forwarded to the runtime (guide markdown is shared with MCP get_action_guide).
    const actionGuide = /^\/api\/actions\/([^/]+)\/agent\.md$/.exec(pathname);
    if (method === "GET" && actionGuide) {
      if (!isActionId(decodePathSegment(actionGuide[1]) ?? "")) return notFound();
      return this.forward(request);
    }
    const action = /^\/api\/actions\/([^/]+)$/.exec(pathname);
    if (method === "GET" && action) {
      if (!isActionId(decodePathSegment(action[1]) ?? "")) return notFound();
      return this.forward(request);
    }

    if (method === "GET" && pathname === "/api/packages") return json(await this.connectors.packageList());
    if (method === "POST" && pathname === "/api/packages/install") {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("multipart/form-data")) {
        const form = await request.formData();
        const file = form.get("file");
        if (!file || typeof file === "string") return adminError(400, "invalid_input", "请选择 Provider 包 zip 文件。");
        return json(await this.connectors.installPackageFromZip(Buffer.from(await file.arrayBuffer())));
      }
      const body = await this.readJson(request);
      if (body.path) return json(await this.connectors.installPackageFromPath(body.path));
      if (body.service) {
        const packages = await this.packages.listBundled();
        const entry = packages.find((item) => item.service === body.service);
        if (!entry) return adminError(404, "package_not_found", "内置 Provider 包不存在。");
        return json(await this.connectors.installPackageFromPath(join(bundledPackagesDir, entry.service)));
      }
      return adminError(400, "invalid_input", "请提供本地包路径或上传 zip。");
    }
    // Provider package export: edge-local binary zip, independent of runtime load state.
    // The bundled route is matched first so /api/packages/bundled/:service/export always
    // targets the bundled source; /api/packages/bundled/export still exports the installed
    // package whose service id happens to be "bundled".
    const bundledExport = /^\/api\/packages\/bundled\/([^/]+)\/export$/.exec(pathname);
    if (method === "GET" && bundledExport) {
      const service = decodePathSegment(bundledExport[1]);
      if (!isServiceId(service)) return notFound();
      return packageExportResponse(await this.connectors.exportPackage(service, "bundled"));
    }
    const installedExport = /^\/api\/packages\/([^/]+)\/export$/.exec(pathname);
    if (method === "GET" && installedExport) {
      const service = decodePathSegment(installedExport[1]);
      if (!isServiceId(service)) return notFound();
      return packageExportResponse(await this.connectors.exportPackage(service, "installed"));
    }
    const pkg = /^\/api\/packages\/([^/]+)(?:\/(enable|disable))?$/.exec(pathname);
    if (pkg) {
      const service = decodePathSegment(pkg[1]);
      if (!isServiceId(service)) return notFound();
      if (method === "POST" && pkg[2] === "enable") return json(await this.connectors.enableConnector(service));
      if (method === "POST" && pkg[2] === "disable") return json(await this.connectors.disableConnector(service));
      if (method === "DELETE" && !pkg[2]) return json(await this.connectors.uninstallPackage(service));
    }
    if (method === "POST" && pathname === "/api/mcp-services") return json(await this.connectors.addMcpService(await this.readJson(request)));
    const mcp = /^\/api\/mcp-services\/([^/]+)$/.exec(pathname);
    if (mcp && method === "DELETE") {
      const service = decodePathSegment(mcp[1]);
      if (!isServiceId(service)) return notFound();
      return json(await this.connectors.deleteMcpService(service));
    }
    if (method === "GET" && pathname === "/api/agent/token") return json({ token: this.settings.token() });
    if (method === "POST" && pathname === "/api/agent/token/rotate") {
      const token = await this.backups.rotateToken();
      return json({ token });
    }
    if (method === "GET" && pathname === "/api/settings") return json({ dataDir: this.config.dataDir, version: this.config.version, openConnectorVersion: this.config.openConnectorVersion, publicOrigin: this.config.publicOrigin });
    if (method === "POST" && pathname === "/api/backup") {
      const { buffer, manifest } = await this.backups.backup();
      const name = `any-connectors-backup-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}.zip`;
      return new Response(buffer, {
        status: 200,
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${name}"`,
          "content-length": String(buffer.length),
          "x-backup-files": String(manifest.files.length),
        },
      });
    }
    if (method === "POST" && pathname === "/api/restore") {
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.includes("multipart/form-data")) return adminError(400, "invalid_input", "请上传备份 zip 文件。");
      const form = await request.formData();
      const file = form.get("file");
      if (!file || typeof file === "string") return adminError(400, "invalid_input", "请选择备份文件。");
      return json(await this.backups.restore(Buffer.from(await file.arrayBuffer())));
    }
    if (method === "POST" && pathname === "/api/reset") {
      const body = await this.readJson(request);
      if (body?.confirm !== "RESET") return adminError(400, "confirmation_required", "重置需要明确确认。");
      const token = await this.backups.reset();
      return json({ reset: true, token });
    }
    if (method === "GET" && pathname === "/api/logs") return json({ entries: this.logger.list(url.searchParams.get("limit")) });
    if (method === "DELETE" && pathname === "/api/logs") { this.logger.clear(); return json({ cleared: true }); }
    return notFound();
  }

  async status() {
    const connectors = await this.connectors.listConnectors();
    return {
      version: this.config.version,
      openConnectorVersion: this.config.openConnectorVersion,
      dataDir: this.config.dataDir,
      publicOrigin: this.config.publicOrigin,
      connectors: {
        total: connectors.length,
        connected: connectors.filter((item) => item.status === "connected").length,
        notConfigured: connectors.filter((item) => item.status === "not_configured").length,
        disabled: connectors.filter((item) => item.status === "disabled").length,
      },
      runtimeRef: "OpenConnector 1.12.1",
    };
  }

  async readJson(request, optional = false) {
    const text = await request.text();
    if (!text.trim()) {
      if (optional) return {};
      const error = new Error("请求体不能为空。");
      error.status = 400;
      error.code = "invalid_input";
      throw error;
    }
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not object");
      return parsed;
    } catch {
      const error = new Error("请求体必须是 JSON 对象。");
      error.status = 400;
      error.code = "invalid_input";
      throw error;
    }
  }

  async staticResponse(pathname, head) {
    if (pathname === "/" || pathname === "/index.html") {
      const html = await readFile(join(publicDir, "index.html"), "utf8");
      return new Response(head ? null : html, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-cache",
          "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        },
      });
    }
    if (pathname === "/favicon.svg") {
      return new Response(head ? null : await readFile(join(publicDir, "favicon.svg")), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=3600" } });
    }
    if (pathname.startsWith("/assets/")) {
      const name = pathname.slice("/assets/".length);
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) || name.includes("..")) return new Response("Not Found", { status: 404 });
      try {
        const content = await readFile(join(publicDir, name));
        const type = name.endsWith(".css") ? "text/css; charset=utf-8" : name.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/octet-stream";
        return new Response(head ? null : content, { headers: { "content-type": type, "cache-control": "no-cache" } });
      } catch {
        return new Response("Not Found", { status: 404 });
      }
    }
    return new Response("Not Found", { status: 404 });
  }
}

function isStaticPath(pathname) {
  return pathname === "/" || pathname === "/index.html" || pathname === "/favicon.svg" || pathname.startsWith("/assets/");
}

export function createApp(config, options = {}) {
  return new App(config, options);
}
