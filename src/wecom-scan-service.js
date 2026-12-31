import { randomUUID } from "node:crypto";
import QRCode from "qrcode-svg";

const SOURCE = "any_connectors";
const GENERATE_URL = "https://work.weixin.qq.com/ai/qc/generate";
const QUERY_URL = "https://work.weixin.qq.com/ai/qc/query_result";
const PAGE_URL = "https://work.weixin.qq.com/ai/qc/gen";
const SCAN_TTL_MS = 5 * 60 * 1000;

function platformCode() {
  if (process.platform === "darwin") return 1;
  if (process.platform === "win32") return 2;
  return 3;
}

function makeQrImage(authUrl) {
  const svg = new QRCode({
    content: authUrl,
    width: 280,
    height: 280,
    padding: 2,
    join: true,
    container: "svg-viewbox",
    color: "#111827",
    background: "#ffffff",
  }).svg();
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export class WecomScanService {
  constructor({ connectors, logger, fetchImpl = fetch, now = () => Date.now() }) {
    this.connectors = connectors;
    this.logger = logger;
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.scans = new Map();
  }

  async ensureProviderAvailable() {
    try {
      const detail = await this.connectors.detail("wecom_bot");
      if (!(detail.authTypes || []).includes("custom_credential")) {
        throw this.error(400, "wecom_scan_unavailable", "企业微信机器人 Provider 未提供自定义凭据连接方式。");
      }
    } catch (error) {
      if (error.status === 400) throw error;
      throw this.error(404, "wecom_scan_unavailable", "请先安装并启用企业微信机器人 Provider 包。");
    }
  }

  purge() {
    const now = this.now();
    for (const [scanId, scan] of this.scans) {
      if (scan.expiresAt <= now) this.scans.delete(scanId);
    }
    while (this.scans.size > 20) {
      const oldest = this.scans.keys().next().value;
      this.scans.delete(oldest);
    }
  }

  async startScan({ connectionName } = {}) {
    await this.ensureProviderAvailable();
    this.purge();
    const url = `${GENERATE_URL}?source=${encodeURIComponent(SOURCE)}&plat=${platformCode()}`;
    let response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw this.error(502, "wecom_scan_unavailable", "无法连接企业微信扫码服务，请检查网络后重试。");
    }
    if (!response.ok) throw this.error(502, "wecom_scan_unavailable", "企业微信扫码服务暂时不可用。");
    let body;
    try { body = await response.json(); } catch { throw this.error(502, "wecom_scan_invalid", "企业微信扫码服务返回了无法解析的响应。"); }
    const scode = body?.data?.scode;
    const authUrl = body?.data?.auth_url;
    if (typeof scode !== "string" || !scode || typeof authUrl !== "string") {
      throw this.error(502, "wecom_scan_invalid", "企业微信扫码服务没有返回二维码。");
    }
    let parsed;
    try { parsed = new URL(authUrl); } catch { throw this.error(502, "wecom_scan_invalid", "企业微信二维码地址无效。"); }
    if (parsed.protocol !== "https:" || parsed.hostname !== "work.weixin.qq.com") {
      throw this.error(502, "wecom_scan_invalid", "企业微信二维码地址不可信。");
    }
    const scanId = randomUUID();
    const expiresAt = this.now() + SCAN_TTL_MS;
    this.scans.set(scanId, {
      scode, expiresAt, status: "pending", polling: false, warned: false,
      connectionName: typeof connectionName === "string" && connectionName.trim() ? connectionName.trim() : undefined,
    });
    this.logger.info("wecom_scan_started", {});
    return {
      scanId,
      qrImage: makeQrImage(authUrl),
      expiresAt: new Date(expiresAt).toISOString(),
      pageUrl: `${PAGE_URL}?source=${encodeURIComponent(SOURCE)}&scode=${encodeURIComponent(scode)}`,
    };
  }

  async poll(scanId) {
    const scan = this.scans.get(scanId);
    if (!scan) throw this.error(404, "wecom_scan_expired", "扫码会话不存在或已过期，请重新生成二维码。");
    if (scan.status === "completed") return { status: "completed" };
    if (scan.status === "failed") return { status: "failed", message: scan.message || "扫码连接失败。" };
    if (scan.expiresAt <= this.now()) {
      this.scans.delete(scanId);
      return { status: "expired" };
    }
    if (scan.polling) return { status: "waiting" };
    scan.polling = true;
    try {
      const url = `${QUERY_URL}?scode=${encodeURIComponent(scan.scode)}`;
      let response;
      try {
        response = await this.fetchImpl(url, {
          method: "GET",
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(15_000),
        });
      } catch {
        if (!scan.warned) {
          this.logger.warn("wecom_scan_query_unavailable");
          scan.warned = true;
        }
        return { status: "waiting" };
      }
      if (!response.ok) {
        if (!scan.warned) {
          this.logger.warn("wecom_scan_query_unavailable", { status: response.status });
          scan.warned = true;
        }
        return { status: "waiting" };
      }
      let body;
      try { body = await response.json(); } catch { return { status: "waiting" }; }
      const resultStatus = body?.data?.status;
      if (resultStatus === "expired") {
        this.scans.delete(scanId);
        return { status: "expired" };
      }
      if (resultStatus !== "success") return { status: "waiting" };
      const botId = body?.data?.bot_info?.botid;
      const secret = body?.data?.bot_info?.secret;
      if (typeof botId !== "string" || !botId || typeof secret !== "string" || !secret) {
        scan.status = "failed";
        scan.message = "扫码成功但未获取到企业微信机器人凭据，请手动填写 Bot ID 和 Secret。";
        scan.scode = undefined;
        scan.warned = true;
        this.logger.warn("wecom_scan_credentials_missing");
        return { status: "failed", message: scan.message };
      }
      // The WeCom scan result is readable only once. Clear the polling code now;
      // the secret stays in this server process and is never returned to the browser.
      scan.scode = undefined;
      try {
        await this.connectors.saveConnection("wecom_bot", {
          authType: "custom_credential",
          values: { botId, secret },
          ...(scan.connectionName ? { connectionName: scan.connectionName } : {}),
        });
      } catch (error) {
        scan.status = "failed";
        scan.message = "扫码成功，但连接保存失败；请在企业微信中查看机器人，并手动填写 Bot ID 和 Secret。";
        scan.warned = true;
        this.logger.warn("wecom_scan_save_failed", { errorCode: error.code });
        return { status: "failed", message: scan.message };
      }
      scan.status = "completed";
      scan.warned = false;
      this.logger.info("wecom_scan_completed", {});
      return { status: "completed" };
    } finally {
      scan.polling = false;
    }
  }

  error(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
  }
}
