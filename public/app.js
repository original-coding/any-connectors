const TOKEN_KEY = "any-connectors-token";
const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  page: "connectors",
  service: undefined,
  filter: "all",
  query: "",
  detailTab: "overview",
  detailService: undefined,
  detail: undefined,
  packages: undefined,
  tokenVisible: false,
  logs: [],
  connectors: [],
  bundledFilter: "",
  agentTools: undefined,
  agentOrigin: "",
  connectionFormTarget: undefined,
  lastRenderedKey: "",
  listHash: "#/connectors",
};
let connectorListRefreshTimer;

function generatedConnectionName() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `conn-${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

/** Only http(s) URLs are rendered as links; anything else (javascript:, data:, ...) is dropped. */
function safeHttpUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}

const URL_PATTERN = /https?:\/\/[^\s<]+/g;
const TRAILING_PUNCTUATION = /[.,;!?)\]}，。；：！？、】）》]+$/;

function linkify(value) {
  // Match raw URLs first, then escape text and href separately so `&` in query
  // strings is escaped exactly once (never `&amp;amp;`).
  const text = String(value ?? "");
  let output = "";
  let lastIndex = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const rawMatch = match[0];
    const index = match.index ?? 0;
    output += esc(text.slice(lastIndex, index));
    const trailing = TRAILING_PUNCTUATION.exec(rawMatch)?.[0] || "";
    const raw = trailing ? rawMatch.slice(0, -trailing.length) : rawMatch;
    const href = safeHttpUrl(raw);
    output += href
      ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(raw)}</a>${esc(trailing)}`
      : esc(rawMatch);
    lastIndex = index + rawMatch.length;
  }
  return output + esc(text.slice(lastIndex));
}

function externalLink(url, label, attrs = "") {
  const href = safeHttpUrl(url);
  if (!href) return "";
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${attrs ? ` ${attrs}` : ""}>${esc(label)}</a>`;
}

function toast(message, type = "") {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.setAttribute("role", type === "error" ? "alert" : "status");
  node.setAttribute("aria-live", type === "error" ? "assertive" : "polite");
  node.textContent = message;
  $("#toast-root").append(node);
  setTimeout(() => node.remove(), 4200);
}

function showError(node, message) {
  const target = typeof node === "string" ? $(node) : node;
  if (!target) return;
  if (message) { target.textContent = message; target.hidden = false; }
  else { target.textContent = ""; target.hidden = true; }
}

function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
    button.disabled = true;
    button.textContent = label || "处理中…";
  } else {
    button.disabled = false;
    if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
  }
}

function showLogin(message) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  if (message) { $("#login-error").textContent = message; $("#login-error").hidden = false; }
  else { $("#login-error").hidden = true; }
}

function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
}

function logout() {
  state.token = "";
  state.tokenVisible = false;
  state.agentTools = undefined;
  localStorage.removeItem(TOKEN_KEY);
  closeModal();
  showLogin();
}

async function request(path, { method = "GET", body, formData, raw = false, text = false } = {}) {
  const headers = { Authorization: `Bearer ${state.token}` };
  let payload;
  if (formData) payload = formData;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const response = await fetch(path, { method, headers, body: payload });
  if (response.status === 401) {
    logout();
    throw Object.assign(new Error("认证失败，请重新输入 Token。"), { code: "unauthorized", status: 401 });
  }
  if (raw) {
    if (!response.ok) {
      let detail; try { detail = await response.json(); } catch { /* ignore */ }
      throw Object.assign(new Error(detail?.error?.message || detail?.message || "请求失败。"), { code: detail?.error?.code || detail?.errorCode });
    }
    return response;
  }
  if (text) {
    const value = await response.text();
    if (!response.ok) {
      let detail;
      try { detail = JSON.parse(value); } catch { detail = undefined; }
      throw Object.assign(new Error(detail?.error?.message || detail?.message || `请求失败 (${response.status})。`), {
        code: detail?.error?.code || detail?.errorCode,
        status: response.status,
        details: detail?.data !== undefined ? detail.data : detail?.error?.details,
      });
    }
    return value;
  }
  let data;
  try { data = await response.json(); } catch { data = undefined; }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `请求失败 (${response.status})。`;
    throw Object.assign(new Error(message), {
      code: data?.error?.code || data?.errorCode,
      status: response.status,
      details: data?.data !== undefined ? data.data : data?.error?.details,
      payload: data,
    });
  }
  return data;
}

function api(path, options = {}) {
  return request(path, options);
}

function apiText(path) {
  return request(path, { text: true });
}

let modalKeydown = null;

function openModal(html, { wide = false, onDismiss } = {}) {
  closeModal();
  const root = $("#modal-root");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`;
  const backdrop = root.querySelector(".modal-backdrop");
  const modal = root.querySelector(".modal");
  const heading = modal.querySelector("h2");
  if (heading) {
    heading.id = heading.id || "modal-title";
    modal.setAttribute("aria-labelledby", heading.id);
  }
  const dismiss = () => {
    if (onDismiss) onDismiss();
    closeModal();
  };
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) dismiss(); });
  modalKeydown = (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    dismiss();
  };
  document.addEventListener("keydown", modalKeydown);
  modal.tabIndex = -1;
  modal.focus();
  return modal;
}

function closeModal() {
  if (modalKeydown) {
    document.removeEventListener("keydown", modalKeydown);
    modalKeydown = null;
  }
  $("#modal-root").innerHTML = "";
}

function confirmDialog({ title, message, confirmLabel = "确认", danger = false, requireText = undefined }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(value);
    };
    const modal = openModal(`
      <h2>${esc(title)}</h2>
      <p class="modal-sub">${esc(message)}</p>
      ${requireText ? `<div class="field"><label for="confirm-text">输入 <code>${esc(requireText)}</code> 继续</label><input id="confirm-text" class="input" autocomplete="off"></div>` : ""}
      <div class="modal-actions"><button class="button" data-cancel>取消</button><button class="button ${danger ? "danger" : "primary"}" data-ok ${requireText ? "disabled" : ""}>${esc(confirmLabel)}</button></div>
    `, { onDismiss: () => finish(false) });
    const ok = $("[data-ok]", modal);
    if (requireText) {
      const input = $("#confirm-text", modal);
      input.addEventListener("input", (event) => { ok.disabled = event.target.value !== requireText; });
      input.focus();
    }
    $("[data-cancel]", modal).addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
  });
}

function formatTime(value) {
  if (!value) return "";
  try { return new Date(value).toLocaleString("zh-CN", { hour12: false }); } catch { return String(value); }
}

function statusText(status) {
  return ({ connected: "已连接", error: "连接异常", not_configured: "待配置", disabled: "已禁用", load_failed: "加载失败" })[status] || status;
}

function kindText(kind) {
  return ({ builtin: "OpenConnector 内置复用", custom: "自定义 Provider 包", mcp: "远端 MCP 服务" })[kind] || kind || "Provider";
}

function authLabel(auth) {
  return ({ no_auth: "无需凭据", api_key: "API Key / Token", oauth2: "OAuth", custom_credential: "自定义凭据" })[auth] || auth;
}

const ROUTE_PAGES = ["connectors", "agent", "settings"];
const FILTER_STATUSES = ["all", "connected", "error", "not_configured", "disabled"];
const DETAIL_TABS = ["overview", "actions", "logs"];

function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return undefined; }
}

/** Parse the hash route, including list query (?q=&status=) and detail tab (?tab=) deep links. */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const knownPage = ROUTE_PAGES.includes(parts[0]);
  const page = knownPage ? parts[0] : "connectors";
  const rawService = page === "connectors" && parts[1] ? parts[1] : undefined;
  return { knownPage, page, rawService, service: rawService === undefined ? undefined : safeDecode(rawService), params: new URLSearchParams(query) };
}

function buildListHash() {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set("q", state.query);
  if (state.filter && state.filter !== "all") params.set("status", state.filter);
  const query = params.toString();
  return `#/connectors${query ? `?${query}` : ""}`;
}

function buildDetailHash() {
  const base = `#/connectors/${encodeURIComponent(state.service || "")}`;
  return state.detailTab && state.detailTab !== "overview" ? `${base}?tab=${encodeURIComponent(state.detailTab)}` : base;
}

function syncListHash() {
  const next = buildListHash();
  state.listHash = next;
  if (location.hash !== next) history.replaceState(null, "", next);
}

function syncDetailHash() {
  if (!state.service) return;
  const next = buildDetailHash();
  if (location.hash !== next) history.replaceState(null, "", next);
}

function goBackToList() {
  state.detailService = undefined;
  location.hash = state.listHash || "#/connectors";
}

async function route() {
  stopConnectorListRefresh();
  if (!state.token) { showLogin(); return; }
  const parsed = parseHash();
  state.page = parsed.page;
  if (parsed.page === "connectors") {
    if (parsed.rawService !== undefined && parsed.service === undefined) {
      // Malformed percent-encoding: fall back to the connector list instead of throwing.
      history.replaceState(null, "", "#/connectors");
      state.service = undefined;
      state.filter = "all";
      state.query = "";
      state.listHash = "#/connectors";
    } else if (parsed.service) {
      state.service = parsed.service;
      const tab = parsed.params.get("tab") || "overview";
      state.detailTab = DETAIL_TABS.includes(tab) ? tab : "overview";
    } else {
      state.service = undefined;
      const status = parsed.params.get("status") || "all";
      state.filter = FILTER_STATUSES.includes(status) ? status : "all";
      state.query = parsed.params.get("q") || "";
      state.listHash = buildListHash();
    }
  } else {
    state.service = undefined;
  }
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.page === parsed.page));
  const key = `${parsed.page}/${state.service || ""}`;
  if (state.lastRenderedKey !== key) $("#view").innerHTML = `<div class="empty">加载中…</div>`;
  state.lastRenderedKey = key;
  try {
    await renderPage();
  } catch (error) {
    if (error.message && error.message.includes("认证失败")) return;
    $("#view").innerHTML = `
      <div id="page-error" class="alert error" role="alert">${esc(error.message || "页面加载失败。")}</div>
      <div class="row mt"><button class="button" id="retry-page" type="button">重试</button></div>`;
    $("#retry-page")?.addEventListener("click", () => { route(); });
  }
}

function stopConnectorListRefresh() {
  if (connectorListRefreshTimer) {
    clearTimeout(connectorListRefreshTimer);
    connectorListRefreshTimer = undefined;
  }
}

function scheduleConnectorListRefresh() {
  stopConnectorListRefresh();
  connectorListRefreshTimer = setTimeout(async () => {
    connectorListRefreshTimer = undefined;
    if (!state.token || state.page !== "connectors" || state.service) return;
    if (document.hidden) {
      scheduleConnectorListRefresh();
      return;
    }
    try {
      const data = await api("/api/connectors");
      if (state.page === "connectors" && !state.service && Array.isArray(data?.connectors)
        && JSON.stringify(data.connectors) !== JSON.stringify(state.connectors)) {
        state.connectors = data.connectors;
        renderConnectorList();
      }
    } catch {
      // Best-effort refresh; the page-level error path remains available on explicit navigation.
    }
    scheduleConnectorListRefresh();
  }, 15_000);
}

async function renderPage() {
  if (state.page === "connectors") {
    if (state.service) await renderDetail(); else await renderConnectors();
  } else if (state.page === "agent") await renderAgent();
  else await renderSettings();
}

function pageHead(title, subtitle, actions = "") {
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p class="subtitle">${esc(subtitle)}</p></div><div class="page-actions">${actions}</div></div>`;
}

async function renderConnectors() {
  const data = await api("/api/connectors");
  if (!data || !Array.isArray(data.connectors)) throw new Error("连接器列表数据格式异常，请重试。");
  state.connectors = data.connectors;
  $("#view").innerHTML = `
    ${pageHead("连接器", "已安装的 Provider 包、远端 MCP 服务与多命名连接配置。", `
      <button class="button" id="add-mcp">添加远端 MCP</button>
      <button class="button primary" id="install-package">安装 Provider 包</button>`)}
    <div class="toolbar">
      <div class="search-input"><input id="connector-search" class="input" aria-label="搜索连接器" placeholder="搜索连接器名称或 service" value="${esc(state.query)}"></div>
      <div class="filters" id="filters"></div>
    </div>
    <div id="connector-list"></div>
  `;
  $("#connector-search").addEventListener("input", (event) => { state.query = event.target.value; syncListHash(); renderConnectorList(); });
  $("#add-mcp").addEventListener("click", openAddMcpModal);
  $("#install-package").addEventListener("click", openPackageModal);
  renderConnectorList();
  scheduleConnectorListRefresh();
}

function renderConnectorList() {
  const list = state.connectors || [];
  const counts = { all: list.length, connected: 0, error: 0, not_configured: 0, disabled: 0 };
  for (const item of list) counts[item.status] = (counts[item.status] || 0) + 1;
  $("#filters").innerHTML = ["all", "connected", "error", "not_configured", "disabled"].map((status) => `
    <button class="filter ${state.filter === status ? "active" : ""}" data-filter="${status}">${status === "all" ? "全部" : esc(statusText(status))}<span class="count">${counts[status] || 0}</span></button>
  `).join("");
  $$("#filters [data-filter]").forEach((button) => button.addEventListener("click", () => { state.filter = button.dataset.filter; syncListHash(); renderConnectorList(); }));
  const needle = state.query.trim().toLowerCase();
  const filtered = list.filter((item) => {
    if (state.filter !== "all" && item.status !== state.filter) return false;
    if (!needle) return true;
    return item.service.includes(needle) || item.displayName.toLowerCase().includes(needle);
  });
  if (!filtered.length) {
    $("#connector-list").innerHTML = list.length
      ? `<div class="empty">没有符合条件的连接器。</div>`
      : `<div class="empty"><strong>还没有连接器</strong><br><span class="small-text">安装 Provider 包，或添加一个远端 MCP 服务开始。</span></div>`;
    return;
  }
  $("#connector-list").innerHTML = `<div class="cards">${filtered.map((item) => {
    const description = item.status === "load_failed"
      ? "Provider 包加载失败，动作未注册；请在详情中查看错误并处理。"
      : item.status === "error"
        ? item.kind === "mcp"
          ? "最近一次连接检查失败，当前连接异常；请在详情中查看错误并重试同步。"
          : "最近一次凭据检查失败，当前连接异常；请在详情中重新保存或更新凭据。"
        : item.kind === "mcp" ? (item.endpoint || "远端 MCP 服务") : (item.description || item.authLabels?.join(" / ") || "Provider");
    const descriptionHtml = item.kind === "mcp" || item.status === "load_failed" ? esc(description) : linkify(description);
    const categories = (item.categories || []).slice(0, 2).join(" / ");
    const footText = item.status === "connected" || item.status === "error" || item.status === "load_failed" ? "查看详情" : item.status === "disabled" ? "已禁用" : "配置 →";
    const footCount = item.status === "error" && item.kind === "mcp" ? `上次工具 ${item.actionCount || 0} 个` : `${item.actionCount || 0} 个动作`;
    return `
    <article class="card" data-service="${esc(item.service)}">
      <div class="card-top"><div><h3>${esc(item.displayName)}</h3><div class="meta">${esc(item.service)} · ${esc(kindText(item.kind))}${categories ? ` · ${esc(categories)}` : ""}</div></div><span class="badge ${item.status}">${esc(statusText(item.status))}</span></div>
      <p class="desc">${descriptionHtml}</p>
      <div class="card-foot"><span>${footCount}${item.version ? ` · v${esc(item.version)}` : ""}</span><a class="card-link" href="#/connectors/${encodeURIComponent(item.service)}">${footText}</a></div>
    </article>`;
  }).join("")}</div>`;
  $$("#connector-list .card").forEach((card) => card.addEventListener("click", (event) => {
    if (event.target.closest && event.target.closest("a")) return;
    state.detailService = undefined;
    location.hash = `#/connectors/${encodeURIComponent(card.dataset.service)}`;
  }));
}

