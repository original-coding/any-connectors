const TOKEN_KEY = "any-connectors-token";
const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  page: "connectors",
  service: undefined,
  filter: "all",
  query: "",
  detailTab: "overview",
  detail: undefined,
  packages: undefined,
  tokenValue: "",
  tokenVisible: false,
  logs: [],
  connectors: [],
  bundledFilter: "",
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function linkify(value) {
  const safe = esc(value);
  return safe.replace(/https?:\/\/[^\s<]+/g, (match) => {
    const trailing = /[.,;!?)\]]+$/.exec(match)?.[0] || "";
    const url = trailing ? match.slice(0, -trailing.length) : match;
    if (!url) return match;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trailing}`;
  });
}

function toast(message, type = "") {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.textContent = message;
  $("#toast-root").append(node);
  setTimeout(() => node.remove(), 4200);
}

function showLogin(message) {
  $("#app").hidden = true;
  $("#login").hidden = false;
  if (message) { $("#login-error").textContent = message; $("#login-error").hidden = false; }
  else $("#login-error").hidden = true;
}

function showApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
}

function logout() {
  state.token = "";
  localStorage.removeItem(TOKEN_KEY);
  closeModal();
  showLogin();
}

async function api(path, { method = "GET", body, formData, raw = false } = {}) {
  const headers = { Authorization: `Bearer ${state.token}` };
  let payload;
  if (formData) payload = formData;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const response = await fetch(path, { method, headers, body: payload });
  if (response.status === 401) {
    logout();
    throw new Error("认证失败，请重新输入 Token。");
  }
  if (raw) {
    if (!response.ok) {
      let detail; try { detail = await response.json(); } catch { /* ignore */ }
      throw Object.assign(new Error(detail?.error?.message || detail?.message || "请求失败。"), { code: detail?.error?.code || detail?.errorCode });
    }
    return response;
  }
  let data;
  try { data = await response.json(); } catch { data = undefined; }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `请求失败 (${response.status})。`;
    throw Object.assign(new Error(message), {
      code: data?.error?.code || data?.errorCode,
      status: response.status,
      details: data?.data !== undefined ? data.data : data?.error?.details,
    });
  }
  return data;
}

async function apiText(path) {
  const response = await fetch(path, { headers: { Authorization: `Bearer ${state.token}` } });
  if (response.status === 401) {
    logout();
    throw new Error("认证失败，请重新输入 Token。");
  }
  const text = await response.text();
  if (!response.ok) {
    let detail;
    try { detail = JSON.parse(text); } catch { detail = undefined; }
    throw Object.assign(new Error(detail?.error?.message || `请求失败 (${response.status})。`), {
      code: detail?.error?.code,
      status: response.status,
    });
  }
  return text;
}

function openModal(html, { wide = false } = {}) {
  const root = $("#modal-root");
  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`;
  root.querySelector(".modal-backdrop").addEventListener("click", (event) => { if (event.target.classList.contains("modal-backdrop")) closeModal(); });
  return root.querySelector(".modal");
}

function closeModal() { $("#modal-root").innerHTML = ""; }

function confirmDialog({ title, message, confirmLabel = "确认", danger = false, requireText = undefined }) {
  return new Promise((resolve) => {
    const modal = openModal(`
      <h2>${esc(title)}</h2>
      <p class="modal-sub">${esc(message)}</p>
      ${requireText ? `<div class="field"><label for="confirm-text">输入 <code>${esc(requireText)}</code> 继续</label><input id="confirm-text" class="input" autocomplete="off"></div>` : ""}
      <div class="modal-actions"><button class="button" data-cancel>取消</button><button class="button ${danger ? "danger" : "primary"}" data-ok ${requireText ? "disabled" : ""}>${esc(confirmLabel)}</button></div>
    `);
    const ok = $("[data-ok]", modal);
    if (requireText) {
      $("#confirm-text", modal).addEventListener("input", (event) => { ok.disabled = event.target.value !== requireText; });
    }
    $("[data-cancel]", modal).addEventListener("click", () => { closeModal(); resolve(false); });
    ok.addEventListener("click", () => { closeModal(); resolve(true); });
  });
}

function formatTime(value) {
  if (!value) return "";
  try { return new Date(value).toLocaleString("zh-CN", { hour12: false }); } catch { return String(value); }
}

function statusText(status) {
  return ({ connected: "已连接", not_configured: "待配置", disabled: "已禁用" })[status] || status;
}

function kindText(kind) {
  return ({ builtin: "OpenConnector 内置复用", custom: "自定义 Provider 包", mcp: "远端 MCP 服务" })[kind] || kind || "Provider";
}

