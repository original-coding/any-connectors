import { isServiceId } from "./identifiers.js";

// Bound background health checks so a hanging Provider/MCP call cannot block
// later checks or local shutdown forever.
const HEALTH_CHECK_TIMEOUT_MS = 30_000;

function authLabel(auth) {
  return ({ no_auth: "无需凭据", api_key: "API Key / Token", oauth2: "OAuth", custom_credential: "自定义凭据" })[auth] || auth;
}

/** Package-only summary shared by disabled and load-failed connector entries. */
function packageSummary(service, packageEntry, kind) {
  return {
    service,
    displayName: packageEntry.displayName,
    categories: [],
    authTypes: [],
    authLabels: [],
    actionCount: 0,
    kind,
    version: packageEntry.version,
    source: packageEntry.source,
  };
}

/** Status shared by list and detail; a failed MCP check wins over a saved connection. */
function connectorStatus({ disabled, checkError, configured, noAuth }) {
  if (disabled) return "disabled";
  if (!configured && !noAuth) return "not_configured";
  return checkError ? "error" : "connected";
}

function connectionCheckError(connection) {
  if (!connection) return undefined;
  return connection.healthErrorCode || (connection.status === "reauth_required" ? "oauth_reauth_required" : undefined);
}

/** Keep only declared non-secret `clientConfigFields` from the runtime OAuth summary. */
function safeOAuthExtra(auth, extra) {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return {};
  const fields = new Map((auth?.clientFields || [])
    .filter((field) => field.key !== "clientId" && field.key !== "clientSecret")
    .map((field) => [field.key, field]));
  const safe = {};
  for (const [key, value] of Object.entries(extra)) {
    const field = fields.get(key);
    if (!field || field.secret || (field.location ?? "extra") !== "extra") continue;
    if (typeof value === "string") safe[key] = value;
  }
  return safe;
}

export class ConnectorService {
  constructor({ runtime, packages, logger }) {
    this.runtime = runtime;
    this.packages = packages;
    this.logger = logger;
  }

  async customMcpServices() {
    return this.runtime.json("/api/custom-mcp");
  }

  async providerCatalog() {
    const list = await this.runtime.json("/api/providers?locale=zh-CN");
    return Array.isArray(list) ? list : [];
  }

  async connectionList() {
    const list = await this.runtime.json("/api/connections");
    return Array.isArray(list) ? list : [];
  }

  async availableServices() {
    const [installed, customMcp] = await Promise.all([this.packages.list(), this.customMcpServices()]);
    const names = new Map();
    for (const entry of installed) {
      if (entry.builtinService) names.set(entry.builtinService, { kind: "builtin", package: entry });
      else names.set(entry.service, { kind: "custom", package: entry });
    }
    for (const service of customMcp) names.set(service.service, { kind: "mcp", service });
    return { installed, customMcp, names };
  }