async function renderDetail() {
  const service = state.service;
  state.detailService = service;
  state.connectionFormTarget = undefined;
  let detail;
  try { detail = await api(`/api/connectors/${encodeURIComponent(service)}`); }
  catch (error) {
    if (error.status === 404) { state.detailService = undefined; location.hash = "#/connectors"; return; }
    throw error;
  }
  state.detail = detail;
  if (detail.disabledPackage) {
    const packageInfo = detail.package;
    $("#view").innerHTML = `
      <button class="back" id="back">← 返回连接器</button>
      ${pageHead(detail.displayName, "Provider 包已禁用，连接与凭据仍保留。")}
      <div class="panel"><p class="panel-sub">重新启用后，连接器和动作会恢复；卸载包会同时删除本地连接。禁用/卸载都不会影响远端账号。</p>
        <div class="row">${exportButtonHtml(packageInfo)}${reinstallButtonHtml(packageInfo)}<button class="button primary" id="enable">启用</button><button class="button danger" id="uninstall">卸载包</button></div>
      </div>`;
    $("#back").addEventListener("click", goBackToList);
    $("#enable").addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/enable`, "启用"));
    $("#uninstall").addEventListener("click", () => uninstallPackage(service));
    bindExportButton(service);
    bindReinstallButton(service);
    return;
  }
  if (detail.loadFailedPackage) {
    const packageInfo = detail.package;
    const loadError = detail.loadError || { code: "package_load_failed", message: "Provider 包加载失败。" };
    $("#view").innerHTML = `
      <button class="back" id="back">← 返回连接器</button>
      <div class="detail-head">
        <div><h1>${esc(detail.displayName)}</h1>
          <div class="detail-meta">
            <span class="badge load_failed">加载失败</span>
            <span class="tag">${esc(kindText("custom"))}</span><span>${esc(detail.service)}</span>
            ${packageInfo?.version ? `<span>${esc(packageVersionLabel(packageInfo))}</span>` : ""}
          </div>
        </div>
        <div class="page-actions">
          ${exportButtonHtml(packageInfo)}
          ${reinstallButtonHtml(packageInfo)}
          <button class="button" id="disable-package">禁用包</button>
          <button class="button danger" id="uninstall">卸载包</button>
        </div>
      </div>
      <div class="panel load-failure-panel" id="load-failure">
        <h3>Provider 包加载失败</h3>
        <p class="panel-sub">包文件与本地连接仍然保留，但 Provider 动作当前未注册，不会出现在动作目录、MCP 或 /v1 中。修复包入口后重启或重新启用、重新安装有效包即可恢复；修复前也可以禁用或卸载该包。</p>
        <div class="alert error load-error" role="alert" id="load-error">
          <div class="load-error-code">错误码：<code>${esc(loadError.code)}</code></div>
          <div class="load-error-message">${esc(loadError.message)}</div>
        </div>
        <p class="hint mt">错误信息已脱敏，不包含凭据与包外路径；需要排查时可查看本地日志中的 <code>package_load_failed</code> 事件。</p>
      </div>`;
    $("#back").addEventListener("click", goBackToList);
    $("#disable-package").addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/disable`, "禁用包"));
    $("#uninstall").addEventListener("click", () => uninstallPackage(service));
    bindExportButton(service);
    bindReinstallButton(service);
    return;
  }
  const connected = detail.connection?.configured;
  const packageInfo = detail.package;
  const mcpInfo = detail.customMcp;
  const disabled = mcpInfo?.enabled === false;
  const homepage = safeHttpUrl(detail.homepageUrl);
  $("#view").innerHTML = `
    <button class="back" id="back">← 返回连接器</button>
    <div class="detail-head">
      <div><h1>${esc(detail.displayName)}</h1>
        <div class="detail-meta">
          <span class="badge ${esc(detail.status || (disabled ? "disabled" : connected ? "connected" : "not_configured"))}">${esc(statusText(detail.status || (disabled ? "disabled" : connected ? "connected" : "not_configured")))}</span>
          <span class="tag">${esc(kindText(detail.kind))}</span><span>${esc(detail.service)}</span>
          ${packageInfo ? `<span>${esc(packageVersionLabel(packageInfo))}</span>` : ""}
          ${detail.actionCount ? `<span>${detail.actionCount} 个动作</span>` : ""}
          ${(detail.categories || []).map((category) => `<span class="tag">${esc(category)}</span>`).join("")}
        </div>
      </div>
      <div class="page-actions">
        ${homepage ? `<a class="button ghost" href="${esc(homepage)}" target="_blank" rel="noopener noreferrer">官网 ↗</a>` : ""}
        ${mcpInfo ? `<button class="button" id="disable">${disabled ? "启用服务" : "禁用服务"}</button><button class="button danger" id="delete-mcp">删除服务</button>` : ""}
        ${packageInfo ? `${exportButtonHtml(packageInfo)}${reinstallButtonHtml(packageInfo)}<button class="button" id="disable-package">${packageInfo.enabled ? "禁用包" : "启用包"}</button><button class="button danger" id="uninstall">卸载包</button>` : ""}
      </div>
    </div>
    ${detail.description || detail.help ? `<div class="panel intro-panel" id="provider-intro">
      ${detail.description ? `<p id="provider-description">${linkify(detail.description)}</p>` : ""}
      ${detail.help ? `<p class="panel-sub" id="provider-help">${detail.help.description ? linkify(detail.help.description) : ""}${detail.help.docsUrl ? `${detail.help.description ? " " : ""}${externalLink(detail.help.docsUrl, "查看官方接入说明 ↗")}` : ""}</p>` : ""}
    </div>` : ""}
    <div class="tabs">
      <button class="tab ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">概览</button>
      <button class="tab ${state.detailTab === "actions" ? "active" : ""}" data-tab="actions">动作 <span class="small-text">${detail.actionCount}</span></button>
      <button class="tab ${state.detailTab === "logs" ? "active" : ""}" data-tab="logs">最小日志</button>
    </div>
    <div id="detail-body"></div>
  `;
  $("#back").addEventListener("click", goBackToList);
  $$(".tab").forEach((tab) => tab.addEventListener("click", async () => {
    state.detailTab = tab.dataset.tab;
    syncDetailHash();
    $$(".tab").forEach((item) => item.classList.toggle("active", item === tab));
    await refreshDetailBody();
  }));
  $("#disable")?.addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/${disabled ? "enable" : "disable"}`, disabled ? "启用服务" : "禁用服务"));
  $("#disable-package")?.addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/${packageInfo.enabled ? "disable" : "enable"}`, packageInfo.enabled ? "禁用包" : "启用包"));
  $("#delete-mcp")?.addEventListener("click", () => deleteMcpService(service));
  $("#uninstall")?.addEventListener("click", () => uninstallPackage(service));
  bindExportButton(service);
  bindReinstallButton(service);
  await refreshDetailBody();
}

async function renderDetailBody() {
  const detail = state.detail;
  if (!detail) return;
  if (state.detailTab === "overview") {
    $("#detail-body").innerHTML = overviewHtml(detail);
    bindOverview(detail);
  } else if (state.detailTab === "actions") {
    await renderActionsTab(detail);
  } else {
    await renderLogsTab(detail);
  }
}

/** Load a detail tab in place; failures stay inside the tab with a retry instead of an unhandled rejection. */
async function refreshDetailBody() {
  try {
    await renderDetailBody();
  } catch (error) {
    if (error.message && error.message.includes("认证失败")) return;
    $("#detail-body").innerHTML = `
      <div id="detail-error" class="alert error" role="alert">加载失败：${esc(error.message || "请稍后重试。")}</div>
      <div class="row mt"><button class="button" id="retry-detail" type="button">重试</button></div>`;
    $("#retry-detail")?.addEventListener("click", () => { refreshDetailBody(); });
  }
}

function credentialCheckErrorText(code) {
  return ({
    credential_verification_failed: "最近一次检查未通过，请检查或重新保存凭据。",
    oauth_reauth_required: "OAuth 授权已失效，请重新连接。",
    oauth_token_expired: "OAuth 令牌已过期，请重新连接。",
    oauth_refresh_unavailable: "当前无法刷新 OAuth 令牌，请重新连接。",
    mcp_sync_failed: "最近一次 MCP 工具同步失败，请检查连接与端点后重试。",
  })[code] || "最近一次检查失败，请检查凭据或稍后重试。";
}

function connectionCheckErrorFor(connection) {
  if (!connection) return undefined;
  return connection.healthErrorCode || (connection.status === "reauth_required" ? "oauth_reauth_required" : undefined);
}

function connectionCheckError(detail) {
  return connectionCheckErrorFor(detail.connection);
}

function connectionValidationLabelFor(connection, detail) {
  if (!connection?.configured) return "";
  if (connection.authType === "no_auth") return "无需凭据";
  if (connection.enabled === false) return "已停用";
  if (connectionCheckErrorFor(connection)) return connectionCheckErrorFor(connection) === "mcp_sync_failed" ? "连接异常" : "凭据异常";
  if (connection.authType === "oauth2") return "OAuth 已授权";
  if (detail.credentialValidation) return "已校验";
  return "未验证";
}

function connectionValidationLabel(detail) {
  return connectionValidationLabelFor(detail.connection, detail);
}

function validationBadgeClass(label) {
  if (label === "已校验" || label === "OAuth 已授权") return "connected";
  if (label === "未验证" || label === "凭据异常" || label === "连接异常") return "red";
  return "neutral";
}

function connectionRowsHtml(detail) {
  const connections = Array.isArray(detail.connections) ? detail.connections : (detail.connection ? [detail.connection] : []);
  if (!connections.length) {
    return `<div class="alert warn">尚未连接。请在下方选择接入方式并填写/授权；凭据只保存在本机加密存储中。</div>`;
  }
  return `<div class="connection-list">${connections.map((connection) => {
    const name = connection.connectionName || "default";
    const validation = connectionValidationLabelFor(connection, detail);
    const checkError = connectionCheckErrorFor(connection);
    const profile = connection.profile?.displayName || connection.profile?.accountId || "";
    const checked = connection.authType === "no_auth" ? "无需检查" : connection.enabled === false ? "已停用，不出现在 MCP 接口" : connection.healthCheckedAt ? `上次检查 ${formatTime(connection.healthCheckedAt)}` : "尚未检查";
    return `<div class="connection-row" data-connection="${esc(name)}" data-default="${connection.default ? "true" : "false"}">
      <div class="connection-main">
        <div><strong>${esc(name)}</strong>${connection.default ? ` <span class="badge connected">默认</span>` : ""} <span class="tag">${esc(authLabel(connection.authType))}</span> <span class="badge ${validationBadgeClass(validation)}">${esc(validation || "未配置")}</span></div>
        ${profile ? `<div class="small-text">${esc(profile)}</div>` : ""}
        <div class="small-text">${esc(checked)}${connection.enabled === false || !checkError ? "" : ` · ${esc(credentialCheckErrorText(checkError))}`}</div>
      </div>
      ${connection.authType === "no_auth" ? "" : `<div class="row connection-actions">
        ${detail.customMcp || connection.enabled === false ? "" : `<button class="button small" type="button" data-check-connection="${esc(name)}">检查</button>`}
        <button class="button small" type="button" data-edit-connection="${esc(name)}" data-auth-type="${esc(connection.authType)}">编辑凭据</button>
        <button class="button small" type="button" data-edit-name="${esc(name)}">名称/默认</button>
        <button class="button small" type="button" data-toggle-connection="${esc(name)}" data-enabled="${connection.enabled !== false}">${connection.enabled === false ? "启用" : "停用"}</button>
        <button class="button danger small" type="button"${connection.default ? ' id="delete-connection"' : ""} data-delete-connection="${esc(name)}">删除</button>
      </div>`}
    </div>`;
  }).join("")}</div>`;
}