async function route() {
  if (!state.token) { showLogin(); return; }
  const raw = location.hash.replace(/^#\/?/, "");
  const parts = raw.split("/").filter(Boolean);
  const page = ["connectors", "agent", "settings"].includes(parts[0]) ? parts[0] : "connectors";
  state.page = page;
  state.service = page === "connectors" && parts[1] ? decodeURIComponent(parts[1]) : undefined;
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.page === page));
  try {
    await renderPage();
  } catch (error) {
    if (error.message && error.message.includes("认证失败")) return;
    $("#view").innerHTML = `<div class="alert error">${esc(error.message || "页面加载失败。")}</div>`;
  }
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
  state.connectors = data.connectors || [];
  $("#view").innerHTML = `
    ${pageHead("连接器", "已安装的 Provider 包、远端 MCP 服务与单连接配置。", `
      <button class="button" id="add-mcp">添加远端 MCP</button>
      <button class="button primary" id="install-package">安装 Provider 包</button>`)}
    <div class="toolbar">
      <div class="search-input"><input id="connector-search" class="input" placeholder="搜索连接器名称或 service" value="${esc(state.query)}"></div>
      <div class="filters" id="filters"></div>
    </div>
    <div id="connector-list"></div>
  `;
  $("#connector-search").addEventListener("input", (event) => { state.query = event.target.value; renderConnectorList(); });
  $("#add-mcp").addEventListener("click", openAddMcpModal);
  $("#install-package").addEventListener("click", openPackageModal);
  renderConnectorList();
}

function renderConnectorList() {
  const list = state.connectors || [];
  const counts = { all: list.length, connected: 0, not_configured: 0, disabled: 0 };
  for (const item of list) counts[item.status] = (counts[item.status] || 0) + 1;
  $("#filters").innerHTML = ["all", "connected", "not_configured", "disabled"].map((status) => `
    <button class="filter ${state.filter === status ? "active" : ""}" data-filter="${status}">${status === "all" ? "全部" : esc(statusText(status))}<span class="count">${counts[status] || 0}</span></button>
  `).join("");
  $$("#filters [data-filter]").forEach((button) => button.addEventListener("click", () => { state.filter = button.dataset.filter; renderConnectorList(); }));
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
  $("#connector-list").innerHTML = `<div class="cards">${filtered.map((item) => `
    <article class="card" data-service="${esc(item.service)}">
      <div class="card-top"><div><h3>${esc(item.displayName)}</h3><div class="meta">${esc(item.service)} · ${esc(kindText(item.kind))}</div></div><span class="badge ${item.status}">${esc(statusText(item.status))}</span></div>
      <p class="desc">${esc(item.kind === "mcp" ? (item.endpoint || "远端 MCP 服务") : (item.authLabels?.join(" / ") || "Provider"))}</p>
      <div class="card-foot"><span>${item.actionCount || 0} 个动作${item.version ? ` · v${esc(item.version)}` : ""}</span><span>${item.status === "connected" ? "查看详情" : item.status === "disabled" ? "已禁用" : "配置 →"}</span></div>
    </article>
  `).join("")}</div>`;
  $$("#connector-list .card").forEach((card) => card.addEventListener("click", () => { location.hash = `#/connectors/${encodeURIComponent(card.dataset.service)}`; }));
}

async function renderDetail() {
  const service = state.service;
  let detail;
  try { detail = await api(`/api/connectors/${encodeURIComponent(service)}`); }
  catch (error) {
    if (error.status === 404) { location.hash = "#/connectors"; return; }
    throw error;
  }
  state.detail = detail;
  if (detail.disabledPackage) {
    $("#view").innerHTML = `
      <button class="back" id="back">← 返回连接器</button>
      ${pageHead(detail.displayName, "Provider 包已禁用，连接与凭据仍保留。")}
      <div class="panel"><p class="panel-sub">重新启用后，连接器和动作会恢复。</p>
        <div class="row"><button class="button primary" id="enable">启用</button><button class="button danger" id="uninstall">卸载包</button></div>
      </div>`;
    $("#back").addEventListener("click", () => { location.hash = "#/connectors"; });
    $("#enable").addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/enable`, "启用"));
    $("#uninstall").addEventListener("click", () => uninstallPackage(service));
    return;
  }
  const connected = detail.connection?.configured;
  const packageInfo = detail.package;
  const mcpInfo = detail.customMcp;
  const disabled = mcpInfo?.enabled === false;
  $("#view").innerHTML = `
    <button class="back" id="back">← 返回连接器</button>
    <div class="detail-head">
      <div><h1>${esc(detail.displayName)}</h1>
        <div class="detail-meta">
          <span class="badge ${disabled ? "disabled" : connected ? "connected" : "not_configured"}">${disabled ? "已禁用" : connected ? "已连接" : "待配置"}</span>
          <span class="tag">${esc(kindText(detail.kind))}</span><span>${esc(detail.service)}</span>
          ${packageInfo ? `<span>v${esc(packageInfo.version)}</span>` : ""}
          ${detail.actionCount ? `<span>${detail.actionCount} 个动作</span>` : ""}
        </div>
      </div>
      <div class="page-actions">
        ${detail.homepageUrl ? `<a class="button ghost" href="${esc(detail.homepageUrl)}" target="_blank" rel="noopener noreferrer">官网 ↗</a>` : ""}
        ${mcpInfo ? `<button class="button" id="disable">${disabled ? "启用服务" : "禁用服务"}</button><button class="button danger" id="delete-mcp">删除服务</button>` : ""}
        ${packageInfo ? `<button class="button" id="disable-package">${packageInfo.enabled ? "禁用包" : "启用包"}</button><button class="button danger" id="uninstall">卸载包</button>` : ""}
      </div>
    </div>
    <div class="tabs">
      <button class="tab ${state.detailTab === "overview" ? "active" : ""}" data-tab="overview">概览</button>
      <button class="tab ${state.detailTab === "actions" ? "active" : ""}" data-tab="actions">动作 <span class="small-text">${detail.actionCount}</span></button>
      <button class="tab ${state.detailTab === "logs" ? "active" : ""}" data-tab="logs">最小日志</button>
    </div>
    <div id="detail-body"></div>
  `;
  $("#back").addEventListener("click", () => { location.hash = "#/connectors"; });
  $$(".tab").forEach((tab) => tab.addEventListener("click", () => { state.detailTab = tab.dataset.tab; renderDetailBody(); }));
  $("#disable")?.addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/disable`, disabled ? "启用服务" : "禁用服务"));
  $("#disable-package")?.addEventListener("click", () => runSimple(`/api/connectors/${encodeURIComponent(service)}/${packageInfo.enabled ? "disable" : "enable"}`, packageInfo.enabled ? "禁用包" : "启用包"));
  $("#delete-mcp")?.addEventListener("click", () => deleteMcpService(service));
  $("#uninstall")?.addEventListener("click", () => uninstallPackage(service));
  await renderDetailBody();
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