  async listConnectors() {
    const [{ installed, customMcp, names }, catalog, connections] = await Promise.all([
      this.availableServices(), this.providerCatalog(), this.connectionList(),
    ]);
    const connectionsByService = new Map();
    for (const connection of connections) {
      const list = connectionsByService.get(connection.service) ?? [];
      list.push(connection);
      connectionsByService.set(connection.service, list);
    }
    const catalogByService = new Map(catalog.map((entry) => [entry.service, entry]));
    const connectors = [];
    for (const [service, source] of names) {
      const provider = catalogByService.get(service);
      // An enabled custom entry package recorded as failed by the current runtime
      // generation is shown as load_failed, never as disabled or available.
      const failure = source.package && source.package.enabled !== false && !source.package.builtinService
        ? this.loadFailure(service)
        : undefined;
      if (failure) {
        connectors.push({
          ...packageSummary(service, source.package, "custom"),
          status: "load_failed",
          loadError: failure,
        });
        continue;
      }
      if (!provider) {
        if (source.package) {
          connectors.push({
            ...packageSummary(service, source.package, source.kind),
            status: "disabled",
          });
        }
        continue;
      }
      const serviceConnections = connectionsByService.get(service) || [];
      const enabledConnections = serviceConnections.filter((item) => item.enabled !== false);
      const connection = serviceConnections.find((item) => item.default) || serviceConnections.find((item) => item.connectionName === "default");
      const configured = enabledConnections.some((item) => item.configured);
      const noAuth = (provider.authTypes || []).includes("no_auth");
      const mcp = source.kind === "mcp" ? source.service : customMcp.find((item) => item.service === service);
      const disabled = mcp ? mcp.enabled === false : source.package?.enabled === false;
      const checkError = enabledConnections.map(connectionCheckError).find(Boolean);
      const status = connectorStatus({
        disabled, checkError: mcp?.syncError || checkError, configured, noAuth,
      });
      connectors.push({
        service,
        displayName: provider.displayName || service,
        description: provider.description,
        categories: provider.categories || [],
        homepageUrl: provider.homepageUrl,
        authTypes: provider.authTypes || [],
        authLabels: (provider.authTypes || []).map(authLabel),
        actionCount: Array.isArray(provider.actions) ? provider.actions.length : 0,
        connection: connection ? this.publicConnection(connection) : undefined,
        connections: serviceConnections.map((item) => this.publicConnection(item)),
        status,
        kind: source.kind,
        version: source.package?.version,
        source: source.package?.source,
        endpoint: mcp?.endpoint,
        syncError: mcp?.syncError,
      });
    }
    return connectors.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  /** Load failure recorded by the RuntimeManager for the current runtime generation. */
  loadFailure(service) {
    const failure = this.runtime?.loadFailure?.(service);
    if (!failure) return undefined;
    return {
      code: typeof failure.code === "string" && failure.code ? failure.code : "package_load_failed",
      message: typeof failure.message === "string" && failure.message ? failure.message : "Provider 包加载失败。",
    };
  }

  publicConnection(connection) {
    return {
      connectionName: connection.connectionName,
      enabled: connection.enabled !== false,
      default: Boolean(connection.default),
      configured: Boolean(connection.configured),
      authType: connection.authType,
      virtual: Boolean(connection.virtual),
      profile: connection.profile ? {
        displayName: connection.profile.displayName,
        accountId: connection.profile.accountId,
        grantedScopes: connection.profile.grantedScopes || [],
      } : undefined,
      status: connection.status,
      healthCheckedAt: connection.healthCheckedAt,
      healthErrorCode: connection.healthErrorCode,
    };
  }

  async detail(service) {
    if (!isServiceId(service)) throw this.httpError(404, "connector_not_found", "连接器不存在。");
    const { installed, customMcp, names } = await this.availableServices();
    const source = names.get(service);
    const packageEntry = installed.find((entry) => entry.service === service || entry.builtinService === service);
    const mcp = customMcp.find((entry) => entry.service === service);
    if (!source && !packageEntry && !mcp) throw this.httpError(404, "connector_not_found", "连接器不存在。");
    const packageSource = packageEntry
      ? (await this.packages.listBundled()).find((entry) => entry.service === packageEntry.service)
      : undefined;
    const packageDetail = packageEntry ? this.withBundled(packageEntry, packageSource) : undefined;
    // Enabled custom entry package that failed to load in this runtime generation:
    // return package-only detail instead of depending on a runtime provider.
    const loadFailure = packageEntry && packageEntry.service === service && !packageEntry.builtinService && packageEntry.enabled
      ? this.loadFailure(service)
      : undefined;
    if (loadFailure) {
      return {
        service,
        displayName: packageEntry.displayName,
        loadFailedPackage: true,
        loadError: loadFailure,
        package: packageDetail,
      };
    }
    let provider;
    try {
      provider = await this.runtime.json(`/api/providers/${encodeURIComponent(service)}?locale=zh-CN`);
    } catch (error) {
      if (packageEntry && !packageEntry.enabled) {
        return {
          service,
          displayName: packageEntry.displayName,
          disabledPackage: true,
          package: packageDetail,
        };
      }
      throw error;
    }
    let setup;
    try { setup = await this.runtime.json(`/v1/providers/${encodeURIComponent(service)}/setup?locale=zh-CN`); }
    catch { setup = { auth: provider.auth || [] }; }
    const serviceConnections = (await this.connectionList()).filter((item) => item.service === service);
    const enabledConnections = serviceConnections.filter((item) => item.enabled !== false);
    const connection = serviceConnections.find((item) => item.default) || serviceConnections.find((item) => item.connectionName === "default");
    // Runtime setup omits some raw auth metadata (e.g. OAuth auth.description). Merge the
    // Provider definition for onboarding guidance that the setup serializer drops.
    const rawAuthByType = new Map((provider.auth || []).map((auth) => [auth.type, auth]));
    const authMethods = (setup.data?.auth || setup.auth || provider.auth || []).map((auth) => {
      const raw = rawAuthByType.get(auth.type);
      return {
        ...auth,
        ...(auth.description === undefined && raw?.description ? { description: raw.description } : {}),
        label: auth.label || raw?.label || authLabel(auth.type),
        requiresClientConfig: auth.type === "oauth2",
      };
    });
    let oauthClient = setup.data?.oauthClient;
    if (authMethods.some((auth) => auth.type === "oauth2")) {
      try {
        // Setup omits saved client fields; merge the runtime summary (which never
        // contains secrets) so the console can prefill clientId and non-secret extras.
        const configs = await this.runtime.json("/api/oauth/configs");
        const config = Array.isArray(configs) ? configs.find((entry) => entry.service === service) : undefined;
        if (config) {
          const oauthAuth = authMethods.find((auth) => auth.type === "oauth2");
          oauthClient = {
            ...(oauthClient || {}),
            configured: Boolean(config.configured),
            customClientAvailable: Boolean(config.customClientAvailable),
            expectedRedirectUri: config.expectedRedirectUri || oauthClient?.expectedRedirectUri,
            missingFields: Array.isArray(config.missingFields) ? config.missingFields : (oauthClient?.missingFields || []),
            clientId: typeof config.clientId === "string" ? config.clientId : null,
            redirectUri: typeof config.redirectUri === "string" ? config.redirectUri : null,
            requestedScopes: Array.isArray(config.requestedScopes) ? config.requestedScopes : null,
            extra: safeOAuthExtra(oauthAuth, config.extra),
          };
        }
      } catch (error) {
        this.logger?.warn("oauth_config_summary_unavailable", { service, errorCode: error?.code });
      }
    }
    const noAuth = (provider.authTypes || []).includes("no_auth");
    const disabled = mcp ? mcp.enabled === false : packageEntry?.enabled === false;
    const checkError = enabledConnections.map(connectionCheckError).find(Boolean);
    const status = connectorStatus({
      disabled, checkError: mcp?.syncError || checkError, configured: enabledConnections.some((item) => item.configured), noAuth,
    });
    return {
      service,
      displayName: provider.displayName || packageEntry?.displayName || service,
      status,
      description: provider.description,
      categories: provider.categories || [],
      homepageUrl: provider.homepageUrl,
      authTypes: provider.authTypes || [],
      authMethods,
      // Only an explicit package declaration counts as "validated": runtime validation
      // is performed by Provider credentialValidators, not by auth.testAction metadata.
      // Packages that do not declare it are shown as 未验证 rather than inferring a
      // capability the runtime may not have.
      credentialValidation: Boolean(!mcp && packageEntry?.credentialValidation === true),
      help: packageEntry?.help,
      oauthClient,
      actions: (provider.actions || []).map((action) => ({
        id: action.id,
        name: action.name,
        description: action.description,
        operationType: action.operationType,
        requiredScopes: action.requiredScopes || [],
      })),
      actionCount: (provider.actions || []).length,
      connection: connection ? this.publicConnection(connection) : undefined,
      connections: serviceConnections.map((item) => this.publicConnection(item)),
      package: packageDetail,
      customMcp: mcp ? this.publicMcp(mcp) : undefined,
      kind: source?.kind || (packageEntry ? (packageEntry.builtinService ? "builtin" : "custom") : "mcp"),
    };
  }

  withBundled(entry, bundled) {
    if (!bundled) return this.publicPackage(entry);
    return this.publicPackage({
      ...entry,
      bundledVersion: bundled.version,
      bundledChecksum: bundled.checksum,
      updateAvailable: bundled.version !== entry.version || bundled.checksum !== entry.checksum,
    });
  }

  publicPackage(entry) {
    return {
      service: entry.service,
      builtinService: entry.builtinService,
      displayName: entry.displayName,
      version: entry.version,
      entry: entry.entry,
      source: entry.source,
      providerReference: entry.providerReference,
      license: entry.license,
      credentialValidation: entry.credentialValidation,
      help: entry.help,
      enabled: entry.enabled,
      checksum: entry.checksum,
      installedAt: entry.installedAt,
      bundledVersion: entry.bundledVersion,
      bundledChecksum: entry.bundledChecksum,
      updateAvailable: entry.updateAvailable,
    };
  }

  publicMcp(entry) {
    return {
      service: entry.service,
      displayName: entry.displayName,
      endpoint: entry.endpoint,
      transport: entry.transport,
      allowLoopback: entry.allowLoopback === true,
      enabled: entry.enabled,
      auth: entry.auth,
      syncedAt: entry.syncedAt,
      syncError: entry.syncError,
      actionCount: (entry.actions || []).length,
      credentialValidation: false,
    };
  }

  httpError(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
  }

  async saveConnection(service, body) {
    if (!body || typeof body !== "object") throw this.httpError(400, "invalid_input", "请求体必须是 JSON 对象。");
    if (!body.authType) throw this.httpError(400, "invalid_input", "authType 是必需的。");
    if (body.authType === "oauth2") throw this.httpError(400, "invalid_input", "OAuth 连接请通过授权流程完成。");
    try {
      const connection = await this.runtime.json(`/api/connections/${encodeURIComponent(service)}`, {
        method: "PUT",
        body: {
          authType: body.authType,
          values: body.values || {},
          ...(typeof body.connectionName === "string" && body.connectionName.trim() ? { connectionName: body.connectionName.trim() } : {}),
        },
      });
      this.logger.info("connection_saved", { service, connectionName: connection.connectionName, authType: body.authType });
      return this.publicConnection(connection);
    } catch (error) {
      this.logger.warn("connection_failed", { service, authType: body.authType, errorCode: error.code });
      throw this.upstreamError(error, "连接保存失败");
    }
  }

  async deleteConnection(service, connectionName) {
    try {
      const result = await this.runtime.json(`/api/connections/${encodeURIComponent(service)}`, {
        method: "DELETE",
        body: { revoke: false, ...(connectionName ? { connectionName } : {}) },
      });
      this.logger.info("connection_deleted", { service, connectionName: result.connectionName || connectionName });
      return result;
    } catch (error) {
      throw this.upstreamError(error, "连接删除失败");
    }
  }

  async deleteConnections(service) {
    const connections = (await this.connectionList()).filter((item) => item.service === service && item.configured);
    for (const connection of connections) {
      try {
        await this.deleteConnection(service, connection.connectionName);
      } catch (error) {
        this.logger.warn("connection_delete_failed", { service, connectionName: connection.connectionName, errorCode: error?.code });
      }
    }
  }

  async setConnectionEnabled(service, connectionName, enabled) {
    const result = await this.runtime.json(`/api/connections/${encodeURIComponent(service)}`, {
      method: "PATCH", body: { connectionName, enabled },
    });
    return this.publicConnection(result);
  }

  async checkConnection(service, connectionName) {
    try {
      const query = connectionName ? `?connectionName=${encodeURIComponent(connectionName)}` : "";
      return await this.runtime.json(`/api/connections/${encodeURIComponent(service)}/check${query}`, {
        method: "POST", body: {}, signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
      });
    } catch (error) {
      throw this.upstreamError(error, "连接检查失败");
    }
  }

  async saveOAuthConfig(service, body) {
    if (!body?.clientId || typeof body.clientId !== "string") throw this.httpError(400, "invalid_input", "clientId 是必需的。");
    try {
      const result = await this.runtime.json(`/api/oauth/configs/${encodeURIComponent(service)}`, {
        method: "PUT",
        body: {
          clientId: body.clientId,
          ...(body.clientSecret ? { clientSecret: body.clientSecret } : {}),
          ...(body.requestedScopes !== undefined ? { requestedScopes: body.requestedScopes } : {}),
          ...(body.redirectUri ? { redirectUri: body.redirectUri } : {}),
          ...(body.extra ? { extra: body.extra } : {}),
          ...(body.secretExtra ? { secretExtra: body.secretExtra } : {}),
        },
      });
      this.logger.info("oauth_config_saved", { service });
      return result;
    } catch (error) {
      throw this.upstreamError(error, "OAuth 客户端配置保存失败");
    }
  }

  async startOAuth(service, body = {}) {
    try {
      const result = await this.runtime.json("/api/oauth/authorizations", {
        method: "POST",
        body: {
          service,
          ...(body.connectionName ? { connectionName: body.connectionName } : {}),
          ...(body.requestedScopes ? { requestedScopes: body.requestedScopes } : {}),
          ...(body.authorizationOptionIds ? { authorizationOptionIds: body.authorizationOptionIds } : {}),
        },
      });
      this.logger.info("oauth_started", { service });
      return result;
    } catch (error) {
      throw this.upstreamError(error, "OAuth 授权启动失败");
    }
  }

  async addMcpService(body) {
    if (!body || typeof body !== "object") throw this.httpError(400, "invalid_input", "请求体必须是 JSON 对象。");
    const payload = {
      displayName: body.displayName,
      endpoint: body.endpoint,
      transport: body.transport || "streamable_http",
      auth: body.auth || { type: "none" },
      ...(typeof body.allowLoopback === "boolean" ? { allowLoopback: body.allowLoopback } : {}),
      ...(body.service ? { service: body.service } : {}),
    };
    try {
      const service = await this.runtime.json("/api/custom-mcp", { method: "POST", body: payload });
      this.logger.info("mcp_service_added", { service: service.service });
      return service;
    } catch (error) {
      throw this.upstreamError(error, "远端 MCP 服务添加失败");
    }
  }

  async updateMcpService(service, body) {
    if (!body || typeof body !== "object") throw this.httpError(400, "invalid_input", "请求体必须是 JSON 对象。");
    const current = (await this.customMcpServices()).find((entry) => entry.service === service);
    if (!current) throw this.httpError(404, "connector_not_found", "远端 MCP 服务不存在。");
    const payload = {
      displayName: typeof body.displayName === "string" && body.displayName.trim() ? body.displayName : current.displayName,
      enabled: typeof body.enabled === "boolean" ? body.enabled : current.enabled,
      ...(typeof body.allowLoopback === "boolean" ? { allowLoopback: body.allowLoopback } : {}),
    };
    try {
      return await this.runtime.json(`/api/custom-mcp/${encodeURIComponent(service)}`, { method: "PATCH", body: payload });
    } catch (error) {
      throw this.upstreamError(error, "远端 MCP 服务更新失败");
    }
  }

  async syncMcpService(service, { test = false, quiet = false, signal } = {}) {
    try {
      const result = await this.runtime.json(`/api/custom-mcp/${encodeURIComponent(service)}/sync`, { method: "POST", body: {}, signal });
      if (!quiet) this.logger.info(test ? "mcp_service_tested" : "mcp_service_synced", { service, actions: result.actions?.length || 0 });
      return test ? { tested: true, syncError: result.syncError || null, actionCount: (result.actions || []).length, service: result.service } : result;
    } catch (error) {
      throw this.upstreamError(error, test ? "远端 MCP 连接测试失败" : "远端 MCP 工具同步失败");
    }
  }

  async checkConnectorHealth(reason) {
    const [records, connections] = await Promise.all([this.customMcpServices(), this.connectionList()]);
    const mcpServices = new Set(records.map((record) => record.service));
    const providerCandidates = connections.filter((connection) => connection.configured
      && connection.enabled !== false && connection.authType !== "no_auth" && !mcpServices.has(connection.service));
    let providerChecked = 0;
    let providerFailed = 0;
    for (const connection of providerCandidates) {
      try {
        const result = await this.runtime.json(`/api/connections/${encodeURIComponent(connection.service)}/check?connectionName=${encodeURIComponent(connection.connectionName)}`, {
          method: "POST", body: {}, signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
        });
        if (result?.checked) {
          providerChecked += 1;
          if (!result.ok) providerFailed += 1;
        }
      } catch (error) {
        providerFailed += 1;
        this.logger.warn("credential_health_check_failed", { service: connection.service, connectionName: connection.connectionName, errorCode: error?.code });
      }
    }
    const configured = new Set(connections.filter((connection) => connection.configured && connection.enabled !== false).map((connection) => connection.service));
    const mcpCandidates = records.filter((record) => record.enabled !== false
      && (record.auth?.type === "none" || configured.has(record.service)));
    let mcpFailed = 0;
    for (const record of mcpCandidates) {
      try {
        const result = await this.syncMcpService(record.service, { quiet: true, signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS) });
        if (result?.syncError) mcpFailed += 1;
      } catch (error) {
        mcpFailed += 1;
        this.logger.warn("mcp_health_sync_failed", { service: record.service, errorCode: error?.code });
      }
    }
    if (providerCandidates.length || mcpCandidates.length) {
      this.logger.info("connector_health_checked", {
        reason,
        providersChecked: providerChecked,
        providerFailed,
        mcpChecked: mcpCandidates.length,
        mcpFailed,
      });
    }
    return { providersChecked: providerChecked, providerFailed, mcpChecked: mcpCandidates.length, mcpFailed };
  }