function overviewHtml(detail) {
  const pkg = detail.package;
  const mcp = detail.customMcp;
  const checkError = connectionCheckError(detail);
  const validationLabel = connectionValidationLabel(detail);
  const disabled = mcp?.enabled === false;
  return `
    <div class="panel" id="connection-panel">
      <h3>连接 <span class="small-text">${(detail.connections || []).length ? `(${(detail.connections || []).length})` : ""}</span></h3>
      <p class="panel-sub">同一连接器可配置多个命名连接；连接名称可单独修改。默认连接用于未指定 <code>connectionName</code> 的调用，可在任意连接上设置。停用的连接保留凭据，但不出现在 MCP 接口和动作执行中。凭据不会回显。</p>
      ${connectionRowsHtml(detail)}
      ${disabled ? `<div class="alert warn">服务已禁用，连接仍保留；重新启用后可继续使用。</div>` : ""}
      <div class="row between"><p class="hint">新连接会自动生成名称，可在下方修改；保存已有名称会更新该连接。默认连接停用或删除后，未指定 connectionName 的调用会失败，需要重新选择默认连接。</p><button class="button small" id="new-connection" type="button">新建连接</button></div>
    </div>
    <div class="panel" id="onboarding-panel">
      <h3>接入</h3>
      <p class="panel-sub">按 Provider 声明的方式接入；字段、说明与官方链接来自 Provider 元数据与 setup。${detail.credentialValidation ? "保存凭据前会运行 Provider 校验器。" : "此 Provider 未声明凭据校验器，保存后标记为未验证。"}</p>
      <div id="connection-form"></div>
    </div>
    ${mcp ? `<div class="panel" id="mcp-panel">
      <h3>远端 MCP 服务</h3>
      <p class="panel-sub">使用 OpenConnector 自定义 MCP 服务管理工具发现与调用；不会拉起本地 MCP 进程。</p>
      <dl class="kv"><dt>Endpoint</dt><dd><code>${esc(mcp.endpoint)}</code></dd><dt>传输</dt><dd>${esc(mcp.transport)}</dd><dt>鉴权</dt><dd>${esc(mcp.auth?.type || "none")}</dd><dt>回环访问</dt><dd>${mcp.allowLoopback ? `<span class="badge connected">已许可</span><span class="small-text"> 仅此服务可访问回环网络</span>` : `<span class="badge disabled">未许可</span>`}${mcp.auth?.type === "oauth2" ? `<span class="small-text"> OAuth2 不支持回环访问</span>` : ""}</dd><dt>状态</dt><dd>${mcp.enabled ? "已启用" : "已禁用"}</dd><dt>上次同步</dt><dd>${esc(formatTime(mcp.syncedAt) || "尚未同步")}</dd><dt>工具数</dt><dd>${mcp.actionCount}</dd></dl>
      <div id="mcp-sync-error" class="alert error" ${mcp.syncError ? "" : "hidden"}>${mcp.syncError ? `同步失败：${esc(mcp.syncError)} 已保留上次成功发现的工具，请检查 Endpoint 与凭据后重试。` : ""}</div>
      <div class="row mt"><button class="button" id="sync-mcp">测试并同步工具</button><button class="button" id="rename-mcp">重命名</button>${mcp.auth?.type !== "oauth2" ? `<button class="button" id="toggle-loopback-mcp" type="button">${mcp.allowLoopback ? "撤销回环访问" : "允许回环访问"}</button>` : ""}</div>
      <p class="hint">同步失败时会保留上次成功发现的工具集合并显示错误；可修正后重试。改名只影响本机显示名。</p>
    </div>` : ""}
    ${pkg ? `<div class="panel">
      <h3>Provider 包</h3>
      <p class="panel-sub">包装清单只提供加载元数据；Provider 行为来自 OpenConnector 兼容定义与执行器。</p>
      <dl class="kv">
        <dt>版本</dt><dd>${esc(pkg.version)}</dd>
        <dt>来源</dt><dd>${esc(pkg.source)}</dd>
        <dt>Provider 参考</dt><dd>${esc(pkg.providerReference)}</dd>
        <dt>许可证</dt><dd>${esc(pkg.license)}</dd>
        ${pkg.checksum ? `<dt>包校验和</dt><dd><code>${esc(pkg.checksum)}</code></dd>` : ""}
        <dt>安装时间</dt><dd>${esc(formatTime(pkg.installedAt))}</dd>
      </dl>
    </div>` : ""}
    <div class="panel">
      <h3>鉴权方式</h3>
      <p class="panel-sub">${esc((detail.authTypes || []).join(", ") || "由 Provider 定义")}。Provider 必需 OAuth scope 由 Provider 协议保留。</p>
      <div class="row">${(detail.authMethods || []).map((method) => `<span class="tag">${esc(method.label || authLabel(method.type))}</span>`).join("")}</div>
      ${(detail.authTypes || []).some((type) => type === "oauth2") ? `<p class="hint">OAuth 连接使用本机保存的客户端配置与 Provider 授权页；授权完成前连接保持待配置。</p>` : ""}
    </div>`;
}

function openConnectionNameModal(detail, connection) {
  const isDefault = connection.default === true;
  const modal = openModal(`
    <h2>名称与默认连接</h2>
    <p class="modal-sub">修改连接名称不会影响凭据。默认连接用于未指定 <code>connectionName</code> 的调用。</p>
    <div class="field"><label for="connection-rename-input">连接名称</label><input id="connection-rename-input" class="input" value="${esc(connection.connectionName)}" autocomplete="off"></div>
    <div class="field"><label><input type="checkbox" id="connection-default-input"${isDefault ? " checked disabled" : ""}> 设为该连接器的默认连接</label><p class="help">${isDefault ? "当前已是默认连接。" : "保存后，未指定连接名称的调用将使用此连接。"}</p></div>
    <div id="connection-name-error" class="alert error" hidden></div>
    <div class="modal-actions"><button class="button" data-close type="button">取消</button><button class="button primary" id="save-connection-name" type="button">保存</button></div>
  `);
  $("[data-close]", modal).addEventListener("click", closeModal);
  $("#save-connection-name", modal).addEventListener("click", async () => {
    const button = $("#save-connection-name", modal);
    const input = $("#connection-rename-input", modal);
    const checkbox = $("#connection-default-input", modal);
    const newName = input.value.trim();
    if (!newName) { showError($("#connection-name-error", modal), "请填写连接名称。"); return; }
    const makeDefault = !isDefault && checkbox.checked;
    if (newName === connection.connectionName && !makeDefault) { closeModal(); return; }
    setBusy(button, true, "保存中…");
    showError($("#connection-name-error", modal), "");
    try {
      let targetName = connection.connectionName;
      if (newName !== connection.connectionName) {
        await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, {
          method: "PATCH", body: { connectionName: connection.connectionName, newConnectionName: newName },
        });
        targetName = newName;
      }
      if (makeDefault) {
        await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, {
          method: "PATCH", body: { connectionName: targetName, setDefault: true },
        });
      }
      closeModal();
      toast(newName !== connection.connectionName ? "连接名称已更新。" : "默认连接已更新。", "ok");
      await renderDetail();
    } catch (error) {
      showError($("#connection-name-error", modal), error.message);
      setBusy(button, false);
    }
  });
}

function bindOverview(detail) {
  $("#connection-panel")?.addEventListener("click", async (event) => {
    if (event.target.closest("#new-connection")) {
      state.connectionFormTarget = undefined;
      renderConnectionForm(detail);
      $("#connection-form")?.scrollIntoView({ block: "start" });
      return;
    }
    const checkButton = event.target.closest("[data-check-connection]");
    if (checkButton) {
      const name = checkButton.dataset.checkConnection;
      setBusy(checkButton, true, "检查中…");
      try {
        const result = await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection/check`, { method: "POST", body: { connectionName: name } });
        if (!result.checked) toast("此 Provider 未声明凭据校验器，无法执行检查。", "warn");
        else if (result.ok) toast(`${name} 连接检查通过。`, "ok");
        else toast(`${name} 连接检查失败：${credentialCheckErrorText(result.errorCode)}`, "error");
        await renderDetail();
      } catch (error) {
        toast(error.message || "连接检查失败。", "error");
        setBusy(checkButton, false);
      }
      return;
    }
    const editButton = event.target.closest("[data-edit-connection]");
    if (editButton) {
      state.connectionFormTarget = editButton.dataset.editConnection;
      renderConnectionForm(detail);
      $("#connection-form")?.scrollIntoView({ block: "start" });
      return;
    }
    const nameButton = event.target.closest("[data-edit-name]");
    if (nameButton) {
      const connection = (detail.connections || []).find((item) => item.connectionName === nameButton.dataset.editName);
      if (connection) openConnectionNameModal(detail, connection);
      return;
    }
    const toggleButton = event.target.closest("[data-toggle-connection]");
    if (toggleButton) {
      const name = toggleButton.dataset.toggleConnection;
      const enabled = toggleButton.dataset.enabled !== "true";
      setBusy(toggleButton, true, enabled ? "启用中…" : "停用中…");
      try {
        await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, { method: "PATCH", body: { connectionName: name, enabled } });
        toast(`连接 ${name} 已${enabled ? "启用" : "停用"}。`, "ok");
        await renderDetail();
      } catch (error) {
        toast(error.message || "连接状态更新失败。", "error");
        setBusy(toggleButton, false);
      }
      return;
    }
    const deleteButton = event.target.closest("[data-delete-connection]");
    if (deleteButton) {
      const name = deleteButton.dataset.deleteConnection;
      const ok = await confirmDialog({ title: "删除连接", message: `删除连接 ${name} 后，凭据将从本机移除；远端账号授权不会被撤销。`, confirmLabel: "删除", danger: true });
      if (!ok) return;
      setBusy(deleteButton, true, "删除中…");
      try {
        await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, { method: "DELETE", body: { connectionName: name } });
        toast(`连接 ${name} 已删除。`, "ok");
        await renderDetail();
      } catch (error) {
        toast(error.message || "连接删除失败。", "error");
        setBusy(deleteButton, false);
      }
    }
  });
  $("#sync-mcp")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, "同步中…");
    showError("#mcp-sync-error", "");
    try {
      const result = await api(`/api/connectors/${encodeURIComponent(detail.service)}/test`, { method: "POST", body: {} });
      if (result.syncError) toast(`连接测试失败：${result.syncError}`, "error");
      else toast(`连接测试通过，发现 ${result.actionCount || 0} 个工具。`, "ok");
      await renderDetail();
    } catch (error) {
      toast(error.message, "error");
      setBusy(button, false);
    }
  });
  $("#rename-mcp")?.addEventListener("click", () => openRenameMcpModal(detail));
  $("#toggle-loopback-mcp")?.addEventListener("click", async () => {
    const mcp = detail.customMcp;
    const enabling = !mcp.allowLoopback;
    const ok = await confirmDialog({
      title: enabling ? "允许回环访问" : "撤销回环访问",
      message: enabling
        ? "允许该 MCP 服务访问本机回环地址（127.0.0.1、localhost、::1）。这只会放宽此服务的 SSRF 限制，链路本地、云元数据与其他保留地址仍阻止；仅在你信任该服务时启用。"
        : "撤销后，该服务下一次同步或调用将不能访问本机回环地址。",
      confirmLabel: enabling ? "允许" : "撤销",
      danger: !enabling,
    });
    if (!ok) return;
    try {
      await api(`/api/custom-mcp/${encodeURIComponent(detail.service)}`, {
        method: "PATCH",
        body: { displayName: mcp.displayName, enabled: mcp.enabled !== false, allowLoopback: enabling },
      });
      toast(enabling ? "已允许该 MCP 服务访问回环网络。" : "已撤销该 MCP 服务的回环访问权限。", "ok");
      await renderDetail();
    } catch (error) { toast(error.message || "回环访问权限更新失败。", "error"); }
  });
  renderConnectionForm(detail);
}

async function openRenameMcpModal(detail) {
  const mcp = detail.customMcp;
  const modal = openModal(`
    <h2>重命名远端 MCP 服务</h2>
    <p class="modal-sub">仅修改本机控制台与运行时目录中的显示名称；service 标识保持不变。</p>
    <div class="field"><label for="mcp-rename-input">显示名称 *</label><input id="mcp-rename-input" class="input" value="${esc(mcp.displayName)}" autocomplete="off"></div>
    <div id="mcp-rename-error" class="alert error" hidden></div>
    <div class="modal-actions"><button class="button" data-close>取消</button><button class="button primary" id="save-rename-mcp">保存名称</button></div>
  `);
  $("[data-close]", modal).addEventListener("click", closeModal);
  $("#save-rename-mcp", modal).addEventListener("click", async () => {
    const button = $("#save-rename-mcp", modal);
    const displayName = $("#mcp-rename-input", modal).value.trim();
    if (!displayName) { showError($("#mcp-rename-error", modal), "请填写显示名称。"); return; }
    setBusy(button, true, "保存中…");
    showError($("#mcp-rename-error", modal), "");
    try {
      await api(`/api/custom-mcp/${encodeURIComponent(detail.service)}`, {
        method: "PATCH",
        body: { displayName, enabled: mcp.enabled !== false },
      });
      closeModal();
      toast("服务名称已更新。", "ok");
      await renderDetail();
    } catch (error) {
      showError($("#mcp-rename-error", modal), error.message);
      setBusy(button, false);
    }
  });
}

function renderConnectionForm(detail) {
  const container = $("#connection-form");
  if (!container) return;
  const methods = detail.authMethods || [];
  if (!methods.length) { container.innerHTML = `<p class="small-text">Provider 未声明可用的连接方式。</p>`; return; }
  const target = state.connectionFormTarget
    ? (detail.connections || []).find((connection) => connection.connectionName === state.connectionFormTarget)
    : undefined;
  const targetName = target?.connectionName;
  const initialName = targetName || generatedConnectionName();
  const select = methods.length > 1 ? `<div class="field"><label for="auth-type">连接方式</label><select id="auth-type">${methods.map((auth) => `<option value="${esc(auth.type)}">${esc(auth.label || authLabel(auth.type))}</option>`).join("")}</select></div>` : "";
  container.innerHTML = `${wecomScanHtml(detail)}
    <div class="field"><label for="connection-name">连接名称</label><input id="connection-name" class="input" value="${esc(initialName)}" placeholder="自动生成" autocomplete="off" data-lpignore="true" data-1p-ignore="true"><p class="help">名称为自动生成，可修改；保存后可与凭据分开重命名。</p></div>
    ${select}<div id="auth-fields"></div>`;
  $("#start-wecom-scan")?.addEventListener("click", () => openWecomScanModal());
  const typeSelect = $("#auth-type", container);
  if (typeSelect && target?.authType && [...typeSelect.options].some((option) => option.value === target.authType)) {
    typeSelect.value = target.authType;
  }
  const drawFields = () => {
    const type = typeSelect ? typeSelect.value : methods[0].type;
    const auth = methods.find((item) => item.type === type) || methods[0];
    const isOAuth = type === "oauth2";
    $("#auth-fields").innerHTML = isOAuth ? oauthFormHtml(detail, auth) : credentialFormHtml(detail, auth);
    if (isOAuth) bindOAuthForm(detail, auth);
    else bindCredentialForm(detail, auth);
  };
  typeSelect?.addEventListener("change", drawFields);
  drawFields();
}
function wecomScanHtml(detail) {
  if (detail.service !== "wecom_bot") return "";
  return `<div class="alert warn" id="wecom-scan-panel">
    <strong>扫码连接企业微信机器人</strong>
    <p class="hint" style="margin:5px 0 10px">用企业微信扫描二维码，自动创建并绑定一个 API 模式智能机器人，扫码成功后保存为自定义凭据（Bot ID + Secret）。二维码由企业微信生成并在本地渲染，扫码结果只在服务端读取一次，Secret 不会返回浏览器；也可以切换到「自定义凭据」手动填写 Bot ID 和 Secret。</p>
    <button class="button primary" id="start-wecom-scan" type="button">生成二维码</button>
    <div id="wecom-scan-error" class="alert error" hidden></div>
  </div>`;
}

function credentialFormHtml(detail, auth) {
  const type = auth.type;
  const fields = auth.fields || [];
  const target = state.connectionFormTarget
    ? (detail.connections || []).find((connection) => connection.connectionName === state.connectionFormTarget)
    : undefined;
  const targetValues = target?.publicValues || {};
  const alreadyNoAuth = type === "no_auth" && Boolean(detail.connection?.configured);
  const help = detail.help;
  const mcpHeader = detail.customMcp && detail.customMcp.auth?.type === "headers";
  const lines = [];
  if (help) {
    lines.push(`<div class="alert warn">${help.description ? linkify(help.description) : ""}${help.docsUrl ? `${help.description ? " " : ""}${externalLink(help.docsUrl, "查看官方接入说明 ↗")}` : ""}</div>`);
  }
  if (auth.description) lines.push(`<p class="small-text">${linkify(auth.description)}</p>`);
  if (type === "no_auth") lines.push(`<p class="small-text">${alreadyNoAuth ? "此 Provider 不需要凭据，虚拟连接已启用。" : "此 Provider 不需要凭据；启用后会创建虚拟连接。"}</p>`);
  if (mcpHeader) lines.push(`<p class="hint">此远端 MCP 服务使用请求头鉴权：保存连接后会自动发现工具；如未同步，请回到概览点击「测试并同步工具」。</p>`);
  lines.push(`<p class="hint">${type === "no_auth" ? "" : detail.credentialValidation ? "Provider 声明了凭据校验能力：保存前会测试，失败不会覆盖旧连接。" : "此 Provider 未声明凭据校验器：允许保存，但连接会标记为未验证。"}</p>`);
  const fieldHtml = fields.map((field) => {
    const id = `cred-${field.key}`;
    const full = field.inputType === "textarea" || field.inputType === "json";
    const inputType = field.secret ? "password" : (["text", "url", "email", "number"].includes(field.inputType) ? field.inputType : "text");
    const currentValue = field.secret ? "" : (targetValues[field.key] ?? "");
    const control = full
      ? `<textarea id="${esc(id)}" data-cred="${esc(field.key)}" placeholder="${esc(field.placeholder || "")}" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true">${esc(currentValue)}</textarea>`
      : `<input id="${esc(id)}" class="input" data-cred="${esc(field.key)}" type="${inputType}" value="${esc(currentValue)}" placeholder="${esc(field.placeholder || "")}" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true">`;
    return `<div class="field ${full ? "full" : ""}">
      <label for="${esc(id)}">${esc(field.label)}${field.required ? " *" : ` <span class="small-text">（可选）</span>`}</label>
      ${control}
      ${field.description ? `<p class="help">${linkify(field.description)}</p>` : ""}
      ${field.secret ? `<p class="help">不会回显；更新时留空表示保留原值（如 Provider 支持）。</p>` : ""}
    </div>`;
  }).join("");
  if (alreadyNoAuth) {
    return `${lines.join("")}<div id="connection-error" class="alert error" hidden></div>`;
  }
  return `${lines.join("")}
    ${fields.length ? `<div class="form-grid mt">${fieldHtml}</div>` : ""}
    <div class="row mt"><button class="button primary" id="save-connection">${type === "no_auth" ? "启用连接" : detail.credentialValidation ? "测试并保存" : "保存（未验证）"}</button></div>
    <div id="connection-error" class="alert error" hidden></div>`;
}

function bindCredentialForm(detail, auth) {
  $("#save-connection")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const type = auth.type;
    const fields = auth.fields || [];
    const values = {};
    for (const field of fields) {
      const value = $(`[data-cred="${field.key}"]`)?.value;
      if (value !== undefined && value !== "") values[field.key] = field.inputType === "json" ? value.trim() : value;
    }
    const errorNode = $("#connection-error");
    showError(errorNode, "");
    setBusy(button, true, type === "no_auth" ? "启用中…" : detail.credentialValidation ? "校验中…" : "保存中…");
    try {
      let connectionName = $("#connection-name")?.value.trim();
      if (!connectionName) {
        connectionName = generatedConnectionName();
        const input = $("#connection-name");
        if (input) input.value = connectionName;
      }
      if (type === "no_auth") connectionName = "";
      await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, { method: "PUT", body: { authType: type, values, ...(connectionName ? { connectionName } : {}) } });
      toast(type === "no_auth" ? "无需凭据连接已启用。" : detail.credentialValidation ? "连接已通过校验并保存。" : "连接已保存，当前标记为未验证。", "ok");
      await renderDetail();
    } catch (error) {
      // Keep the old connection and let the user correct the input; never echo secrets.
      showError(errorNode, error.message || "连接保存失败。");
      toast(error.message || "连接保存失败。", "error");
      setBusy(button, false);
    }
  });
}

