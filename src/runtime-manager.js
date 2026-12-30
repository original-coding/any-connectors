import { createConnectorRuntime } from "@oomol-lab/open-connector";
import { getConnectorBuildOptions } from "@oomol-lab/open-connector/build";

export class RuntimeManager {
  constructor({ settings, packages, logger, config }) {
    this.settings = settings;
    this.packages = packages;
    this.logger = logger;
    this.config = config;
    this.runtime = undefined;
    this.prepared = undefined;
    // Per-package load failures from the current runtime generation, keyed by
    // service. Reset on every open()/close() so recovery clears stale state.
    this.loadFailures = new Map();
    this.queue = Promise.resolve();
  }

  /**
   * Run a lifecycle operation after all previously queued operations. A failed
   * operation must not poison the queue: later enable/disable/install/restore
   * calls still need to be able to reopen or stop the runtime.
   */
  enqueue(operation) {
    const result = this.queue.catch(() => {}).then(operation);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Serialize an operation that manages runtime close/open itself (backup, restore, reset). */
  runExclusive(operation) {
    return this.enqueue(operation);
  }

  async start() {
    return this.enqueue(() => this.open());
  }

  async restart() {
    return this.enqueue(async () => {
      await this.close();
      await this.open();
    });
  }

  /** Stop after previously queued lifecycle work has completed. */
  async stop() {
    return this.enqueue(() => this.close());
  }

  async open() {
    this.loadFailures = new Map();
    const loaded = await this.packages.loadEnabled();
    const prepared = await getConnectorBuildOptions({ providers: loaded.builtinServices });
    const assetsRoot = prepared.assets[0];
    const assets = {
      catalogDir: `${assetsRoot}/catalog/apps`,
      catalogIndexFile: `${assetsRoot}/catalog/apps-index.json`,
      schemaFile: `${assetsRoot}/schema.sql`,
    };
    try {
      this.runtime = await createConnectorRuntime({
        dataDir: `${this.config.dataDir}/runtime`,
        publicOrigin: this.config.publicOrigin,
        encryptionKey: this.settings.encryptionKey(),
        adminToken: this.settings.token(),
        runtimeToken: this.settings.token(),
        assets,
        customProviders: loaded.customProviders,
        logger: this.logger.runtimeLogger(),
        network: { allowPrivateNetwork: Boolean(this.config.allowPrivateNetwork), trustedHosts: this.config.trustedHosts || [] },
        runLimit: 0,
        lazySchemas: true,
        mcpServerVersion: this.config.version,
      });
    } catch (error) {
      await prepared.dispose();
      throw error;
    }
    this.prepared = prepared;
    this.loadFailures = new Map((loaded.loadFailures || []).map((failure) => [
      failure.service,
      { code: failure.code, message: failure.message },
    ]));
    this.logger.info("runtime_started", {
      enabledProviders: loaded.all.filter((entry) => entry.enabled).map((entry) => entry.service),
      loadedProviders: loaded.customProviders.map((provider) => provider.definition.service),
      failedProviders: [...this.loadFailures.keys()],
      builtinCount: loaded.builtinServices.length,
    });
  }

  /** Per-package load failure for the current runtime generation, or undefined. */
  loadFailure(service) {
    const failure = this.loadFailures.get(service);
    return failure ? { code: failure.code, message: failure.message } : undefined;
  }

  async close() {
    this.loadFailures = new Map();
    if (this.runtime) {
      try { await this.runtime.close(); } catch { /* already closed */ }
      this.runtime = undefined;
    }
    if (this.prepared) {
      try { await this.prepared.dispose(); } catch { /* temp files already gone */ }
      this.prepared = undefined;
    }
  }

  /**
   * Forward an already-authenticated edge request to the runtime unchanged.
   *
   * The target URL is always built from the configured publicOrigin, never from
   * the incoming request's origin, so the edge works behind a loopback proxy or
   * an in-process test mount. Method, query, headers, body, status and response
   * headers/body are passed through without buffering or rewriting.
   */
  async forward(request, { token } = {}) {
    if (!this.runtime) throw new Error("Runtime is not ready.");
    const url = new URL(request.url);
    const target = `${this.config.publicOrigin}${url.pathname}${url.search}`;
    const headers = new Headers(request.headers);
    if (token !== undefined) headers.set("authorization", `Bearer ${token}`);
    const init = { method: request.method, headers, redirect: "manual", signal: request.signal };
    if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
      init.body = request.body;
      init.duplex = "half";
    }
    return this.runtime.fetch(new Request(target, init));
  }

  async request(path, { method = "GET", body, headers = {}, signal } = {}) {
    if (!this.runtime) throw new Error("Runtime is not ready.");
    const requestHeaders = new Headers(headers);
    requestHeaders.set("authorization", `Bearer ${this.settings.token()}`);
    let payload;
    if (body !== undefined && !(body instanceof FormData) && !(body instanceof Uint8Array)) {
      requestHeaders.set("content-type", "application/json");
      payload = JSON.stringify(body);
    } else {
      payload = body;
    }
    const response = await this.runtime.fetch(new Request(`${this.config.publicOrigin}${path}`, {
      method, headers: requestHeaders, body: payload, signal,
    }));
    return response;
  }

  async json(path, options) {
    const response = await this.request(path, options);
    const text = await response.text();
    let parsed;
    try { parsed = text ? JSON.parse(text) : undefined; } catch { parsed = text; }
    if (!response.ok) {
      const error = new Error(parsed?.error?.message || parsed?.message || `Runtime request failed (${response.status}).`);
      error.status = response.status;
      error.code = parsed?.error?.code || parsed?.errorCode;
      error.body = parsed;
      throw error;
    }
    return parsed;
  }
}