  refreshConnectorHealth({ reason = "manual" } = {}) {
    if (this.healthCheck) return this.healthCheck;
    this.healthCheck = this.checkConnectorHealth(reason).finally(() => { this.healthCheck = undefined; });
    return this.healthCheck;
  }

  async deleteMcpService(service) {
    await this.deleteConnections(service);
    try {
      await this.runtime.json(`/api/custom-mcp/${encodeURIComponent(service)}`, { method: "DELETE" });
      this.logger.info("mcp_service_deleted", { service });
    } catch (error) {
      throw this.upstreamError(error, "远端 MCP 服务删除失败");
    }
  }

  async enableConnector(service) {
    const { installed, customMcp } = await this.availableServices();
    const mcp = customMcp.find((entry) => entry.service === service);
    if (mcp) {
      const updated = await this.updateMcpService(service, { enabled: true });
      return { kind: "mcp", service: updated.service, enabled: updated.enabled };
    }
    const packageEntry = installed.find((entry) => entry.service === service || entry.builtinService === service);
    if (!packageEntry) throw this.httpError(404, "connector_not_found", "连接器不存在。");
    await this.packages.setEnabled(packageEntry.service, true);
    await this.runtime.restart();
    return { kind: "package", service: packageEntry.service, enabled: true };
  }