function oauthFormHtml(detail, auth) {
  const client = detail.oauthClient || {};
  const fields = auth.clientFields || [];
  const clientExtra = client.extra && typeof client.extra === "object" && !Array.isArray(client.extra) ? client.extra : {};
  const redirect = client.expectedRedirectUri || client.redirectUri || `${location.origin}/oauth/callback`;
  const missing = client.missingFields || [];
  const missingLabels = missing.map((key) => {
    const field = fields.find((item) => item.key === key);
    return field?.label ? `${field.label}（${key}）` : key;
  });
  const scopes = auth.scopes || [];
  const requiredScopes = auth.requiredScopes || [];
  const options = auth.authorizationOptions || [];
  const setup = auth.clientSetup;
  const help = detail.help;
  const redirectHref = safeHttpUrl(redirect);
  return `
    <div id="oauth-error" class="alert error" hidden></div>
    ${detail.description ? `<p class="small-text" id="oauth-provider-description">${linkify(detail.description)}</p>` : ""}
    ${help ? `<div class="alert warn">${help.description ? linkify(help.description) : ""}${help.docsUrl ? `${help.description ? " " : ""}${externalLink(help.docsUrl, "查看官方接入说明 ↗")}` : ""}</div>` : ""}
    ${auth.description ? `<p class="small-text">${linkify(auth.description)}</p>` : ""}
    ${setup?.steps?.length ? `<div class="alert warn" id="oauth-client-setup">
      <strong>注册 OAuth 应用</strong>
      <ol class="setup-steps">${setup.steps.map((step) => `<li>${linkify(step)}</li>`).join("")}</ol>
      ${setup.docsUrl ? externalLink(setup.docsUrl, "打开 Provider 应用注册页 ↗") : ""}
    </div>` : ""}
    <div class="alert warn">
      OAuth 连接需要先在 Provider 侧注册本地 OAuth 应用，并登记回调地址 <code id="oauth-redirect">${esc(redirect)}</code>${redirectHref ? "" : "（回调地址需为 http/https）"}。凭据与 OAuth client secret 只保存在本机加密存储中，不会回显。
    </div>
    ${missing.length ? `<div id="oauth-missing" class="alert warn">缺少 OAuth 客户端配置：${esc(missingLabels.join("、") || missing.join("、"))}。请填写并保存后再发起授权。</div>` : ""}
    <div class="form-grid mt">
      ${fields.map((field) => {
        const location = field.location ?? "extra";
        const configuredSecret = client.configured && field.secret;
        // Prefill clientId and non-secret extra fields; secrets are never echoed.
        const prefill = field.key === "clientId"
          ? (client.clientId || "")
          : (!field.secret && location === "extra" ? (clientExtra[field.key] ?? "") : "");
        return `<div class="field"><label for="oauth-${esc(field.key)}">${esc(field.label)}${field.required ? " *" : ` <span class="small-text">（可选）</span>`}</label>
        <input id="oauth-${esc(field.key)}" class="input" data-oauth="${esc(field.key)}" type="${field.secret ? "password" : "text"}" placeholder="${esc(field.placeholder || (configuredSecret ? "留空表示保留已保存的密钥" : ""))}" value="${esc(prefill)}" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true">
        ${field.description ? `<p class="help">${linkify(field.description)}</p>` : ""}</div>`;
      }).join("")}
    </div>
    ${scopes.length || requiredScopes.length ? `<div class="scope-info mt">
      ${scopes.length ? `<p class="small-text">默认 scopes：${scopes.map((scope) => `<code>${esc(scope)}</code>`).join(" ")}</p>` : ""}
      ${requiredScopes.length ? `<p class="small-text">必需 scopes：${requiredScopes.map((scope) => `<code>${esc(scope)}</code>`).join(" ")}（始终保留）</p>` : ""}
      ${auth.supportsScopeSelection === false ? `<p class="hint">此 Provider 不支持在授权时选择自定义 scope。</p>` : ""}
    </div>` : ""}
    ${options.length ? `<fieldset><legend>授权选项（可选）</legend>
      ${options.map((option) => `<label class="checkbox-row"><input type="checkbox" data-auth-option="${esc(option.id)}" ${option.defaultSelected ? "checked" : ""}><strong>${esc(option.label || option.id)}</strong><span class="tag">${esc(option.risk || "standard")}</span><span class="small-text">${linkify(option.description || "")}</span>${option.required ? `<span class="tag">必需</span>` : ""}</label>`).join("")}
    </fieldset>` : ""}
    <div class="row mt">
      <button class="button" id="save-oauth-config">保存 OAuth 客户端配置</button>
      <button class="button primary" id="start-oauth">开始 OAuth 授权</button>
    </div>
    <p class="hint" id="oauth-status">当前配置状态：${client.configured ? `<span class="badge connected">已配置</span>` : `<span class="badge not_configured">未配置</span>`}${client.clientId ? ` · clientId <code>${esc(client.clientId)}</code>` : ""}${client.customClientAvailable === false ? " · 运行时未启用自定义 OAuth 应用，请使用 Provider 侧注册的应用" : ""}</p>`;
}

function bindOAuthForm(detail, auth) {
  const client = detail.oauthClient || {};
  const fields = auth.clientFields || [];
  const missing = client.missingFields || [];
  const missingLabels = missing.map((key) => {
    const field = fields.find((item) => item.key === key);
    return field?.label ? `${field.label}（${key}）` : key;
  });
  const errorNode = () => $("#oauth-error");

  $("#save-oauth-config")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const body = {};
    // The runtime replaces `extra` as a whole: start from saved non-secret extras so
    // fields not edited (or hidden) survive, then overlay the prefilled form values.
    const extra = {};
    for (const [key, value] of Object.entries(client.extra || {})) {
      const field = fields.find((item) => item.key === key);
      if (field && !field.secret && (field.location ?? "extra") === "extra" && typeof value === "string") extra[key] = value;
    }
    for (const field of fields) {
      const value = $(`[data-oauth="${field.key}"]`)?.value.trim() ?? "";
      if (field.key === "clientId") { if (value) body.clientId = value; continue; }
      if (field.key === "clientSecret") { if (value) body.clientSecret = value; continue; }
      const location = field.location ?? "extra";
      if (location === "secretExtra") {
        // Only non-empty secrets are submitted; omitted values keep saved secrets for the same clientId.
        if (value) (body.secretExtra ||= {})[field.key] = value;
      } else if (value) extra[field.key] = value;
      else delete extra[field.key];
    }
    if (Object.keys(extra).length) body.extra = extra;
    if (!body.clientId && client.clientId) body.clientId = client.clientId;
    if (!body.clientId) { showError(errorNode(), "请填写 clientId 后再保存 OAuth 客户端配置。"); return; }
    setBusy(button, true, "保存中…");
    showError(errorNode(), "");
    try {
      await api(`/api/connectors/${encodeURIComponent(detail.service)}/oauth/config`, { method: "PUT", body });
      toast("OAuth 客户端配置已保存。", "ok");
      await renderDetail();
    } catch (error) {
      showError(errorNode(), error.message || "OAuth 客户端配置保存失败。");
      toast(error.message || "OAuth 客户端配置保存失败。", "error");
      setBusy(button, false);
    }
  });

  $("#start-oauth")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    showError(errorNode(), "");
    if (!client.configured || missing.length) {
      const labels = missingLabels.length ? missingLabels.join("、") : "clientId、clientSecret";
      showError(errorNode(), `请先保存 OAuth 客户端配置（缺少：${labels}），再发起授权。`);
      return;
    }
    const optionIds = $$("[data-auth-option]:checked").map((input) => input.dataset.authOption);
    let connectionName = $("#connection-name")?.value.trim();
    if (!connectionName) {
      connectionName = generatedConnectionName();
      const input = $("#connection-name");
      if (input) input.value = connectionName;
    }
    setBusy(button, true, "生成授权链接…");
    try {
      const result = await api(`/api/connectors/${encodeURIComponent(detail.service)}/oauth/start`, {
        method: "POST",
        body: {
          ...(connectionName ? { connectionName } : {}),
          ...(optionIds.length ? { authorizationOptionIds: optionIds } : {}),
        },
      });
      setBusy(button, false);
      openOAuthModal(detail, result, client, connectionName);
    } catch (error) {
      showError(errorNode(), error.message || "OAuth 授权启动失败。");
      toast(error.message || "OAuth 授权启动失败。", "error");
      setBusy(button, false);
    }
  });
}

