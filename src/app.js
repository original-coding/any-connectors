import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AgentService, openApiDocument } from "./agent-service.js";
import { BackupService } from "./backup-service.js";
import { ConnectorService } from "./connector-service.js";
import { RunLogger } from "./logger.js";
import { McpHandler } from "./mcp.js";
import { PackageManager } from "./package-manager.js";
import { RuntimeManager } from "./runtime-manager.js";
import { SettingsStore } from "./settings.js";
import { WecomScanService } from "./wecom-scan-service.js";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "..", "public");
const bundledPackagesDir = join(here, "..", "packages");

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function adminError(status, code, message, headers = {}) {
  return json({ error: { code, message } }, status, headers);
}

function envelope(data, meta = {}) {
  return { success: true, message: "OK", data, meta };
}

function envelopeError(code, message, status = 400, data = null) {
  return json({ success: false, message, data, errorCode: code, meta: {} }, status);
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

export class App {
  constructor(config, { logger } = {}) {
    this.config = config;
    this.logger = logger ?? new RunLogger(join(config.dataDir, "logs"));
    this.settings = new SettingsStore(config.dataDir, config.runtimeToken);
    this.logger.addSecret(this.settings.token());
    this.packages = new PackageManager({ dataDir: config.dataDir, logger: this.logger, bundledDir: bundledPackagesDir });
    this.runtime = new RuntimeManager({ settings: this.settings, packages: this.packages, logger: this.logger, config });
    this.connectors = new ConnectorService({ runtime: this.runtime, packages: this.packages, logger: this.logger });
    this.agent = new AgentService({ connectors: this.connectors, runtime: this.runtime, logger: this.logger });
    this.mcp = new McpHandler({ agent: this.agent, logger: this.logger });
    this.backups = new BackupService({
      config, settings: this.settings, runtime: this.runtime, logger: this.logger, packages: this.packages,
    });
    this.wecomScan = new WecomScanService({ connectors: this.connectors, logger: this.logger });
  }

  async start() {
    await this.runtime.start();
    this.logger.info("server_ready", { version: this.config.version, openConnectorVersion: this.config.openConnectorVersion });
  }

  async close() {
    await this.runtime.close();
  }

  authorized(request) {
    const header = request.headers.get("authorization") || "";
    const match = /^Bearer\s+(.+)$/i.exec(header);
    return Boolean(match && constantTimeEqual(match[1], this.settings.token()));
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
      if (path.startsWith("/v1/") || path === "/mcp") {
        if (path === "/mcp") response = json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } }, safe.status);
        else response = envelopeError(safe.code, safe.message, safe.status);
      } else if (path.startsWith("/api/")) {
        response = adminError(safe.status, safe.code, safe.message);
      } else {
        response = new Response("Internal Server Error", { status: 500 });
      }
    }
    if (response) {
      response.headers.set("x-content-type-options", "nosniff");
      response.headers.set("referrer-policy", "no-referrer");
    }
    return response;
  }

  async route(request, url) {
    const { pathname } = url;
    if (request.method === "GET" && pathname === "/health") return json({ ok: true, version: this.config.version });
    if (request.method === "GET" && pathname === "/v1/health") return json(envelope({ ok: true, version: this.config.version }));
    if (request.method === "GET" && (pathname === "/openapi.json" || pathname === "/v1/openapi.json")) return json(openApiDocument(this.config));

    if (pathname === "/oauth/callback" && request.method === "GET") {
      const forwarded = new Request(`${this.config.publicOrigin}${pathname}${url.search}`, {
        method: "GET", headers: request.headers,
      });
      return this.runtime.runtime.fetch(forwarded);
    }

    if (pathname === "/mcp") {
      if (request.method !== "POST") return json({ error: { code: "method_not_allowed", message: "Use POST for MCP." } }, 405, { allow: "POST" });
      if (!this.authorized(request)) return adminError(401, "unauthorized", "A valid local bearer token is required.", { "www-authenticate": "Bearer" });
      let payload;
      try { payload = await request.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
      const answer = await this.mcp.handle(payload);
      if (answer === undefined) return new Response(null, { status: 202 });
      return json(answer);
    }

    if (pathname.startsWith("/v1/")) return this.routeV1(request, url);
    if (pathname.startsWith("/api/")) return this.routeAdmin(request, url);
    if (request.method === "GET" || request.method === "HEAD") return this.staticResponse(pathname, request.method === "HEAD");
    return new Response("Not Found", { status: 404 });
  }

  async routeV1(request, url) {
    const { pathname } = url;
    if (!this.authorized(request)) return envelopeError("unauthorized", "A valid local bearer token is required.", 401);
    if (request.method === "GET" && pathname === "/v1/connectors") {
      const data = await this.agent.listConnectors({ query: url.searchParams.get("query") || undefined, limit: url.searchParams.get("limit") });
      return json(envelope(data));
    }
    if (request.method === "GET" && pathname === "/v1/actions/search") {
      const data = await this.agent.searchActions({
        query: url.searchParams.get("query") || "", service: url.searchParams.get("service") || undefined, limit: url.searchParams.get("limit"),
      });
      return json(envelope(data));
    }
    const guide = /^\/v1\/actions\/([^/]+)\/guide$/.exec(pathname);
    if (guide && request.method === "GET") {
      const data = await this.agent.getActionGuide({ actionId: decodeURIComponent(guide[1]) });
      return json(envelope(data));
    }
    const action = /^\/v1\/actions\/([^/]+)$/.exec(pathname);
    if (action) {
      const actionId = decodeURIComponent(action[1]);
      if (request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return envelopeError("invalid_input", "请求体必须是 JSON。", 400); }
        const data = await this.agent.executeAction({ actionId, input: body?.input });
        return json(envelope(data));
      }
    }
    return envelopeError("not_found", "Not found.", 404);
  }

  async routeAdmin(request, url) {
    if (!this.authorized(request)) return adminError(401, "unauthorized", "A valid local bearer token is required.", { "www-authenticate": "Bearer" });
    const { pathname } = url;
    const method = request.method;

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
      const service = decodeURIComponent(connector[1]);
      const rest = connector[2] || "";
      if (method === "GET" && rest === "") return json(await this.connectors.detail(service));
      if (method === "PUT" && rest === "connection") return json(await this.connectors.saveConnection(service, await this.readJson(request)));
      if (method === "DELETE" && rest === "connection") return json(await this.connectors.deleteConnection(service));
      if (method === "PUT" && rest === "oauth/config") return json(await this.connectors.saveOAuthConfig(service, await this.readJson(request)));
      if (method === "POST" && rest === "oauth/start") return json(await this.connectors.startOAuth(service, await this.readJson(request, true)));
      if (method === "POST" && rest === "enable") return json(await this.connectors.enableConnector(service));
      if (method === "POST" && rest === "disable") return json(await this.connectors.disableConnector(service));
      if (method === "POST" && rest === "sync") return json(await this.connectors.syncMcpService(service));
      if (method === "POST" && rest === "test") return json(await this.connectors.syncMcpService(service, { test: true }));
      if (method === "POST" && rest === "scan" && service === "wecom_bot") return json(await this.wecomScan.startScan());
      const scan = /^scan\/([^/]+)$/.exec(rest);
      if (method === "GET" && scan && service === "wecom_bot") return json(await this.wecomScan.poll(decodeURIComponent(scan[1])));
    }
    const action = /^\/api\/actions\/([^/]+)(?:\/(execute))?$/.exec(pathname);
    if (action) {
      const actionId = decodeURIComponent(action[1]);
      if (method === "GET" && !action[2]) return json(await this.connectors.actionDetail(actionId));
      if (method === "POST" && action[2] === "execute") {
        const body = await this.readJson(request, true);
        return json(await this.connectors.executeAction(actionId, body?.input || {}));
      }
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
    const pkg = /^\/api\/packages\/([^/]+)(?:\/(enable|disable))?$/.exec(pathname);
    if (pkg) {
      const service = decodeURIComponent(pkg[1]);
      if (method === "POST" && pkg[2] === "enable") return json(await this.connectors.enableConnector(service));
      if (method === "POST" && pkg[2] === "disable") return json(await this.connectors.disableConnector(service));
      if (method === "DELETE" && !pkg[2]) return json(await this.connectors.uninstallPackage(service));
    }
    if (method === "POST" && pathname === "/api/mcp-services") return json(await this.connectors.addMcpService(await this.readJson(request)));
    const mcp = /^\/api\/mcp-services\/([^/]+)$/.exec(pathname);
    if (mcp && method === "DELETE") return json(await this.connectors.deleteMcpService(decodeURIComponent(mcp[1])));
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
    return adminError(404, "not_found", "Not found.");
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
      if (!/^[a-zA-Z0-9._-]+$/.test(name)) return new Response("Not Found", { status: 404 });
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

export function createApp(config, options = {}) {
  return new App(config, options);
}