  async disableConnector(service) {
    const { installed, customMcp } = await this.availableServices();
    const mcp = customMcp.find((entry) => entry.service === service);
    if (mcp) {
      const updated = await this.updateMcpService(service, { enabled: false });
      return { kind: "mcp", service: updated.service, enabled: updated.enabled };
    }
    const packageEntry = installed.find((entry) => entry.service === service || entry.builtinService === service);
    if (!packageEntry) throw this.httpError(404, "connector_not_found", "连接器不存在。");
    await this.packages.setEnabled(packageEntry.service, false);
    await this.runtime.restart();
    return { kind: "package", service: packageEntry.service, enabled: false };
  }

  async installPackageFromPath(path) {
    const installed = await this.packages.installDirectory(path);
    await this.runtime.restart();
    return this.publicPackage(installed);
  }

  async installPackageFromZip(buffer) {
    const installed = await this.packages.installZip(buffer);
    await this.runtime.restart();
    return this.publicPackage(installed);
  }

  async uninstallPackage(service) {
    const installed = await this.packages.readInstalled(service);
    if (!installed) throw this.httpError(404, "connector_not_found", "Provider 包不存在。");
    const providerService = installed.builtinService || installed.service;
    await this.deleteConnections(providerService);
    await this.packages.uninstall(service);
    await this.runtime.restart();
    return { service, removed: true };
  }