function openOAuthModal(detail, result, client, connectionName) {
  const targetName = connectionName || "default";
  const authUrl = safeHttpUrl(result.authorizationUrl);
  if (!authUrl) { toast("Provider 返回的授权地址不是有效的 http(s) 地址。", "error"); return; }
  const redirect = client.expectedRedirectUri || `${location.origin}/oauth/callback`;
  const modal = openModal(`
    <h2>OAuth 授权</h2>
    <p class="modal-sub">在 Provider 页面完成授权后回到本页；授权成功会自动检测到连接，也可点击“我已完成授权，刷新连接状态”。</p>
    <div class="alert warn" id="oauth-modal-status">等待完成授权…</div>
    <p><a class="button primary" id="oauth-auth-link" href="${esc(authUrl)}" target="_blank" rel="noopener noreferrer">打开 Provider 授权页面</a> <button class="button" id="copy-oauth-url" type="button">复制授权地址</button></p>
    <p class="hint">如果授权窗口没有打开，请复制下面的地址到浏览器：</p>
    <div class="code-block">${esc(authUrl)}</div>
    <p class="hint">回调地址必须与之前登记的 <code>${esc(redirect)}</code> 一致；授权完成后 Provider 会跳转到本地 /oauth/callback。若 Provider 页面提示授权失败或已过期，请关闭后重新发起授权。</p>
    <div class="modal-actions"><button class="button" id="refresh-oauth">我已完成授权，刷新连接状态</button><button class="button" data-close>关闭</button></div>
  `, { wide: true, onDismiss: () => stop() });
  let finished = false;
  const stop = () => { finished = true; if (timer) clearInterval(timer); timer = undefined; };
  const statusNode = () => $("#oauth-modal-status");
  const setStatus = (message, type = "warn") => {
    const node = statusNode();
    if (!node) return;
    node.textContent = message;
    node.className = `alert ${type}`;
  };
  const checkConnection = async () => {
    if (finished || !$("#refresh-oauth")) return false;
    try {
      const latest = await api(`/api/connectors/${encodeURIComponent(detail.service)}`);
      const target = (latest.connections || []).find((connection) => (connection.connectionName || "default") === targetName)
        || (targetName === "default" ? latest.connection : undefined);
      if (target?.configured && target.authType === "oauth2") {
        stop();
        setStatus("授权成功，连接已建立。", "ok");
        toast("OAuth 授权完成，连接已建立。", "ok");
        await renderDetail();
        return true;
      }
      setStatus("尚未检测到授权完成：请确认已在 Provider 页面完成授权；如授权失败或已过期，请关闭后重新发起授权。", "warn");
      return false;
    } catch (error) {
      setStatus(`刷新连接状态失败：${error.message || "请稍后重试。"}`, "error");
      return false;
    }
  };
  let timer;
  $("[data-close]", modal).addEventListener("click", () => { stop(); closeModal(); });
  $("#copy-oauth-url", modal).addEventListener("click", () => copyText(authUrl, "授权地址已复制。"));
  $("#refresh-oauth", modal).addEventListener("click", async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, "检查授权状态…");
    await checkConnection();
    if ($("#refresh-oauth")) setBusy(button, false);
  });
  timer = setInterval(async () => {
    if (!$("#refresh-oauth")) { stop(); return; }
    await checkConnection();
  }, 3000);
}

function openWecomScanModal() {
  const start = async () => {
    let scan;
    try {
      let connectionName = $("#connection-name")?.value.trim();
      if (!connectionName) {
        connectionName = generatedConnectionName();
        const input = $("#connection-name");
        if (input) input.value = connectionName;
      }
      scan = await api("/api/connectors/wecom_bot/scan", { method: "POST", body: { connectionName } });
    } catch (error) {
      showError("#wecom-scan-error", `生成二维码失败：${error.message || "请稍后重试。"} 你仍可切换到「自定义凭据」手动填写 Bot ID 和 Secret。`);
      toast(error.message || "生成二维码失败。", "error");
      return;
    }
    showError("#wecom-scan-error", "");
    openWecomScanDialog(scan, start);
  };
  start();
}

function openWecomScanDialog(scan, regenerate) {
  const modal = openModal(`
    <h2>扫码连接企业微信机器人</h2>
    <p class="modal-sub">使用企业微信扫描二维码，在手机端创建并绑定一个 API 模式智能机器人。扫码成功后会自动保存连接，Secret 不会显示在浏览器中。</p>
    <img id="wecom-scan-qr" src="${esc(scan.qrImage)}" alt="企业微信机器人扫码二维码" style="display:block;width:280px;height:280px;margin:14px auto;border:1px solid var(--line);border-radius:12px;background:#fff">
    <p class="hint" style="text-align:center">有效期至 ${esc(formatTime(scan.expiresAt))}（5 分钟内有效）；二维码过期后请重新生成。</p>
    <p id="wecom-scan-status" class="small-text" style="text-align:center">等待扫码并在企业微信中确认…</p>
    <p class="hint" style="text-align:center"><a href="${esc(scan.pageUrl)}" target="_blank" rel="noopener noreferrer">在浏览器中打开扫码页面</a></p>
    <p class="hint">如果扫码结果无人读取、二维码过期或保存失败，企业微信中可能已经创建了机器人；请在企业微信管理端找到它，再手动填写 Bot ID 和 Secret。Secret 只在服务端读取一次，不会返回浏览器。</p>
    <div class="modal-actions"><button class="button" id="wecom-scan-manual" type="button">改为手动填写</button><button class="button primary" id="wecom-scan-regenerate" type="button" hidden>重新生成二维码</button><button class="button" data-close type="button">取消</button></div>
  `, { onDismiss: () => cleanup() });
  const status = $("#wecom-scan-status", modal);
  const regenerateButton = $("#wecom-scan-regenerate", modal);
  const manualButton = $("#wecom-scan-manual", modal);
  let timer;
  let done = false;
  const cleanup = () => { done = true; if (timer) clearInterval(timer); timer = undefined; };
  const showFallback = () => { regenerateButton.hidden = false; manualButton.hidden = false; };
  $("[data-close]", modal).addEventListener("click", () => { cleanup(); closeModal(); });
  manualButton.addEventListener("click", () => {
    cleanup();
    closeModal();
    const select = $("#auth-type");
    if (select && [...select.options].some((option) => option.value === "custom_credential")) {
      select.value = "custom_credential";
      select.dispatchEvent(new Event("change"));
    }
    $("#connection-form")?.scrollIntoView({ block: "start" });
    toast("已切换到手动填写 Bot ID 和 Secret。", "ok");
    setTimeout(() => $("#cred-botId")?.focus(), 50);
  });
  regenerateButton.addEventListener("click", () => { cleanup(); closeModal(); regenerate(); });
  const check = async () => {
    if (done || !$("#wecom-scan-qr")) { cleanup(); return; }
    try {
      const result = await api(`/api/connectors/wecom_bot/scan/${encodeURIComponent(scan.scanId)}`);
      if (done) return;
      if (result.status === "completed") {
        cleanup();
        closeModal();
        toast("已通过扫码连接企业微信机器人。", "ok");
        await renderDetail();
        return;
      }
      if (result.status === "failed") {
        cleanup();
        status.textContent = result.message || "扫码连接失败，请手动填写 Bot ID 和 Secret。";
        status.className = "form-error";
        showFallback();
        return;
      }
      if (result.status === "expired") {
        cleanup();
        status.textContent = "二维码已过期，请重新生成二维码，或改为手动填写 Bot ID 和 Secret。";
        status.className = "form-error";
        showFallback();
        return;
      }
      status.textContent = "等待扫码并在企业微信中确认…";
    } catch (error) {
      if (done) return;
      status.textContent = "查询扫码状态失败，稍后重试。";
    }
  };
  check();
  timer = setInterval(check, 2000);
}

async function runSimple(path, label, method = "POST") {
  try {
    await api(path, { method, body: method === "DELETE" ? undefined : {} });
    toast(`${label}成功。`, "ok");
    await route();
  } catch (error) { toast(error.message, "error"); }
}

async function uninstallPackage(service) {
  const ok = await confirmDialog({ title: "卸载 Provider 包", message: "卸载会移除本机 Provider 包并删除它的本地连接。该操作不影响远端账号。", confirmLabel: "卸载", danger: true });
  if (!ok) return;
  try {
    await api(`/api/packages/${encodeURIComponent(service)}`, { method: "DELETE" });
    toast("Provider 包已卸载。", "ok");
    state.detailService = undefined;
    state.query = "";
    state.filter = "all";
    state.listHash = "#/connectors";
    location.hash = "#/connectors";
  } catch (error) { toast(error.message, "error"); }
}

async function deleteMcpService(service) {
  const ok = await confirmDialog({ title: "删除远端 MCP 服务", message: "服务删除后其工具与本地连接都会移除。", confirmLabel: "删除", danger: true });
  if (!ok) return;
  try {
    await api(`/api/mcp-services/${encodeURIComponent(service)}`, { method: "DELETE" });
    toast("远端 MCP 服务已删除。", "ok");
    state.detailService = undefined;
    state.query = "";
    state.filter = "all";
    state.listHash = "#/connectors";
    location.hash = "#/connectors";
  } catch (error) { toast(error.message, "error"); }
}

async function renderActionsTab(detail) {
  $("#detail-body").innerHTML = `
    <div class="panel">
      <div class="row between"><div><h3>动作</h3><p class="panel-sub">只展示摘要。调试会通过真实执行路径（POST /v1/actions/:actionId），指南来自 /api/actions/:actionId/agent.md（与 MCP 同源）。</p></div><div class="search-input"><input id="action-search" class="input" aria-label="搜索动作" placeholder="搜索动作名称或描述"></div></div>
      <div id="action-error" class="alert error" hidden></div>
      <div id="action-list" class="action-list"></div>
    </div>`;
  const draw = () => {
    const needle = ($("#action-search")?.value || "").trim().toLowerCase();
    const all = detail.actions || [];
    const actions = all.filter((action) => !needle || (action.name || "").toLowerCase().includes(needle) || (action.description || "").toLowerCase().includes(needle));
    if (!actions.length) {
      let message = "没有匹配的动作。";
      if (!all.length) {
        if (detail.customMcp) {
          message = detail.customMcp.enabled === false
            ? "服务已禁用：启用服务后可查看与调试动作。"
            : "还没有可用动作：请先完成连接并回到概览点击「测试并同步工具」。";
        } else if (detail.connection?.configured) {
          message = "该连接器还没有可用动作。";
        } else {
          message = "该连接器还没有可用动作：请先完成接入。";
        }
      }
      $("#action-list").innerHTML = `<div class="empty">${esc(message)}</div>`;
      return;
    }
    $("#action-list").innerHTML = actions.map((action) => `
      <div class="action-row">
        <div class="action-main"><div class="action-name">${esc(action.name)}</div><div class="action-desc">${esc(action.description || "")}</div></div>
        <span class="badge ${action.operationType === "read" ? "neutral" : action.operationType === "write" ? "blue" : "red"}">${esc(action.operationType || "action")}</span>
        <button class="button small" data-debug="${esc(action.id)}">调试</button>
      </div>`).join("");
    $$("#action-list [data-debug]").forEach((button) => button.addEventListener("click", () => openActionDebug(button.dataset.debug)));
  };
  $("#action-search")?.addEventListener("input", () => { showError("#action-error", ""); draw(); });
  draw();
}

function exampleValue(schema, key = "") {
  if (!schema || typeof schema !== "object") return "value";
  if (schema.const !== undefined) return schema.const;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum?.length) return schema.enum[0];
  if (schema.anyOf?.length) return exampleValue(schema.anyOf[0], key);
  if (schema.oneOf?.length) return exampleValue(schema.oneOf[0], key);
  if (schema.type === "object" || schema.properties) {
    const out = {};
    const required = schema.required || [];
    const props = schema.properties || {};
    for (const [name, prop] of Object.entries(props)) {
      if (required.includes(name)) out[name] = exampleValue(prop, name);
    }
    return out;
  }
  if (schema.type === "array") return [exampleValue(schema.items || {}, key)];
  if (schema.type === "integer" || schema.type === "number") return 1;
  if (schema.type === "boolean") return true;
  if (schema.type === "null") return null;
  if (/id$/i.test(key)) return "123";
  if (/url|uri/i.test(key)) return "https://example.com";
  return "value";
}

async function openActionDebug(actionId) {
  let manifest;
  try { manifest = await api(`/api/actions/${encodeURIComponent(actionId)}`); }
  catch (error) {
    showError("#action-error", `加载动作失败：${error.message || "未知动作或运行时不可用。"}`);
    toast(error.message || "加载动作失败。", "error");
    return;
  }
  const example = exampleValue(manifest.inputSchema || { type: "object", properties: {} });
  const modal = openModal(`
    <h2>${esc(manifest.id)}</h2>
    <p class="modal-sub">${esc(manifest.description || "")}</p>
    <div class="row"><span class="tag">${esc(manifest.operationType || "action")}</span>${(manifest.requiredScopes || []).map((scope) => `<span class="tag">scope: ${esc(scope)}</span>`).join("")}</div>
    <div class="field"><label for="action-input">输入 JSON（按输入 schema）</label><textarea id="action-input" spellcheck="false">${esc(JSON.stringify(example, null, 2))}</textarea></div>
    <div class="row mt"><button class="button small" id="reset-example" type="button">重置为示例</button><span class="small-text">执行走真实链路 POST /v1/actions/:actionId；失败会返回脱敏错误与 details。</span></div>
    <details class="mt"><summary class="small-text">输入 schema</summary><pre class="schema" id="action-input-schema">${esc(JSON.stringify(manifest.inputSchema || {}, null, 2))}</pre></details>
    <details class="mt"><summary class="small-text">输出 schema</summary><pre class="schema" id="action-output-schema">${esc(JSON.stringify(manifest.outputSchema || {}, null, 2))}</pre></details>
    <div class="row mt"><button class="button primary" id="run-action">执行动作</button><button class="button" id="open-guide">查看动作指南</button></div>
    <div id="action-feedback" class="alert" hidden></div>
    <div id="guide-error" class="alert error" hidden></div>
    <div id="action-result" class="mt" hidden><label class="field-label">执行结果</label><pre class="code-block" id="action-output"></pre></div>
  `, { wide: true });
  const inputNode = $("#action-input", modal);
  $("#reset-example", modal).addEventListener("click", () => { inputNode.value = JSON.stringify(example, null, 2); });
  $("#run-action", modal).addEventListener("click", async () => {
    let input;
    try { input = JSON.parse(inputNode.value || "{}"); }
    catch {
      showError($("#action-feedback", modal), "输入不是合法的 JSON，请修正后再执行。");
      $("#action-feedback", modal).className = "alert error";
      return;
    }
    const button = $("#run-action", modal);
    const output = $("#action-output", modal);
    const resultBox = $("#action-result", modal);
    const feedback = $("#action-feedback", modal);
    feedback.hidden = true;
    resultBox.hidden = false;
    output.textContent = "执行中…";
    setBusy(button, true, "执行中…");
    try {
      const result = await api(`/v1/actions/${encodeURIComponent(actionId)}`, { method: "POST", body: { input } });
      output.textContent = JSON.stringify(result, null, 2);
      feedback.textContent = "执行成功。";
      feedback.className = "alert ok";
      feedback.hidden = false;
      toast("动作执行完成。", "ok");
    } catch (error) {
      const failure = { error: { code: error.code, message: error.message, status: error.status } };
      if (error.details !== undefined) failure.error.data = error.details;
      output.textContent = JSON.stringify(failure, null, 2);
      feedback.textContent = `执行失败：${error.message || "请检查输入与连接。"}${error.code ? `（${error.code}）` : ""}`;
      feedback.className = "alert error";
      feedback.hidden = false;
      toast(error.message || "动作执行失败。", "error");
    } finally {
      setBusy(button, false);
    }
  });
  $("#open-guide", modal).addEventListener("click", async () => {
    showError($("#guide-error", modal), "");
    try {
      const markdown = await apiText(`/api/actions/${encodeURIComponent(actionId)}/agent.md`);
      const guideModal = openModal(`<h2>${esc(actionId)} 动作指南</h2><p class="modal-sub">来自 /api/actions/${esc(actionId)}/agent.md，与 MCP get_action_guide 同源。</p><pre class="code-block" id="guide-markdown">${esc(markdown)}</pre><div class="modal-actions"><button class="button" data-close>关闭</button></div>`, { wide: true });
      $("[data-close]", guideModal).addEventListener("click", closeModal);
    } catch (error) {
      showError($("#guide-error", modal), `加载动作指南失败：${error.message || "请稍后重试。"}`);
      toast(error.message || "加载动作指南失败。", "error");
    }
  });
}

