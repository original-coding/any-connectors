import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { WecomScanService } from "../src/wecom-scan-service.js";
import { adminJson, installBundled, makeApp } from "./helpers.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function fakeConnectors() {
  const calls = [];
  return {
    calls,
    async detail() { return { authTypes: ["custom_credential"] }; },
    async saveConnection(service, body) { calls.push({ service, body }); },
  };
}

test("企业微信机器人扫码：生成二维码，等待扫码，成功后服务端保存凭据且不再读取结果", async () => {
  const connectors = fakeConnectors();
  let queryCalls = 0;
  let generateCalls = 0;
  const service = new WecomScanService({
    connectors,
    logger: { info() {}, warn() {}, error() {} },
    fetchImpl: async (url) => {
      const target = new URL(url);
      if (target.pathname === "/ai/qc/generate") {
        generateCalls++;
        return jsonResponse({ data: { scode: "test-scode", auth_url: "https://work.weixin.qq.com/ai/qc/c?s=test-scode&for_native=true" } });
      }
      if (target.pathname === "/ai/qc/query_result") {
        queryCalls++;
        if (queryCalls === 1) return jsonResponse({ data: { status: "init" } });
        return jsonResponse({ data: { status: "success", bot_info: { botid: "bot-123", secret: "bot-secret" } } });
      }
      throw new Error(`unexpected URL: ${url}`);
    },
  });

  const started = await service.startScan();
  assert.match(started.qrImage, /^data:image\/svg\+xml;base64,/);
  assert.equal(new URL(started.pageUrl).hostname, "work.weixin.qq.com");
  assert.equal(started.qrImage.includes("test-scode"), false);
  assert.equal(generateCalls, 1);

  const waiting = await service.poll(started.scanId);
  assert.equal(waiting.status, "waiting");
  const completed = await service.poll(started.scanId);
  assert.equal(completed.status, "completed");
  assert.equal(connectors.calls.length, 1);
  assert.deepEqual(connectors.calls[0], {
    service: "wecom_bot",
    body: { authType: "custom_credential", values: { botId: "bot-123", secret: "bot-secret" } },
  });
  assert.equal(JSON.stringify(completed).includes("bot-secret"), false);
  const after = await service.poll(started.scanId);
  assert.equal(after.status, "completed");
  assert.equal(queryCalls, 2);
});

test("企业微信机器人扫码：保存失败时不泄露 Secret，并给出手动回退提示", async () => {
  let queryCalls = 0;
  const service = new WecomScanService({
    connectors: {
      async detail() { return { authTypes: ["custom_credential"] }; },
      async saveConnection() { throw Object.assign(new Error("validation failed"), { code: "credential_verification_failed" }); },
    },
    logger: { info() {}, warn() {}, error() {} },
    fetchImpl: async (url) => {
      const target = new URL(url);
      if (target.pathname === "/ai/qc/generate") return jsonResponse({ data: { scode: "s2", auth_url: "https://work.weixin.qq.com/ai/qc/c?s=s2" } });
      queryCalls++;
      return jsonResponse({ data: { status: "success", bot_info: { botid: "bot-2", secret: "secret-2" } } });
    },
  });
  const started = await service.startScan();
  const result = await service.poll(started.scanId);
  assert.equal(result.status, "failed");
  assert.match(result.message, /手动填写 Bot ID/);
  assert.equal(JSON.stringify(result).includes("secret-2"), false);
  assert.equal(JSON.stringify(result).includes("bot-2"), false);
  assert.equal(queryCalls, 1);
});

test("企业微信机器人扫码：拒绝非 work.weixin.qq.com 的二维码地址", async () => {
  const service = new WecomScanService({
    connectors: fakeConnectors(),
    logger: { info() {}, warn() {}, error() {} },
    fetchImpl: async () => jsonResponse({ data: { scode: "s3", auth_url: "https://evil.example/qr" } }),
  });
  await assert.rejects(() => service.startScan(), /二维码地址不可信/);
});

test("企业微信机器人扫码：过期会话不能继续轮询", async () => {
  let now = 1_000_000;
  const service = new WecomScanService({
    connectors: fakeConnectors(),
    logger: { info() {}, warn() {}, error() {} },
    now: () => now,
    fetchImpl: async (url) => {
      if (new URL(url).pathname === "/ai/qc/generate") return jsonResponse({ data: { scode: "s4", auth_url: "https://work.weixin.qq.com/ai/qc/c?s=s4" } });
      return jsonResponse({ data: { status: "init" } });
    },
  });
  const started = await service.startScan();
  now += 301_000;
  const result = await service.poll(started.scanId);
  assert.equal(result.status, "expired");
});

test("企业微信机器人扫码 API：启动扫码返回本地二维码，不返回 Secret", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "work.weixin.qq.com" && url.pathname === "/ai/qc/generate") {
      return jsonResponse({ data: { scode: "api-scode", auth_url: "https://work.weixin.qq.com/ai/qc/c?s=api-scode" } });
    }
    return originalFetch(input, init);
  };
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "wecom_bot");
    const started = await ctx.json("/api/connectors/wecom_bot/scan", { method: "POST", body: {} });
    assert.equal(started.response.status, 200, JSON.stringify(started.data));
    assert.match(started.data.qrImage, /^data:image\/svg\+xml;base64,/);
    assert.equal(started.data.scode, undefined);
    assert.equal(JSON.stringify(started.data).includes("secret"), false);
  } finally {
    globalThis.fetch = originalFetch;
    await ctx.cleanup();
  }
});