function connectionValidationLabel(detail) {
  const connection = detail.connection;
  if (!connection?.configured) return "";
  if (connection.authType === "no_auth") return "无需凭据";
  if (connection.authType === "oauth2") return "OAuth 已授权";
  if (detail.credentialValidation) return "已校验";
  return "未验证";
}

function overviewHtml(detail) {
  const pkg = detail.package;
  const mcp = detail.customMcp;
  const validationLabel = connectionValidationLabel(detail);
  return `
    <div class="panel">
      <h3>连接</h3>
      <p class="panel-sub">${detail.connection?.configured ? "当前已保存一份本机连接。凭据不会回显。" : "当前没有连接。保存时，若 Provider 提供校验器会先测试凭据；否则连接会标记为未验证。"}</p>
      ${detail.connection?.configured ? `
        <div class="kv">
          <dt>连接类型</dt><dd>${esc(detail.connection.authType)}</dd>
          <dt>校验状态</dt><dd><span class="badge ${validationLabel === "未验证" ? "red" : validationLabel === "已校验" ? "connected" : "neutral"}">${esc(validationLabel)}</span></dd>
          ${detail.connection.profile?.displayName ? `<dt>账号</dt><dd>${esc(detail.connection.profile.displayName)}</dd>` : ""}
          ${detail.connection.profile?.accountId ? `<dt>账号标识</dt><dd>${esc(detail.connection.profile.accountId)}</dd>` : ""}
          ${detail.connection.profile?.grantedScopes?.length ? `<dt>Provider 授权范围</dt><dd>${esc(detail.connection.profile.grantedScopes.join(", "))}</dd>` : ""}
        </div>
        <div class="row mt"><button class="button danger small" id="delete-connection">删除连接</button></div>
      ` : ""}
      <div class="divider"></div>
      <div id="connection-form"></div>
    </div>
    ${mcp ? `<div class="panel">
      <h3>远端 MCP 服务</h3>
      <p class="panel-sub">使用 OpenConnector 自定义 MCP 服务管理工具发现与调用；不会拉起本地 MCP 进程。</p>
      <dl class="kv"><dt>Endpoint</dt><dd>${esc(mcp.endpoint)}</dd><dt>传输</dt><dd>${esc(mcp.transport)}</dd><dt>上次同步</dt><dd>${esc(formatTime(mcp.syncedAt) || "尚未同步")}</dd>${mcp.syncError ? `<dt>同步错误</dt><dd><span class="badge red">需处理</span> ${esc(mcp.syncError)}</dd>` : ""}</dl>
      <div class="row mt"><button class="button" id="sync-mcp">测试并同步工具</button></div>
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
      <div class="row">${(detail.authTypes || []).map((type) => `<span class="tag">${esc(type)}</span>`).join("")}</div>
      ${detail.description ? `<p class="small-text mt">${linkify(detail.description)}</p>` : ""}
    </div>`;
}

function bindOverview(detail) {
  $("#delete-connection")?.addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "删除连接", message: "删除本地连接后，凭据将从本机移除；远端账号授权不会被撤销。", confirmLabel: "删除", danger: true });
    if (!ok) return;
    await runSimple(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, "删除连接", "DELETE");
  });
  $("#sync-mcp")?.addEventListener("click", async () => {
    try {
      const result = await api(`/api/connectors/${encodeURIComponent(detail.service)}/test`, { method: "POST", body: {} });
      if (result.syncError) toast(`连接测试失败：${result.syncError}`, "error");
      else toast(`连接测试通过，发现 ${result.actionCount || 0} 个工具。`, "ok");
      await renderDetail();
    } catch (error) { toast(error.message, "error"); }
  });
  renderConnectionForm(detail);
}

function renderConnectionForm(detail) {
  const container = $("#connection-form");
  if (!container) return;
  const methods = detail.authMethods || [];
  if (!methods.length) { container.innerHTML = `<p class="small-text">Provider 未声明可用的连接方式。</p>`; return; }
  const select = methods.length > 1 ? `<div class="field"><label for="auth-type">连接方式</label><select id="auth-type">${methods.map((auth) => `<option value="${esc(auth.type)}">${esc(auth.label || auth.type)}</option>`).join("")}</select></div>` : "";
  container.innerHTML = `${wecomScanHtml(detail)}${select}<div id="auth-fields"></div>`;
  $("#start-wecom-scan")?.addEventListener("click", () => openWecomScanModal());
  const typeSelect = $("#auth-type", container);
  const drawFields = () => {
    const type = typeSelect ? typeSelect.value : methods[0].type;
    const auth = methods.find((item) => item.type === type) || methods[0];
    const fields = auth.fields || [];
    const isOAuth = type === "oauth2";
    const alreadyNoAuth = type === "no_auth" && Boolean(detail.connection?.configured);
    $("#auth-fields").innerHTML = isOAuth ? oauthFormHtml(detail, auth) : alreadyNoAuth ? `
      <p class="small-text">此 Provider 不需要凭据，虚拟连接已启用。</p>` : `
      ${detail.help ? `<div class="alert warn">${detail.help.description ? linkify(detail.help.description) : ""}${detail.help.docsUrl ? `${detail.help.description ? " " : ""}<a href="${esc(detail.help.docsUrl)}" target="_blank" rel="noopener noreferrer">查看官方接入说明 ↗</a>` : ""}</div>` : ""}
      ${auth.description ? `<p class="small-text">${linkify(auth.description)}</p>` : ""}
      ${type === "no_auth" ? `<p class="small-text">此 Provider 不需要凭据；启用后会创建虚拟连接。</p>` : ""}
      <p class="hint">${type === "no_auth" ? "" : detail.credentialValidation ? "Provider 声明了凭据校验能力：保存前会测试，失败不会覆盖旧连接。" : "此 Provider 未声明凭据校验器：允许保存，但连接会标记为未验证。"}</p>
      <div class="form-grid mt">
        ${fields.map((field) => `<div class="field ${field.inputType === "textarea" || field.inputType === "json" ? "full" : ""}">
          <label for="cred-${esc(field.key)}">${esc(field.label)}${field.required ? " *" : ""}</label>
          ${field.inputType === "textarea" || field.inputType === "json"
            ? `<textarea id="cred-${esc(field.key)}" data-cred="${esc(field.key)}" placeholder="${esc(field.placeholder || "")}"></textarea>`
            : `<input id="cred-${esc(field.key)}" class="input" data-cred="${esc(field.key)}" type="${field.secret ? "password" : "text"}" placeholder="${esc(field.placeholder || "")}" autocomplete="off">`}
          ${field.description ? `<p class="help">${linkify(field.description)}</p>` : ""}
          ${field.secret ? `<p class="help">不会回显；更新时留空表示保留原值（如 Provider 支持）。</p>` : ""}
        </div>`).join("")}
      </div>
      <div class="row mt"><button class="button primary" id="save-connection">${type === "no_auth" ? "启用连接" : detail.credentialValidation ? "测试并保存" : "保存（未验证）"}</button></div>`;
    if (isOAuth) bindOAuthForm(detail, auth);
    else bindCredentialForm(detail, type, fields);
  };
  typeSelect?.addEventListener("change", drawFields);
  drawFields();
}

function wecomScanHtml(detail) {
  if (detail.service !== "wecom_bot") return "";
  return `<div class="alert warn">
    <strong>扫码连接企业微信机器人</strong>
    <p class="hint" style="margin:5px 0 10px">用企业微信扫描二维码，自动创建并绑定一个 API 模式智能机器人，扫码成功后保存为自定义凭据（Bot ID + Secret）。二维码由企业微信生成，扫码结果只在服务端读取一次，Secret 不会返回浏览器；也可以切换到「自定义」手动填写。</p>
    <button class="button primary" id="start-wecom-scan" type="button">生成二维码</button>
  </div>`;
}

async function openWecomScanModal() {
  let scan;
  try {
    scan = await api("/api/connectors/wecom_bot/scan", { method: "POST", body: {} });
  } catch (error) { toast(error.message, "error"); return; }
  let timer;
  const modal = openModal(`
    <h2>扫码连接企业微信机器人</h2>
    <p class="modal-sub">使用企业微信扫描二维码，在手机端创建并绑定一个 API 模式智能机器人。扫码成功后会自动保存连接，Secret 不会显示在浏览器中。</p>
    <img id="wecom-scan-qr" src="${esc(scan.qrImage)}" alt="企业微信机器人扫码二维码" style="display:block;width:280px;height:280px;margin:14px auto;border:1px solid var(--line);border-radius:12px;background:#fff">
    <p class="hint" style="text-align:center">有效期至 ${esc(formatTime(scan.expiresAt))}；二维码过期后请重新生成。</p>
    <p id="wecom-scan-status" class="small-text" style="text-align:center">等待扫码…</p>
    <p class="hint" style="text-align:center"><a href="${esc(scan.pageUrl)}" target="_blank" rel="noopener noreferrer">在浏览器中打开扫码页面</a></p>
    <p class="hint">如果扫码结果无人读取、二维码过期或保存失败，企业微信中可能已经创建了机器人；请在企业微信管理端找到它，再手动填写 Bot ID 和 Secret。</p>
    <div class="modal-actions"><button class="button" data-close>取消</button></div>
  `, { wide: false });
  const status = $("#wecom-scan-status", modal);
  const cleanup = () => { if (timer) clearInterval(timer); timer = undefined; };
  $("[data-close]", modal).addEventListener("click", () => { cleanup(); closeModal(); });
  timer = setInterval(async () => {
    if (!document.querySelector("#wecom-scan-qr")) { cleanup(); return; }
    try {
      const result = await api(`/api/connectors/wecom_bot/scan/${encodeURIComponent(scan.scanId)}`);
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
        return;
      }
      if (result.status === "expired") {
        cleanup();
        status.textContent = "二维码已过期，请关闭后重新生成。";
        status.className = "form-error";
        return;
      }
      status.textContent = "等待扫码并在企业微信中确认…";
    } catch (error) {
      status.textContent = "查询扫码状态失败，稍后重试。";
    }
  }, 3000);
}

function oauthFormHtml(detail, auth) {
  const client = detail.oauthClient || {};
  const fields = auth.clientFields || [];
  const redirect = client.expectedRedirectUri || client.redirectUri || `${location.origin}/oauth/callback`;
  return `
    <div class="alert warn">OAuth 连接需要先在 Provider 侧注册本地 OAuth 应用，并登记回调地址 <code>${esc(redirect)}</code>。凭据与 OAuth client secret 只保存在本机加密存储中。</div>
    <div class="form-grid mt">
      ${fields.map((field) => `<div class="field"><label for="oauth-${esc(field.key)}">${esc(field.label)}${field.required ? " *" : ""}</label>
        <input id="oauth-${esc(field.key)}" class="input" data-oauth="${esc(field.key)}" type="${field.secret ? "password" : "text"}" placeholder="${esc(field.placeholder || "")}" value="${field.key === "clientId" && client.clientId ? esc(client.clientId) : ""}" autocomplete="off">
        ${field.description ? `<p class="help">${linkify(field.description)}</p>` : ""}</div>`).join("")}
    </div>
    <div class="row mt">
      <button class="button" id="save-oauth-config">保存 OAuth 客户端配置</button>
      <button class="button primary" id="start-oauth">开始 OAuth 授权</button>
    </div>
    <p class="hint">当前配置状态：${client.configured ? "已配置" : "未配置"}${client.clientId ? ` · clientId ${esc(client.clientId)}` : ""}</p>`;
}

function bindOAuthForm(detail, auth) {
  $("#save-oauth-config")?.addEventListener("click", async () => {
    const fields = auth.clientFields || [];
    const body = {};
    for (const field of fields) {
      const value = $(`[data-oauth="${field.key}"]`)?.value.trim();
      if (!value) continue;
      if (field.key === "clientId") body.clientId = value;
      else if (field.key === "clientSecret") body.clientSecret = value;
      else if (field.secret) (body.secretExtra ||= {})[field.key] = value;
      else (body.extra ||= {})[field.key] = value;
    }
    if (!body.clientId && detail.oauthClient?.clientId) body.clientId = detail.oauthClient.clientId;
    if (!body.clientId) { toast("请填写 clientId。", "error"); return; }
    try {
      await api(`/api/connectors/${encodeURIComponent(detail.service)}/oauth/config`, { method: "PUT", body });
      toast("OAuth 客户端配置已保存。", "ok");
      await renderDetail();
    } catch (error) { toast(error.message, "error"); }
  });
  $("#start-oauth")?.addEventListener("click", async () => {
    try {
      const result = await api(`/api/connectors/${encodeURIComponent(detail.service)}/oauth/start`, { method: "POST", body: {} });
      const m = openModal(`
        <h2>OAuth 授权</h2>
        <p class="modal-sub">在 Provider 页面完成授权后，关闭授权窗口并回到本页刷新连接状态。</p>
        <p><a class="button primary" href="${esc(result.authorizationUrl)}" target="_blank" rel="noopener noreferrer">打开 Provider 授权页面</a></p>
        <p class="hint">如果授权窗口没有打开，请复制下面的地址到浏览器：</p>
        <div class="code-block">${esc(result.authorizationUrl)}</div>
        <div class="modal-actions"><button class="button" data-close>关闭</button></div>
      `, { wide: true });
      $("[data-close]", m).addEventListener("click", closeModal);
    } catch (error) { toast(error.message, "error"); }
  });
}

function bindCredentialForm(detail, type, fields) {
  $("#save-connection")?.addEventListener("click", async () => {
    const values = {};
    for (const field of fields) {
      const value = $(`[data-cred="${field.key}"]`)?.value;
      if (value !== undefined && value !== "") values[field.key] = field.inputType === "json" ? value.trim() : value;
    }
    try {
      await api(`/api/connectors/${encodeURIComponent(detail.service)}/connection`, { method: "PUT", body: { authType: type, values } });
      toast(type === "no_auth" ? "无需凭据连接已启用。" : detail.credentialValidation ? "连接已通过校验并保存。" : "连接已保存，当前标记为未验证。", "ok");
      await renderDetail();
    } catch (error) { toast(error.message, "error"); }
  });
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
    location.hash = "#/connectors";
  } catch (error) { toast(error.message, "error"); }
}

async function deleteMcpService(service) {
  const ok = await confirmDialog({ title: "删除远端 MCP 服务", message: "服务删除后其工具与本地连接都会移除。", confirmLabel: "删除", danger: true });
  if (!ok) return;
  try {
    await api(`/api/mcp-services/${encodeURIComponent(service)}`, { method: "DELETE" });
    toast("远端 MCP 服务已删除。", "ok");
    location.hash = "#/connectors";
  } catch (error) { toast(error.message, "error"); }
}

async function renderActionsTab(detail) {
  $("#detail-body").innerHTML = `
    <div class="panel">
      <div class="row between"><div><h3>动作</h3><p class="panel-sub">只展示摘要。调试会通过真实执行路径，并加载所需 schema。</p></div><div class="search-input"><input id="action-search" class="input" placeholder="搜索动作名称或描述"></div></div>
      <div id="action-list" class="action-list"></div>
    </div>`;
  const draw = () => {
    const needle = ($("#action-search")?.value || "").trim().toLowerCase();
    const actions = (detail.actions || []).filter((action) => !needle || action.name.toLowerCase().includes(needle) || action.description.toLowerCase().includes(needle));
    if (!actions.length) { $("#action-list").innerHTML = `<div class="empty">没有匹配的动作。</div>`; return; }
    $("#action-list").innerHTML = actions.map((action) => `
      <div class="action-row">
        <div class="action-main"><div class="action-name">${esc(action.name)}</div><div class="action-desc">${esc(action.description)}</div></div>
        <span class="badge ${action.operationType === "read" ? "neutral" : action.operationType === "write" ? "blue" : "red"}">${esc(action.operationType)}</span>
        <button class="button small" data-debug="${esc(action.id)}">调试</button>
      </div>`).join("");
    $$("#action-list [data-debug]").forEach((button) => button.addEventListener("click", () => openActionDebug(button.dataset.debug)));
  };
  $("#action-search")?.addEventListener("input", draw);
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
  catch (error) { toast(error.message, "error"); return; }
  const example = exampleValue(manifest.inputSchema || { type: "object", properties: {} });
  const modal = openModal(`
    <h2>${esc(manifest.id)}</h2>
    <p class="modal-sub">${esc(manifest.description || "")}</p>
    <div class="field"><label for="action-input">输入 JSON</label><textarea id="action-input" spellcheck="false">${esc(JSON.stringify(example, null, 2))}</textarea></div>
    <details class="mt"><summary class="small-text">查看输入 schema</summary><pre class="schema">${esc(JSON.stringify(manifest.inputSchema, null, 2))}</pre></details>
    <div class="row mt"><button class="button primary" id="run-action">执行动作</button><button class="button" id="open-guide">查看动作指南</button></div>
    <div id="action-result" class="mt" hidden><label class="field-label">执行结果</label><pre class="code-block" id="action-output"></pre></div>
  `, { wide: true });
  $("#run-action", modal).addEventListener("click", async () => {
    let input;
    try { input = JSON.parse($("#action-input", modal).value || "{}"); }
    catch { toast("输入不是合法的 JSON。", "error"); return; }
    const output = $("#action-output", modal);
    const resultBox = $("#action-result", modal);
    resultBox.hidden = false;
    output.textContent = "执行中…";
    try {
      const result = await api(`/v1/actions/${encodeURIComponent(actionId)}`, { method: "POST", body: { input } });
      output.textContent = JSON.stringify(result, null, 2);
      toast("动作执行完成。", "ok");
    } catch (error) {
      const failure = { error: { code: error.code, message: error.message, status: error.status } };
      if (error.details !== undefined) failure.error.data = error.details;
      output.textContent = JSON.stringify(failure, null, 2);
      toast(error.message, "error");
    }
  });
  $("#open-guide", modal).addEventListener("click", async () => {
    try {
      const markdown = await apiText(`/api/actions/${encodeURIComponent(actionId)}/agent.md`);
      const m = openModal(`<h2>${esc(actionId)} 指南</h2><pre class="code-block">${esc(markdown)}</pre><div class="modal-actions"><button class="button" data-close>关闭</button></div>`, { wide: true });
      $("[data-close]", m).addEventListener("click", closeModal);
    } catch (error) { toast(error.message, "error"); }
  });
}

async function renderLogsTab(detail) {
  const data = await api("/api/logs?limit=300");
  const entries = (data.entries || []).filter((entry) => !entry.service || entry.service === detail.service).slice(-80);
  $("#detail-body").innerHTML = `<div class="panel"><div class="row between"><div><h3>最小运行日志</h3><p class="panel-sub">只保留脱敏后的最小排障信息；不保存请求/响应正文或 runs。</p></div><button class="button small" id="refresh-logs">刷新</button></div>
    <div class="log-shell logs">${entries.length ? entries.map(logHtml).join("") : `<div class="empty">暂无日志。</div>`}</div>
    ${detail.package ? "" : ""}</div>`;
  $("#refresh-logs")?.addEventListener("click", () => renderLogsTab(detail));
}

function logHtml(entry) {
  const { time, level, event, ...rest } = entry;
  return `<div class="log-line"><span class="log-time">${esc(formatTime(time))}</span><span class="log-level ${esc(level)}">${esc(level)}</span><span class="log-event">${esc(event)}</span>${esc(JSON.stringify(rest))}</div>`;
}

async function openPackageModal() {
  let packages;
  try { packages = await api("/api/packages"); }
  catch (error) { toast(error.message, "error"); return; }
  const installedServices = new Set((packages.installed || []).map((item) => item.service));
  const modal = openModal(`
    <h2>安装 Provider 包</h2>
    <p class="modal-sub">人工分发：从本机目录、zip 或仓库内置的可选包安装。安装第三方 Provider 代码即表示信任其来源。</p>
    <h3 class="small-text">内置可选包</h3>
    <div class="package-grid mt">${(packages.available || []).map((item) => `
      <div class="package-row"><div><strong>${esc(item.displayName)}</strong><div class="meta">${esc(item.service)} · v${esc(item.version)}</div></div>
      ${installedServices.has(item.service) ? `<span class="badge connected">已安装</span>` : `<button class="button small primary" data-bundled="${esc(item.service)}">安装</button>`}</div>`).join("")}</div>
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
  $("#install-path", modal).addEventListener("click", async () => {
    try {
      const result = await api("/api/packages/install", { method: "POST", body: { path: pathInput.value.trim() } });
      closeModal(); toast("Provider 包已安装。", "ok"); await openConnectorAfterInstall(result.builtinService || result.service);
    } catch (error) { toast(error.message, "error"); }
  });
  $("#install-zip", modal).addEventListener("click", async () => {
    const form = new FormData();
    form.append("file", fileInput.files[0]);
    try {
      const result = await api("/api/packages/install", { method: "POST", formData: form });
      closeModal(); toast("Provider 包已安装。", "ok"); await openConnectorAfterInstall(result.builtinService || result.service);
    } catch (error) { toast(error.message, "error"); }
  });
}