async function renderLogsTab(detail) {
  const data = await api("/api/logs?limit=300");
  const entries = (data.entries || []).filter((entry) => !entry.service || entry.service === detail.service).slice(-80);
  $("#detail-body").innerHTML = `<div class="panel"><div class="row between"><div><h3>最小运行日志</h3><p class="panel-sub">只保留脱敏后的最小排障信息；不保存请求/响应正文或 runs。</p></div><button class="button small" id="refresh-logs">刷新</button></div>
    <div class="log-shell logs">${entries.length ? entries.map(logHtml).join("") : `<div class="empty">暂无日志。</div>`}</div></div>`;
  $("#refresh-logs")?.addEventListener("click", () => renderLogsTab(detail));
}

function logHtml(entry) {
  const { time, level, event, ...rest } = entry;
  return `<div class="log-line"><span class="log-time">${esc(formatTime(time))}</span><span class="log-level ${esc(level)}">${esc(level)}</span><span class="log-event">${esc(event)}</span>${esc(JSON.stringify(rest))}</div>`;
}

function packageVersionLabel(packageInfo) {
  if (!packageInfo?.version) return "";
  if (packageInfo.updateAvailable && packageInfo.bundledVersion) {
    return `v${packageInfo.version} → v${packageInfo.bundledVersion}`;
  }
  return `v${packageInfo.version}`;
}

function reinstallButtonHtml(packageInfo) {
  return packageInfo?.bundledVersion ? `<button class="button" id="reinstall-package" type="button">重新安装</button>` : "";
}

async function reinstallBundledPackage(service, { confirm = true } = {}) {
  if (confirm) {
    const ok = await confirmDialog({
      title: "重新安装 Provider 包",
      message: "将用当前随包版本覆盖本机包文件；本地连接与凭据保留。",
      confirmLabel: "重新安装",
    });
    if (!ok) return false;
  }
  try {
    await api("/api/packages/install", { method: "POST", body: { service } });
    toast("Provider 包已重新安装。", "ok");
    return true;
  } catch (error) {
    toast(error.message, "error");
    return false;
  }
}

function bindReinstallButton(service) {
  $("#reinstall-package")?.addEventListener("click", async () => {
    if (await reinstallBundledPackage(service)) await route();
  });
}

async function openPackageModal() {
  let packages;
  try { packages = await api("/api/packages"); }
  catch (error) { toast(error.message, "error"); return; }
  const installedByService = new Map((packages.installed || []).map((item) => [item.service, item]));
  const modal = openModal(`
    <h2>安装 Provider 包</h2>
    <p class="modal-sub">人工分发：从本机目录、zip 或仓库内置的可选包安装。安装第三方 Provider 代码即表示信任其来源。</p>
    <h3 class="small-text">内置可选包</h3>
    <p class="help">已安装的包可点「重新安装」，用当前随包版本覆盖本机包文件；本地连接与凭据保留。</p>
    <div class="package-grid mt">${(packages.available || []).map((item) => {
      const installed = installedByService.get(item.service);
      const exportable = !installed && !item.builtinService && item.entry;
      const versionText = installed
        ? `已安装 v${esc(installed.version)}${installed.updateAvailable ? ` · 随包 v${esc(item.version)} 可更新` : ""}`
        : `v${esc(item.version)}`;
      return `<div class="package-row"><div><strong>${esc(item.displayName)}</strong><div class="meta">${esc(item.service)} · ${versionText}</div></div>
      ${installed ? `<div class="row package-row-actions"><span class="badge connected">已安装</span><button class="button small" type="button" data-reinstall-bundled="${esc(item.service)}">重新安装</button></div>` : `<div class="row package-row-actions"><button class="button small primary" data-bundled="${esc(item.service)}">安装</button>${exportable ? `<button class="button small" type="button" data-export-bundled="${esc(item.service)}">导出</button>` : ""}</div>`}</div>`;
    }).join("")}</div>
    <div class="divider"></div>
    <div class="field"><label for="package-path">本地目录路径</label><input id="package-path" class="input" placeholder="/path/to/provider-package" autocomplete="off"><p class="help">目录必须包含 connector.json 与 OpenConnector 兼容入口。</p></div>
    <div class="field"><label for="package-file">或上传 zip</label><input id="package-file" class="input" type="file" accept=".zip,application/zip"></div>
    <div class="modal-actions"><button class="button" data-close>取消</button><button class="button primary" id="install-path" disabled>从目录安装</button><button class="button primary" id="install-zip" disabled>上传 zip</button></div>
  `, { wide: true });
  $("[data-close]", modal).addEventListener("click", closeModal);
  const pathInput = $("#package-path", modal);
  const fileInput = $("#package-file", modal);
  pathInput.addEventListener("input", () => { $("#install-path", modal).disabled = !pathInput.value.trim(); });
  fileInput.addEventListener("change", () => { $("#install-zip", modal).disabled = !fileInput.files?.length; });
  $$("[data-bundled]", modal).forEach((button) => button.addEventListener("click", async () => {
    try {
      await api("/api/packages/install", { method: "POST", body: { service: button.dataset.bundled } });
      closeModal(); toast("Provider 包已安装。", "ok"); await renderConnectors(); await openConnectorAfterInstall(button.dataset.bundled);
    } catch (error) { toast(error.message, "error"); }
  }));
  $$("[data-reinstall-bundled]", modal).forEach((button) => button.addEventListener("click", async () => {
    if (await reinstallBundledPackage(button.dataset.reinstallBundled, { confirm: false })) {
      closeModal();
      await openConnectorAfterInstall(button.dataset.reinstallBundled);
    }
  }));
  $$("[data-export-bundled]", modal).forEach((button) => button.addEventListener("click", (event) => {
    exportProviderPackage(button.dataset.exportBundled, "bundled", event.currentTarget);
  }));
  $("#install-path", modal).addEventListener("click", async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, "安装中…");
    try {
      const result = await api("/api/packages/install", { method: "POST", body: { path: pathInput.value.trim() } });
      closeModal(); toast("Provider 包已安装。", "ok"); await openConnectorAfterInstall(result.builtinService || result.service);
    } catch (error) { toast(error.message, "error"); setBusy(button, false); }
  });
  $("#install-zip", modal).addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const form = new FormData();
    form.append("file", fileInput.files[0]);
    setBusy(button, true, "安装中…");
    try {
      const result = await api("/api/packages/install", { method: "POST", formData: form });
      closeModal(); toast("Provider 包已安装。", "ok"); await openConnectorAfterInstall(result.builtinService || result.service);
    } catch (error) { toast(error.message, "error"); setBusy(button, false); }
  });
}

async function openConnectorAfterInstall(service) {
  state.service = service;
  state.detailService = undefined;
  state.detailTab = "overview";
  history.replaceState(null, "", `#/connectors/${encodeURIComponent(service)}`);
  await route();
}

function mcpOAuthFieldsHtml() {
  return `<div id="mcp-oauth-section" hidden>
    <fieldset><legend>OAuth 客户端配置（可选；手动端点时必填 clientId）</legend>
      <div class="form-grid">
        <div class="field"><label for="mcp-oauth-clientId">Client ID</label><input id="mcp-oauth-clientId" class="input" autocomplete="off"></div>
        <div class="field"><label for="mcp-oauth-clientSecret">Client Secret</label><input id="mcp-oauth-clientSecret" class="input" type="password" autocomplete="off"></div>
        <div class="field full"><label for="mcp-oauth-authorizationUrl">Authorization URL</label><input id="mcp-oauth-authorizationUrl" class="input" placeholder="https://auth.example.com/authorize" autocomplete="off"></div>
        <div class="field"><label for="mcp-oauth-tokenUrl">Token URL</label><input id="mcp-oauth-tokenUrl" class="input" placeholder="https://auth.example.com/token" autocomplete="off"></div>
        <div class="field"><label for="mcp-oauth-issuer">Issuer</label><input id="mcp-oauth-issuer" class="input" placeholder="https://auth.example.com" autocomplete="off"></div>
        <div class="field"><label for="mcp-oauth-scopes">Scopes（空格或逗号分隔）</label><input id="mcp-oauth-scopes" class="input" placeholder="read" autocomplete="off"></div>
        <div class="field"><label for="mcp-oauth-method">Token 认证方式</label><select id="mcp-oauth-method"><option value="none">none</option><option value="client_secret_post">client_secret_post</option><option value="client_secret_basic">client_secret_basic</option></select></div>
      </div>
      <p class="help">留空 Authorization URL / Token URL / Issuer 时，将在创建时向 MCP 端点自动发现 OAuth 元数据并动态注册客户端；三者都填写时使用手动 OAuth 端点（至少需要 clientId）。</p>
    </fieldset>
  </div>`;
}

function splitMcpHeaderValue(value) {
  const text = value == null ? "" : String(value);
  const match = /^((?:Bearer|Basic|Token|Digest)\s+)(.+)$/i.exec(text);
  if (!match) return { prefix: "", value: text };
  return { prefix: match[1], value: match[2] };
}