test("企业微信机器人扫码 API：完整流程经 runtime 校验保存连接，且与 wecom_mcp 不混用", async () => {
  const originalFetch = globalThis.fetch;
  let queryCalls = 0;
  let generateCalls = 0;
  const externalRequests = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    externalRequests.push(`${url.hostname}${url.pathname}`);
    if (url.hostname === "work.weixin.qq.com" && url.pathname === "/ai/qc/generate") {
      generateCalls++;
      return jsonResponse({ data: { scode: "flow-scode", auth_url: "https://work.weixin.qq.com/ai/qc/c?s=flow-scode" } });
    }
    if (url.hostname === "work.weixin.qq.com" && url.pathname === "/ai/qc/query_result") {
      queryCalls++;
      if (queryCalls === 1) return jsonResponse({ data: { status: "init" } });
      return jsonResponse({ data: { status: "success", bot_info: { botid: "flow-bot", secret: "flow-secret" } } });
    }
    if (url.hostname === "qyapi.weixin.qq.com" && url.pathname === "/cgi-bin/aibot/cli/get_mcp_config") {
      return jsonResponse({ errcode: 0, list: [{ biz_type: "doc", url: "https://qyapi.weixin.qq.com/mcp/doc" }] });
    }
    throw new Error(`unexpected external request: ${url.href}`);
  };
  const ctx = await makeApp();
  try {
    await installBundled(ctx.app, ctx.request, "wecom_bot");
    await installBundled(ctx.app, ctx.request, "wecom_mcp");

    const started = await ctx.json("/api/connectors/wecom_bot/scan", { method: "POST", body: {} });
    assert.equal(started.response.status, 200, JSON.stringify(started.data));
    assert.match(started.data.qrImage, /^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(started.data.qrImage.split(",")[1], "base64").toString("utf8");
    assert.match(svg, /<svg/);
    const ttlMs = new Date(started.data.expiresAt).getTime() - Date.now();
    assert.ok(ttlMs > 4 * 60 * 1000 && ttlMs <= 5 * 60 * 1000, `扫码有效期应为 5 分钟，实际 ${ttlMs}ms`);
    assert.equal(generateCalls, 1);
    assert.equal(started.data.qrImage.includes("flow-scode"), false);
    assert.equal(JSON.stringify(started.data).includes("flow-secret"), false);

    const waiting = await ctx.json(`/api/connectors/wecom_bot/scan/${started.data.scanId}`);
    assert.equal(waiting.response.status, 200, JSON.stringify(waiting.data));
    assert.equal(waiting.data.status, "waiting");

    const completed = await ctx.json(`/api/connectors/wecom_bot/scan/${started.data.scanId}`);
    assert.equal(completed.response.status, 200, JSON.stringify(completed.data));
    assert.equal(completed.data.status, "completed");
    assert.equal(JSON.stringify(completed.data).includes("flow-secret"), false);
    assert.equal(JSON.stringify(completed.data).includes("flow-bot"), false);
    assert.equal(queryCalls, 2);

    const after = await ctx.json(`/api/connectors/wecom_bot/scan/${started.data.scanId}`);
    assert.equal(after.data.status, "completed");
    assert.equal(queryCalls, 2, "扫码结果只能读取一次，完成后不再请求上游");
    assert.equal(externalRequests.every((entry) => entry.startsWith("work.weixin.qq.com/") || entry.startsWith("qyapi.weixin.qq.com/")), true);
    assert.equal(externalRequests.some((entry) => entry.startsWith("qyapi.weixin.qq.com/cgi-bin/aibot/cli/get_mcp_config")), true);

    const detail = await ctx.json("/api/connectors/wecom_bot");
    assert.equal(detail.response.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.connection.configured, true);
    assert.equal(detail.data.connection.authType, "custom_credential");
    assert.equal(JSON.stringify(detail.data).includes("flow-secret"), false);
    const mcpDetail = await ctx.json("/api/connectors/wecom_mcp");
    assert.equal(mcpDetail.response.status, 200, JSON.stringify(mcpDetail.data));
    assert.equal(mcpDetail.data.connection, undefined);
    const connectors = await ctx.json("/api/connectors");
    assert.equal(connectors.data.connectors.find((entry) => entry.service === "wecom_bot").status, "connected");
    assert.equal(connectors.data.connectors.find((entry) => entry.service === "wecom_mcp").status, "not_configured");
    const connections = await adminJson(ctx.app, "/api/connections");
    assert.deepEqual(connections.filter((entry) => entry.configured).map((entry) => entry.service), ["wecom_bot"]);
    const logs = await ctx.json("/api/logs");
    assert.equal(JSON.stringify(logs.data).includes("flow-secret"), false);
    assert.equal(JSON.stringify(logs.data).includes("flow-bot"), false);
  } finally {
    globalThis.fetch = originalFetch;
    await ctx.cleanup();
  }
});

test("企业微信扫码只调用官方远端接口与本地二维码库，不启动 CLI 或子进程", async () => {
  const source = await readFile("src/wecom-scan-service.js", "utf8");
  assert.equal(/node:child_process|child_process/.test(source), false, "扫码服务不得引入子进程模块");
  assert.equal(/\b(spawn|spawnSync|execFile|execFileSync|execSync|exec)\b/.test(source), false, "扫码服务不得启动 CLI 或子进程");
  assert.match(source, /from "qrcode-svg"/, "二维码应在本地生成");
});