async function openConnectorAfterInstall(service) {
  state.service = service;
  state.detailTab = "overview";
  history.replaceState(null, "", `#/connectors/${encodeURIComponent(service)}`);
  await route();
}

async function openAddMcpModal() {
  const modal = openModal(`
    <h2>添加远端 MCP 服务</h2>
    <p class="modal-sub">使用 OpenConnector 自定义 MCP 服务接入 Streamable HTTP / SSE 远端服务。不支持本地 stdio。</p>
    <div class="form-grid">
      <div class="field"><label for="mcp-name">显示名称 *</label><input id="mcp-name" class="input" placeholder="Team inventory" autocomplete="off"></div>
      <div class="field"><label for="mcp-service">service（可选）</label><input id="mcp-service" class="input" placeholder="team_inventory" autocomplete="off"></div>
      <div class="field full"><label for="mcp-endpoint">MCP Endpoint URL *</label><input id="mcp-endpoint" class="input" placeholder="https://inventory.example.com/mcp" autocomplete="off"></div>
      <div class="field"><label for="mcp-transport">传输</label><select id="mcp-transport"><option value="streamable_http">Streamable HTTP</option><option value="sse">SSE</option></select></div>
      <div class="field"><label for="mcp-auth">鉴权</label><select id="mcp-auth"><option value="none">无需认证</option><option value="headers">API Key / Headers</option><option value="oauth2">OAuth</option></select></div>
    </div>
    <div id="header-section" hidden><fieldset><legend>请求头</legend><div id="header-rows"></div><button class="button small mt" id="add-header" type="button">添加请求头</button><p class="help">保存服务后，在连接器详情中填写每个请求头的值。</p></fieldset></div>
    <div class="modal-actions"><button class="button" data-close>取消</button><button class="button primary" id="create-mcp">添加服务</button></div>
  `, { wide: true });
  let headers = [{ name: "Authorization", prefix: "Bearer " }];
  const drawHeaders = () => {
    $("#header-rows", modal).innerHTML = headers.map((header, index) => `<div class="row mt" data-header-row="${index}"><input class="input" data-header-name placeholder="Header 名称" value="${esc(header.name)}" style="flex:1"><input class="input" data-header-prefix placeholder="前缀（可空）" value="${esc(header.prefix)}" style="flex:1"><button class="button small ghost" data-remove-header="${index}">移除</button></div>`).join("");
    $$("[data-remove-header]", modal).forEach((button) => button.addEventListener("click", () => { headers.splice(Number(button.dataset.removeHeader), 1); drawHeaders(); }));
    $$("[data-header-name]", modal).forEach((input) => input.addEventListener("input", () => { headers[Number(input.closest("[data-header-row]").dataset.headerRow)].name = input.value; }));
    $$("[data-header-prefix]", modal).forEach((input) => input.addEventListener("input", () => { headers[Number(input.closest("[data-header-row]").dataset.headerRow)].prefix = input.value; }));
  };
  $("#mcp-auth", modal).addEventListener("change", (event) => { $("#header-section", modal).hidden = event.target.value !== "headers"; });
  $("#add-header", modal).addEventListener("click", () => { headers.push({ name: "", prefix: "" }); drawHeaders(); });
  drawHeaders();
  $("[data-close]", modal).addEventListener("click", closeModal);
  $("#create-mcp", modal).addEventListener("click", async () => {
    const body = {
      displayName: $("#mcp-name", modal).value.trim(),
      endpoint: $("#mcp-endpoint", modal).value.trim(),
      transport: $("#mcp-transport", modal).value,
      auth: { type: $("#mcp-auth", modal).value },
    };
    const service = $("#mcp-service", modal).value.trim();
    if (service) body.service = service;
    if (body.auth.type === "headers") body.auth.headers = headers.filter((item) => item.name.trim()).map((item) => ({ name: item.name.trim(), prefix: item.prefix }));
    if (!body.displayName || !body.endpoint) { toast("请填写显示名称与 Endpoint。", "error"); return; }
    try {
      const result = await api("/api/mcp-services", { method: "POST", body });
      closeModal(); toast("远端 MCP 服务已添加。", "ok");
      await openConnectorAfterInstall(result.service);
    } catch (error) { toast(error.message, "error"); }
  });
}