function mcpServiceIdFromName(name) {
  return String(name ?? "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100);
}

function parseMcpJsonServer(name, raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("服务器配置必须是对象。");
  const declared = typeof raw.transport === "string" && raw.transport.trim()
    ? raw.transport.trim()
    : (typeof raw.type === "string" ? raw.type.trim() : "");
  const command = typeof raw.command === "string" ? raw.command.trim() : "";
  if (declared.toLowerCase() === "stdio" || (!declared && command)) {
    throw new Error("不支持本地 stdio，仅支持 Streamable HTTP / SSE。");
  }
  const endpoint = [raw.url, raw.serverUrl, raw.endpoint].find((value) => typeof value === "string" && value.trim());
  if (!endpoint) throw new Error("缺少 url。");
  let parsed;
  try { parsed = new URL(endpoint.trim()); }
  catch { throw new Error("url 不是有效的 HTTP(S) 地址。"); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("url 必须是 http(s) 地址。");
  const headerInput = raw.headers === undefined ? {} : raw.headers;
  if (!headerInput || typeof headerInput !== "object" || Array.isArray(headerInput)) throw new Error("headers 必须是对象。");
  const headers = Object.entries(headerInput).map(([headerName, headerValue]) => {
    const key = String(headerName).trim();
    if (!key) throw new Error("请求头名称不能为空。");
    const { prefix, value } = splitMcpHeaderValue(headerValue);
    return { name: key, prefix, value };
  });
  return {
    name,
    service: mcpServiceIdFromName(name),
    endpoint: endpoint.trim(),
    transport: declared.toLowerCase() === "sse" ? "sse" : "streamable_http",
    authType: headers.length ? "headers" : "none",
    headers,
  };
}

function parseMcpJsonConfig(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("JSON 解析失败，请检查格式。"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("JSON 内容为空或格式不正确。");
  let entries;
  const wrapper = data.mcpServers ?? data.servers;
  if (wrapper !== undefined) {
    if (!wrapper || typeof wrapper !== "object" || Array.isArray(wrapper)) throw new Error("mcpServers 必须是对象。");
    entries = Object.entries(wrapper).map(([name, raw]) => ({ name: String(name).trim() || "MCP 服务", raw }));
  } else if (typeof data.url === "string" || typeof data.serverUrl === "string" || typeof data.endpoint === "string" || typeof data.command === "string") {
    const name = typeof data.name === "string" && data.name.trim()
      ? data.name.trim()
      : (typeof data.displayName === "string" && data.displayName.trim() ? data.displayName.trim() : "MCP 服务");
    entries = [{ name, raw: data }];
  } else {
    throw new Error("JSON 里没有 mcpServers 对象。");
  }
  if (!entries.length) throw new Error("mcpServers 为空。");
  const servers = [];
  const errors = [];
  for (const entry of entries) {
    try { servers.push(parseMcpJsonServer(entry.name, entry.raw)); }
    catch (error) { errors.push({ name: entry.name, message: error.message }); }
  }
  return { servers, errors };
}

function isLoopbackEndpoint(value) {
  try {
    const host = new URL(value).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "::1" || host === "localhost" || host === "localhost.localdomain"
      || host.endsWith(".localhost") || host.endsWith(".localdomain")
      || /^127(?:\.\d{1,3}){3}$/.test(host);
  } catch { return false; }
}

async function openAddMcpModal() {
  const modal = openModal(`
    <h2>添加远端 MCP 服务</h2>
    <p class="modal-sub">使用 OpenConnector 自定义 MCP 服务接入 Streamable HTTP / SSE 远端服务。不支持本地 stdio。</p>
    <div class="tabs" id="mcp-add-tabs">
      <button class="tab active" type="button" data-mcp-tab="form">手动填写</button>
      <button class="tab" type="button" data-mcp-tab="json">粘贴 JSON</button>
    </div>
    <div id="mcp-form-panel">
      <div id="mcp-import-note" class="alert warn" hidden></div>
      <div class="form-grid">
        <div class="field"><label for="mcp-name">显示名称 *</label><input id="mcp-name" class="input" placeholder="Team inventory" autocomplete="off"></div>
        <div class="field"><label for="mcp-service">service（可选）</label><input id="mcp-service" class="input" placeholder="team_inventory" autocomplete="off"></div>
        <div class="field full"><label for="mcp-endpoint">MCP Endpoint URL *</label><input id="mcp-endpoint" class="input" placeholder="https://inventory.example.com/mcp" autocomplete="off"></div>
        <div class="field"><label for="mcp-transport">传输</label><select id="mcp-transport"><option value="streamable_http">Streamable HTTP</option><option value="sse">SSE</option></select></div>
        <div class="field"><label for="mcp-auth">鉴权</label><select id="mcp-auth"><option value="none">无需认证</option><option value="headers">API Key / Headers</option><option value="oauth2">OAuth</option></select></div>
        <div class="field full"><label class="checkbox-row" for="mcp-allow-loopback"><input id="mcp-allow-loopback" type="checkbox"><strong>允许访问本机回环网络（仅此服务）</strong></label><p class="help">仅 no-auth / headers 支持；OAuth2 不支持回环。授权后允许 127.0.0.0/8、::1、localhost 等回环目标，link-local、云元数据、multicast 与其他保留地址仍阻止。</p></div>
      </div>
      <div id="header-section" hidden><fieldset><legend>请求头</legend><div id="header-rows"></div><button class="button small mt" id="add-header" type="button">添加请求头</button><p class="help">名称与前缀写入服务定义；值作为本地连接凭据保存，不会回显。全部值留空时可在连接器详情中补充。</p></fieldset></div>
      ${mcpOAuthFieldsHtml()}
      <div id="mcp-error" class="alert error" hidden></div>
    </div>
    <div id="mcp-json-panel" hidden>
      <textarea id="mcp-json" class="input mt" rows="8" placeholder='{"mcpServers":{"example":{"url":"https://example.com/mcp","headers":{"Authorization":"Bearer <token>"}}}}'></textarea>
      <p class="help">支持 <code>mcpServers</code>/<code>servers</code> 批量配置或单个服务器对象；识别 <code>url</code>/<code>serverUrl</code>/<code>endpoint</code>、<code>headers</code> 与 <code>type</code>/<code>transport</code>（含 sse）。不支持本地 stdio。</p>
      <div class="field" id="mcp-json-server-row" hidden><label for="mcp-json-server">选择 JSON 中的服务器</label><select id="mcp-json-server"></select></div>
      <div class="row"><button class="button primary" id="parse-mcp-json" type="button" disabled>解析并填充到表单</button></div>
      <div id="mcp-json-error" class="alert error" hidden></div>
    </div>
    <div class="modal-actions"><button class="button" data-close>取消</button><button class="button primary" id="create-mcp">添加服务</button></div>
  `, { wide: true });
  let headers = [{ name: "Authorization", prefix: "Bearer ", value: "" }];
  let jsonServers = [];
  const setTab = (tab) => {
    $$("[data-mcp-tab]", modal).forEach((button) => button.classList.toggle("active", button.dataset.mcpTab === tab));
    $("#mcp-form-panel", modal).hidden = tab !== "form";
    $("#mcp-json-panel", modal).hidden = tab !== "json";
  };
  const drawHeaders = () => {
    $("#header-rows", modal).innerHTML = headers.map((header, index) => `<div class="row mt" data-header-row="${index}"><input class="input" data-header-name placeholder="Header 名称" value="${esc(header.name)}" style="flex:1"><input class="input" data-header-prefix placeholder="前缀（可空）" value="${esc(header.prefix)}" style="flex:1"><input class="input" data-header-value type="password" placeholder="值（可空）" value="${esc(header.value)}" style="flex:1"><button class="button small ghost" data-remove-header="${index}" type="button">移除</button></div>`).join("");
    $$("[data-remove-header]", modal).forEach((button) => button.addEventListener("click", () => { headers.splice(Number(button.dataset.removeHeader), 1); drawHeaders(); }));
    $$("[data-header-name]", modal).forEach((input) => input.addEventListener("input", () => { headers[Number(input.closest("[data-header-row]").dataset.headerRow)].name = input.value; }));
    $$("[data-header-prefix]", modal).forEach((input) => input.addEventListener("input", () => { headers[Number(input.closest("[data-header-row]").dataset.headerRow)].prefix = input.value; }));
    $$("[data-header-value]", modal).forEach((input) => input.addEventListener("input", () => { headers[Number(input.closest("[data-header-row]").dataset.headerRow)].value = input.value; }));
  };
  const allowLoopbackInput = $("#mcp-allow-loopback", modal);
  const syncAuthSections = () => {
    const type = $("#mcp-auth", modal).value;
    $("#header-section", modal).hidden = type !== "headers";
    $("#mcp-oauth-section", modal).hidden = type !== "oauth2";
    allowLoopbackInput.disabled = type === "oauth2";
    if (type === "oauth2") allowLoopbackInput.checked = false;
  };
  const fillFormFromJson = (server) => {
    $("#mcp-name", modal).value = server.name;
    $("#mcp-service", modal).value = server.service;
    $("#mcp-endpoint", modal).value = server.endpoint;
    $("#mcp-transport", modal).value = server.transport;
    $("#mcp-auth", modal).value = server.authType;
    headers = server.headers.length
      ? server.headers.map((header) => ({ name: header.name, prefix: header.prefix, value: header.value }))
      : [{ name: "Authorization", prefix: "Bearer ", value: "" }];
    drawHeaders();
    syncAuthSections();
  };
  $("#mcp-auth", modal).addEventListener("change", syncAuthSections);
  $("#add-header", modal).addEventListener("click", () => { headers.push({ name: "", prefix: "", value: "" }); drawHeaders(); });
  drawHeaders();
  syncAuthSections();
  $$("[data-mcp-tab]", modal).forEach((button) => button.addEventListener("click", () => setTab(button.dataset.mcpTab)));
  const jsonInput = $("#mcp-json", modal);
  const parseJsonButton = $("#parse-mcp-json", modal);
  jsonInput.addEventListener("input", () => { parseJsonButton.disabled = !jsonInput.value.trim(); });
  $("#mcp-json-server", modal).addEventListener("change", (event) => {
    const server = jsonServers[Number(event.currentTarget.value)];
    if (!server) return;
    fillFormFromJson(server);
    setTab("form");
  });
  parseJsonButton.addEventListener("click", () => {
    const errorNode = $("#mcp-json-error", modal);
    showError(errorNode, "");
    let parsed;
    try { parsed = parseMcpJsonConfig(jsonInput.value.trim()); }
    catch (error) { showError(errorNode, error.message || "JSON 解析失败。"); return; }
    const errorText = parsed.errors.map((entry) => `${entry.name}：${entry.message}`).join("；");
    if (!parsed.servers.length) {
      showError(errorNode, errorText || "没有可用的远端 MCP 服务器。");
      return;
    }
    jsonServers = parsed.servers;
    const serverSelect = $("#mcp-json-server", modal);
    if (jsonServers.length > 1) {
      serverSelect.innerHTML = jsonServers.map((server, index) => `<option value="${index}">${esc(server.name)}</option>`).join("");
      $("#mcp-json-server-row", modal).hidden = false;
    } else {
      serverSelect.innerHTML = "";
      $("#mcp-json-server-row", modal).hidden = true;
    }
    const notes = [];
    if (errorText) notes.push(`已跳过：${errorText}`);
    if (jsonServers.length > 1) notes.push(`JSON 含 ${jsonServers.length} 个服务器，已填充「${jsonServers[0].name}」；可在「粘贴 JSON」页切换。`);
    if (isLoopbackEndpoint(jsonServers[0].endpoint)) notes.push("端点指向本机回环地址；需手动勾选「允许访问本机回环网络（仅此服务）」后才能添加。");
    const note = $("#mcp-import-note", modal);
    note.hidden = notes.length === 0;
    note.textContent = notes.join(" ");
    fillFormFromJson(jsonServers[0]);
    setTab("form");
  });
  $("[data-close]", modal).addEventListener("click", closeModal);
  $("#create-mcp", modal).addEventListener("click", async () => {
    const button = $("#create-mcp", modal);
    const errorNode = $("#mcp-error", modal);
    showError(errorNode, "");
    const type = $("#mcp-auth", modal).value;
    const body = {
      displayName: $("#mcp-name", modal).value.trim(),
      endpoint: $("#mcp-endpoint", modal).value.trim(),
      transport: $("#mcp-transport", modal).value,
      auth: { type },
      allowLoopback: allowLoopbackInput.checked,
    };
    const service = $("#mcp-service", modal).value.trim();
    if (service) body.service = service;
    let headerValues = null;
    if (type === "headers") {
      const rows = headers.filter((item) => item.name.trim()).map((item) => ({ name: item.name.trim(), prefix: item.prefix, value: item.value ?? "" }));
      if (!rows.length) { showError(errorNode, "请至少添加一个请求头名称。"); return; }
      const provided = rows.filter((row) => row.value !== "");
      if (provided.length > 0 && provided.length !== rows.length) {
        showError(errorNode, "请求头值请全部填写，或全部留空（留空时可在连接器详情中补充）。");
        return;
      }
      body.auth.headers = rows.map(({ name, prefix }) => ({ name, prefix }));
      if (provided.length) headerValues = Object.fromEntries(rows.map((row) => [row.name, row.value]));
    }
    if (type === "oauth2") {
      const clientId = $("#mcp-oauth-clientId", modal).value.trim();
      const clientSecret = $("#mcp-oauth-clientSecret", modal).value;
      const authorizationUrl = $("#mcp-oauth-authorizationUrl", modal).value.trim();
      const tokenUrl = $("#mcp-oauth-tokenUrl", modal).value.trim();
      const issuer = $("#mcp-oauth-issuer", modal).value.trim();
      const manualParts = [authorizationUrl, tokenUrl, issuer].filter(Boolean);
      if (manualParts.length > 0 && manualParts.length < 3) {
        showError(errorNode, "手动 OAuth 需要同时填写 Authorization URL、Token URL 与 Issuer，或全部留空使用自动发现。");
        return;
      }
      if (clientId) body.auth.client = { clientId, ...(clientSecret ? { clientSecret } : {}) };
      if (manualParts.length === 3) {
        if (!clientId) { showError(errorNode, "手动 OAuth 配置需要填写 Client ID。"); return; }
        const scopes = $("#mcp-oauth-scopes", modal).value.split(/[\s,]+/).filter(Boolean);
        body.auth.manual = {
          authorizationUrl,
          tokenUrl,
          issuer,
          scopes,
          tokenEndpointAuthMethod: $("#mcp-oauth-method", modal).value,
        };
      } else if (!clientId) {
        // Auto-discovery + dynamic client registration; nothing else to send.
      } else if (manualParts.length === 0) {
        // Client supplied for auto-discovery; still requires an advertised registration endpoint.
      }
    }
    if (!body.displayName || !body.endpoint) { showError(errorNode, "请填写显示名称与 Endpoint。"); return; }
    if (type === "oauth2" && body.allowLoopback) { showError(errorNode, "OAuth2 鉴权不支持回环访问。"); return; }
    if (isLoopbackEndpoint(body.endpoint) && !body.allowLoopback) { showError(errorNode, "Endpoint 指向本机回环地址，请勾选「允许访问本机回环网络（仅此服务）」后再添加。"); return; }
    setBusy(button, true, "添加中…");
    try {
      const result = await api("/api/mcp-services", { method: "POST", body });
      let connectionError;
      if (headerValues) {
        try {
          await api(`/api/connectors/${encodeURIComponent(result.service)}/connection`, {
            method: "PUT",
            body: { authType: "custom_credential", values: headerValues },
          });
        } catch (error) {
          connectionError = error;
        }
      }
      closeModal();
      if (connectionError) {
        toast(`远端 MCP 服务已添加，但请求头凭据保存失败：${connectionError.message || "请稍后重试。"}`, "error");
      } else {
        toast(headerValues ? "远端 MCP 服务已添加并保存请求头凭据。" : "远端 MCP 服务已添加。", "ok");
      }
      await openConnectorAfterInstall(result.service);
    } catch (error) {
      showError(errorNode, error.message || "远端 MCP 服务添加失败。");
      toast(error.message || "远端 MCP 服务添加失败。", "error");
      setBusy(button, false);
    }
  });
}

async function renderAgent() {
  let status;
  let tokenData;
  let toolsData;
  let coreError;
  let toolsError;
  try {
    [status, tokenData] = await Promise.all([api("/api/status"), api("/api/agent/token")]);
    if (!status || typeof status !== "object" || !tokenData || typeof tokenData.token !== "string") throw new Error("Agent 接入信息格式异常，请重试。");
  } catch (error) {
    coreError = error;
  }
  if (coreError) {
    $("#view").innerHTML = `
      ${pageHead("Agent 接入", "Agent 通过本地 MCP 或 HTTP /v1 使用同一个运行时 Token。")}
      <div id="agent-error" class="alert error" role="alert">加载 Agent 接入信息失败：${esc(coreError.message || "请稍后重试。")} <button class="button small" id="retry-agent" type="button">重试</button></div>`;
    $("#retry-agent").addEventListener("click", () => renderAgent());
    return;
  }
  try {
    toolsData = await api("/mcp/tools");
  } catch (error) {
    toolsError = error;
  }
  const token = tokenData.token;
  const origin = String(status.publicOrigin || location.origin).replace(/\/$/, "");
  state.agentOrigin = origin;
  const tools = Array.isArray(toolsData?.tools) ? toolsData.tools : [];
  state.agentTools = tools;
  const config = JSON.stringify({ mcpServers: { any_connectors: { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  let toolsHtml;
  if (toolsError) {
    toolsHtml = `<div id="agent-error" class="alert error" role="alert">加载 MCP 工具清单失败：${esc(toolsError.message || "请稍后重试。")}</div>`;
  } else if (!tools.length) {
    toolsHtml = `<div class="empty">运行时当前没有返回可用工具；请确认 Provider 包与连接已启用后重试。</div>`;
  } else {
    toolsHtml = `<ol class="tool-list" id="agent-tools">${tools.map((tool) => `<li data-tool-name="${esc(tool.name)}"><div><strong>${esc(tool.name)}</strong> <span class="tag">${esc(tool.title || "")}</span></div><p class="small-text">${esc(tool.description || "")}</p></li>`).join("")}</ol>`;
  }
  $("#view").innerHTML = `
    ${pageHead("Agent 接入", "Agent 通过本地 MCP 或 HTTP /v1 使用同一个运行时 Token。")}
    <div class="panel">
      <h3>本地端点</h3>
      <dl class="kv">
        <dt>MCP</dt><dd><code id="mcp-endpoint">${esc(origin)}/mcp</code></dd>
        <dt>HTTP /v1</dt><dd><code id="v1-endpoint">${esc(origin)}/v1</code></dd>
        <dt>OpenAPI</dt><dd><a id="openapi-link" href="${esc(origin)}/openapi.json" target="_blank" rel="noopener noreferrer">${esc(origin)}/openapi.json ↗</a></dd>
      </dl>
      <p class="hint">MCP 固定暴露 5 个元工具：list_apps、list_connections、search_actions、get_action_guide、execute_action。HTTP /v1 提供等价能力；OpenAPI 文档可直接在新标签页打开。</p>
    </div>
    <div class="panel">
      <h3>运行时 Token</h3>
      <p class="panel-sub">单一本地 Token，同时保护控制面与 Agent 入口。轮换后旧 Token 立即失效。</p>
      <div class="token-row"><input id="agent-token" class="input" type="${state.tokenVisible ? "text" : "password"}" value="${esc(token)}" readonly><button class="button small" id="toggle-token">${state.tokenVisible ? "隐藏" : "显示"}</button><button class="button small" id="copy-token">复制</button><button class="button small danger" id="rotate-token">轮换</button></div>
      <p class="hint">Token 不作为 Provider 凭据使用；Provider 凭据只保存在 OpenConnector 运行时加密存储中。</p>
    </div>
    <div class="panel">
      <h3>MCP 配置片段</h3>
      <p class="panel-sub">仅需 MCP 地址与 Authorization: Bearer Token。多连接时先用 list_connections 查看 connectionName，再传给 get_action_guide/execute_action；不指定时使用服务默认连接（见 list_connections 的 default 标记）。将以下片段放入支持 MCP 的本地客户端配置；若客户端将 Token 保存到其他位置，请自行按最小披露处理。</p>
      <div class="code-block" id="mcp-config">${esc(config)}<button class="copy-button" id="copy-config">复制</button></div>
    </div>
    <div class="panel">
      <div class="row between"><div><h3>MCP 工具与发现顺序（与 /mcp/tools 一致）</h3><p class="panel-sub">发现顺序：list_apps → list_connections → search_actions → get_action_guide → execute_action。搜索只返回摘要；需要参数说明时调用 get_action_guide，再按指南调用 execute_action。同一服务有多个连接时，用 list_connections 返回的 connectionName 选择账号；不传时使用服务默认连接。</p></div><button class="button small" id="retry-agent" type="button">刷新工具清单</button></div>
      ${toolsHtml}
      <p class="hint">工具名称、标题与说明直接读取运行时 /mcp/tools，与真实 tools/list 同源；本页不展示额外参数。</p>
    </div>`;
  $("#retry-agent").addEventListener("click", () => renderAgent());
  $("#toggle-token").addEventListener("click", () => { state.tokenVisible = !state.tokenVisible; renderAgent(); });
  $("#copy-token").addEventListener("click", () => copyText(token, "Token 已复制。"));
  $("#copy-config").addEventListener("click", () => copyText(config, "MCP 配置已复制。"));
  $("#rotate-token").addEventListener("click", () => rotateRuntimeToken(renderAgent));
}

/** Rotate the single local token, update the current session, then re-render the caller page. */
async function rotateRuntimeToken(rerender) {
  const ok = await confirmDialog({ title: "轮换运行时 Token", message: "轮换后旧 Token 立即失效，当前 Agent 与浏览器会话需要使用新 Token。", confirmLabel: "轮换", danger: true });
  if (!ok) return;
  try {
    const result = await api("/api/agent/token/rotate", { method: "POST", body: {} });
    state.token = result.token; localStorage.setItem(TOKEN_KEY, result.token);
    toast("运行时 Token 已轮换；旧 Token 已失效。", "ok");
    await rerender();
  } catch (error) { toast(error.message, "error"); }
}

async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); toast(message, "ok"); }
  catch { toast("复制失败，请手动选择文本。", "error"); }
}

function maskedToken(token) {
  return `${String(token || "").slice(0, 3)}${"•".repeat(12)}`;
}

async function renderSettings() {
  // Render the settings page from the current session token without requesting the
  // full token; the copy action fetches it on demand.
  const [settings, logs] = await Promise.all([api("/api/settings"), api("/api/logs?limit=300")]);
  if (!settings || typeof settings !== "object") throw new Error("设置数据格式异常，请重试。");
  state.logs = Array.isArray(logs?.entries) ? logs.entries : [];
  const token = state.token;
  $("#view").innerHTML = `
    ${pageHead("设置", "数据目录、Token、备份恢复、重置与最小运行日志。")}
    <div class="panel">
      <h3>关于本地运行时</h3>
      <dl class="kv">
        <dt>版本</dt><dd>${esc(settings.version)}</dd>
        <dt>Provider 运行时</dt><dd>OpenConnector ${esc(settings.openConnectorVersion)}（headless，Node.js）</dd>
        <dt>数据目录</dt><dd><code>${esc(settings.dataDir)}</code></dd>
        <dt>公开地址</dt><dd><code>${esc(settings.publicOrigin)}</code></dd>
        <dt>监听范围</dt><dd>仅本机回环；不提供远程访问。</dd>
      </dl>
    </div>
    <div class="panel" id="settings-token-panel">
      <h3>运行时 Token</h3>
      <p class="panel-sub">单一本地 Token，同时保护控制面与 Agent 入口。此处只显示遮蔽值；完整 Token 与 MCP 配置片段在 <a href="#/agent" id="settings-agent-link">Agent 接入页</a> 查看。轮换后旧 Token 立即失效。</p>
      <div class="token-row"><input id="settings-token-masked" class="input" type="text" value="${esc(maskedToken(token))}" readonly autocomplete="off" aria-label="运行时 Token（已遮蔽）"><button class="button small" id="copy-settings-token" type="button">复制 Token</button><button class="button small danger" id="rotate-settings-token" type="button">轮换</button></div>
      <p class="hint">复制时会按需读取完整 Token 并写入剪贴板，页面中不会展示；请只在可信的本机环境使用。</p>
    </div>
    <div class="panel">
      <h3>备份与恢复</h3>
      <p class="panel-sub">备份包含运行时数据库、Provider 包、本地设置与主密钥；不包含日志。备份文件等同于本机全部凭据，请妥善保管。</p>
      <div class="row"><button class="button" id="backup">下载备份</button></div>
      <div class="divider"></div>
      <div class="row"><input class="input" id="restore-file" type="file" accept=".zip,application/zip" style="max-width:360px"><button class="button" id="restore" disabled>恢复备份</button></div>
      <p class="hint">恢复前会确认；校验失败不会替换当前数据。</p>
    </div>
    <div class="panel">
      <h3>重置本地状态</h3>
      <p class="panel-sub">清空本机连接、凭据、Provider 包、设置与日志，并生成新的运行时 Token 与主密钥。不会删除本机数据目录之外的数据。</p>
      <button class="button danger" id="reset">重置全部本地状态</button>
    </div>
    <div class="panel">
      <div class="row between"><div><h3>最小运行日志</h3><p class="panel-sub">脱敏排障信息；不保存请求/响应正文、凭据或 runs。</p></div><div class="row"><button class="button small" id="refresh-logs">刷新</button><button class="button small danger" id="clear-logs">清空</button></div></div>
      <div class="log-shell logs">${state.logs.length ? state.logs.slice().reverse().map(logHtml).join("") : `<div class="empty">暂无日志。</div>`}</div>
    </div>`;
  $("#backup").addEventListener("click", downloadBackup);
  $("#copy-settings-token").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, "复制中…");
    try {
      const data = await api("/api/agent/token");
      if (!data || typeof data.token !== "string") throw new Error("Token 格式异常，请重试。");
      await copyText(data.token, "Token 已复制。");
    } catch (error) {
      toast(error.message || "复制 Token 失败。", "error");
    } finally {
      setBusy(button, false);
    }
  });
  $("#rotate-settings-token").addEventListener("click", () => rotateRuntimeToken(renderSettings));
  const fileInput = $("#restore-file");
  fileInput.addEventListener("change", () => { $("#restore", $("#view")).disabled = !fileInput.files?.length; });
  $("#restore").addEventListener("click", () => restoreBackup(fileInput.files[0]));
  $("#reset").addEventListener("click", resetLocal);
  $("#refresh-logs").addEventListener("click", () => renderSettings());
  $("#clear-logs").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "清空日志", message: "仅删除最小运行日志，不影响连接与凭据。", confirmLabel: "清空", danger: true });
    if (!ok) return;
    try { await api("/api/logs", { method: "DELETE" }); toast("日志已清空。", "ok"); await renderSettings(); }
    catch (error) { toast(error.message, "error"); }
  });
}