  async packageList() {
    const [installed, bundled] = await Promise.all([this.packages.list(), this.packages.listBundled()]);
    const bundledByService = new Map(bundled.map((entry) => [entry.service, entry]));
    return {
      installed: installed.map((entry) => this.withBundled(entry, bundledByService.get(entry.service))),
      available: bundled.map((entry) => this.publicPackage({ ...entry, enabled: undefined })),
    };
  }

  /**
   * Export an installed or bundled Provider package as a zip. Reads the package
   * directory only: it never touches the runtime, imports the Provider entry, or
   * changes connections/package state.
   */
  async exportPackage(service, source) {
    // PackageManager.exportPackage owns service/source validation; the edge route
    // already rejects path-invalid services with 404 before reaching this adapter.
    const exported = await this.packages.exportPackage(service, source);
    this.logger?.info("package_exported", { service: exported.service, source, version: exported.version });
    return exported;
  }

  upstreamError(error, fallback) {
    const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 502;
    // Runtime error envelopes are provider-safe and actionable (e.g. credential
    // verification diagnostics or OAuth/MCP setup hints). Network failures and
    // unstructured failures keep the local fallback so no raw upstream body or
    // transport error reaches the browser.
    const runtimeMessage = error.body?.error?.message;
    const safeMessage = typeof runtimeMessage === "string" ? runtimeMessage.trim() : "";
    const message = safeMessage && safeMessage.length <= 300 && !/[\r\n]/.test(safeMessage) ? safeMessage : fallback;
    const safe = new Error(message);
    safe.status = status;
    safe.code = error.code || "upstream_failed";
    return safe;
  }
}