async function renderAgent() {
  let token = state.tokenValue;
  try {
    const data = await api("/api/agent/token");
    token = data.token;
    state.tokenValue = token;
  } catch (error) { toast(error.message, "error"); }
  const origin = location.origin;
  const config = JSON.stringify({ mcpServers: { "any-connectors": { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  $("#view").innerHTML = `
    ${pageHead("Agent 接入", "Agent 通过本地 MCP 或 HTTP /v1 使用同一个运行时 Token。")}
    <div class="panel">
      <h3>本地端点</h3>
      <dl class="kv">
        <dt>MCP</dt><dd><code>${esc(origin)}/mcp</code></dd>
        <dt>HTTP /v1</dt><dd><code>${esc(origin)}/v1</code></dd>
        <dt>OpenAPI</dt><dd><a href="/openapi.json" target="_blank" rel="noopener">${esc(origin)}/openapi.json</a></dd>
      </dl>
      <p class="hint">MCP 固定暴露 4 个元工具：list_apps、search_actions、get_action_guide、execute_action。HTTP /v1 提供等价能力。</p>
    </div>
    <div class="panel">
      <h3>运行时 Token</h3>
      <p class="panel-sub">单一本地 Token，同时保护控制面与 Agent 入口。轮换后旧 Token 立即失效。</p>
      <div class="token-row"><input id="agent-token" class="input" type="${state.tokenVisible ? "text" : "password"}" value="${esc(token)}" readonly><button class="button small" id="toggle-token">${state.tokenVisible ? "隐藏" : "显示"}</button><button class="button small" id="copy-token">复制</button><button class="button small danger" id="rotate-token">轮换</button></div>
      <p class="hint">Token 不作为 Provider 凭据使用；Provider 凭据只保存在 OpenConnector 运行时加密存储中。</p>
    </div>
    <div class="panel">
      <h3>MCP 配置片段</h3>
      <p class="panel-sub">将以下片段放入支持 MCP 的本地客户端配置。若客户端将 Token 保存到其他位置，请自行按最小披露处理。</p>
      <div class="code-block" id="mcp-config">${esc(config)}<button class="copy-button" id="copy-config">复制</button></div>
    </div>`;
  $("#toggle-token").addEventListener("click", () => { state.tokenVisible = !state.tokenVisible; renderAgent(); });
  $("#copy-token").addEventListener("click", () => copyText(token, "Token 已复制。"));
  $("#copy-config").addEventListener("click", () => copyText(config, "MCP 配置已复制。"));
  $("#rotate-token").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "轮换运行时 Token", message: "轮换后旧 Token 立即失效，当前 Agent 与浏览器会话需要使用新 Token。", confirmLabel: "轮换", danger: true });
    if (!ok) return;
    try {
      const result = await api("/api/agent/token/rotate", { method: "POST", body: {} });
      state.token = result.token; state.tokenValue = result.token; localStorage.setItem(TOKEN_KEY, result.token);
      toast("运行时 Token 已轮换；旧 Token 已失效。", "ok");
      await renderAgent();
    } catch (error) { toast(error.message, "error"); }
  });
}