/** Extract the download file name from a Content-Disposition attachment header. */
function exportedZipFilename(disposition, fallback) {
  const raw = /filename="([^"]+)"/i.exec(disposition || "")?.[1] || "";
  // Only accept a plain file name; never let a response header contribute a path.
  const cleaned = raw.trim().replace(/[\r\n]/g, "").split(/[\\/]/).pop();
  return cleaned || fallback;
}

function exportPackagePath(service, source) {
  const encoded = encodeURIComponent(service);
  return source === "bundled" ? `/api/packages/bundled/${encoded}/export` : `/api/packages/${encoded}/export`;
}

/** Export button for custom entry packages; builtinService packages and MCP providers have none. */
function exportButtonHtml(packageInfo) {
  return packageInfo && !packageInfo.builtinService ? `<button class="button" id="export-package" type="button">导出资源包</button>` : "";
}

/** Bind the detail-page export button to the installed package export endpoint. */
function bindExportButton(service) {
  $("#export-package")?.addEventListener("click", (event) => exportProviderPackage(service, "installed", event.currentTarget));
}

/** Export result dialog: file name, full copyable SHA-256 and close; no .sha256 download. */
function openExportResultModal({ filename, sha256 }) {
  const hasSha256 = /^[0-9a-f]{64}$/i.test(sha256);
  const modal = openModal(`
    <div id="export-result">
      <h2>资源包已导出</h2>
      <p class="modal-sub">已下载 <code class="export-result-filename" id="export-result-filename">${esc(filename)}</code>。可再次通过「安装 Provider 包」上传该 zip 安装到本机或其他 any-connectors；请妥善保管文件与下方 SHA-256。</p>
      <div class="field">
        <label for="export-result-sha256">SHA-256（整份 zip）</label>
        <div class="token-row export-sha-row">
          <input id="export-result-sha256" class="input export-sha256" type="text" value="${esc(sha256)}" readonly autocomplete="off" aria-label="导出文件 SHA-256" placeholder="${hasSha256 ? "" : "响应未提供 SHA-256"}">
          <button class="button small" id="copy-export-sha256" type="button" ${hasSha256 ? "" : "disabled"}>复制</button>
        </div>
        <p class="help" id="export-sha256-help">${hasSha256 ? "完整 64 位 SHA-256；导出不会另存或下载 .sha256 文件。" : "响应未提供有效 SHA-256，请通过其他方式核对导出文件。"}</p>
      </div>
      <div class="modal-actions"><button class="button primary" id="close-export-result" type="button">关闭</button></div>
    </div>
  `);
  $("#copy-export-sha256", modal)?.addEventListener("click", () => copyText(sha256, "SHA-256 已复制。"));
  $("#close-export-result", modal)?.addEventListener("click", closeModal);
  return modal;
}

async function exportProviderPackage(service, source = "installed", triggerButton) {
  if (!service) return;
  if (triggerButton) setBusy(triggerButton, true, "导出中…");
  try {
    const response = await api(exportPackagePath(service, source), { raw: true });
    const blob = await response.blob();
    const filename = exportedZipFilename(response.headers.get("content-disposition"), `${service}.zip`);
    const sha256 = (response.headers.get("x-package-sha256") || "").trim();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    openExportResultModal({ filename, sha256 });
  } catch (error) {
    toast(error.message || "导出失败，请稍后重试。", "error");
  } finally {
    if (triggerButton) setBusy(triggerButton, false);
  }
}

async function downloadBackup() {
  try {
    const response = await api("/api/backup", { method: "POST", raw: true });
    const blob = await response.blob();
    const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "any-connectors-backup.zip";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    toast("备份已生成。", "ok");
  } catch (error) { toast(error.message, "error"); }
}

async function restoreBackup(file) {
  if (!file) return;
  const ok = await confirmDialog({ title: "恢复备份", message: "恢复会替换当前运行时数据、Provider 包、设置与主密钥。当前本地连接将被覆盖。", confirmLabel: "恢复", danger: true });
  if (!ok) return;
  const form = new FormData();
  form.append("file", file);
  try {
    const result = await api("/api/restore", { method: "POST", formData: form });
    toast("恢复成功。", "ok");
    if (result.token) { state.token = result.token; localStorage.setItem(TOKEN_KEY, result.token); }
    state.connectors = [];
    state.query = "";
    state.filter = "all";
    state.listHash = "#/connectors";
    state.detailService = undefined;
    state.agentTools = undefined;
    await renderSettings();
  } catch (error) { toast(error.message, "error"); }
}

async function resetLocal() {
  const ok = await confirmDialog({ title: "重置全部本地状态", message: "这会删除本机连接、凭据、Provider 包、设置、日志，并生成新的 Token 与主密钥。该操作不可撤销。", confirmLabel: "重置", danger: true, requireText: "RESET" });
  if (!ok) return;
  try {
    const result = await api("/api/reset", { method: "POST", body: { confirm: "RESET" } });
    state.token = result.token; localStorage.setItem(TOKEN_KEY, result.token);
    state.connectors = [];
    state.query = "";
    state.filter = "all";
    state.listHash = "#/connectors";
    state.service = undefined;
    state.detailService = undefined;
    state.detailTab = "overview";
    state.agentTools = undefined;
    state.tokenVisible = false;
    state.lastRenderedKey = "settings/";
    toast("本地状态已重置，新的 Token 已生成。", "ok");
    await renderSettings();
  } catch (error) { toast(error.message, "error"); }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = $("#token-input").value.trim();
  if (!token) return;
  const button = $("#login-form button[type=submit]");
  setBusy(button, true, "验证中…");
  state.token = token;
  try {
    await api("/api/status");
    localStorage.setItem(TOKEN_KEY, token);
    $("#token-input").value = "";
    state.service = undefined;
    state.detailService = undefined;
    state.agentTools = undefined;
    state.tokenVisible = false;
    state.lastRenderedKey = "";
    showApp();
    if (!location.hash) history.replaceState(null, "", "#/connectors");
    await route();
  } catch (error) {
    state.token = "";
    showLogin(error?.status === 401 ? "Token 无效，请重新输入。" : "无法连接本地服务，请确认服务已启动。");
  } finally {
    setBusy(button, false);
  }
});

$("#logout-button").addEventListener("click", logout);
$$(".nav-item").forEach((item) => item.addEventListener("click", () => {
  state.service = undefined;
  state.lastRenderedKey = "";
  const page = item.dataset.page;
  location.hash = page === "connectors" ? (state.listHash || "#/connectors") : `#/${page}`;
}));
window.addEventListener("hashchange", () => { if (state.token) route(); });

(async function boot() {
  if (!state.token) { showLogin(); return; }
  try {
    await api("/api/status");
    showApp();
    if (!location.hash) history.replaceState(null, "", "#/connectors");
    await route();
  } catch {
    showLogin();
  }
})();
