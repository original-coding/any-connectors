import test from "node:test";
import assert from "node:assert/strict";
import { WecomScanService } from "../src/wecom-scan-service.js";
import { installBundled, makeApp } from "./helpers.js";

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