async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); toast(message, "ok"); }
  catch { toast("复制失败，请手动选择文本。", "error"); }
}

async function renderSettings() {
  const settings = await api("/api/settings");
  const logs = await api("/api/logs?limit=300");
  state.logs = logs.entries || [];
  $("#view").innerHTML = `
    ${pageHead("设置", "数据目录、备份恢复、重置与最小运行日志。")}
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
    if (result.token) { state.token = result.token; state.tokenValue = result.token; localStorage.setItem(TOKEN_KEY, result.token); }
    await renderSettings();
  } catch (error) { toast(error.message, "error"); }
}

async function resetLocal() {
  const ok = await confirmDialog({ title: "重置全部本地状态", message: "这会删除本机连接、凭据、Provider 包、设置、日志，并生成新的 Token 与主密钥。该操作不可撤销。", confirmLabel: "重置", danger: true, requireText: "RESET" });
  if (!ok) return;
  try {
    const result = await api("/api/reset", { method: "POST", body: { confirm: "RESET" } });
    state.token = result.token; state.tokenValue = result.token; localStorage.setItem(TOKEN_KEY, result.token);
    toast("本地状态已重置，新的 Token 已生成。", "ok");
    await renderSettings();
  } catch (error) { toast(error.message, "error"); }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = $("#token-input").value.trim();
  if (!token) return;
  state.token = token;
  try {
    await api("/api/status");
    localStorage.setItem(TOKEN_KEY, token);
    state.service = undefined;
    showApp();
    if (!location.hash) history.replaceState(null, "", "#/connectors");
    await route();
  } catch {
    state.token = "";
    showLogin("Token 无效或本地服务尚未启动。");
  }
});

$("#logout-button").addEventListener("click", logout);
$$(".nav-item").forEach((item) => item.addEventListener("click", () => {
  state.service = undefined;
  location.hash = `#/${item.dataset.page}`;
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
