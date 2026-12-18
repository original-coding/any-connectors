import { ExecutionError } from "../core/execution-error.js";
import { withRuntimeExecution } from "../core/runtime-execution.js";
import { withSubscription } from "./subscriptions.js";
export class TriggerMaintenance {
    options;
    shutdown = new AbortController();
    pending;
    timer;
    constructor(options) {
        this.options = options;
    }
    async list(scope) {
        return (await this.options.store.list(scope))
            .filter((record) => record.mode !== "resource-set")
            .map((record) => ({
            id: record.id,
            mode: record.mode,
            tokenId: record.tokenId,
            connectionId: record.connectionId,
            providerAccountId: record.providerAccountId,
            triggerId: record.triggerId,
            requestKey: record.requestKey,
            status: record.status,
            reconcileAt: record.reconcileAt,
        }));
    }
    async cancel(id, signal) {
        let status = "deleting";
        await withSubscription(this.options.store, id, signal, async (record, save) => {
            if (record.mode === "resource-set")
                throw new ExecutionError("invalid_input", "Cancel the owning resource subscriptions.");
            if (record.status === "deleted" || record.status === "abandoned") {
                status = record.status;
                return;
            }
            record.status = "deleting";
            await save();
            await this.options.runner.cleanup(record, save, signal);
            status = record.status;
        });
        return status;
    }
    async abandon(id, signal) {
        await withSubscription(this.options.store, id, signal, async (record, save) => {
            if (record.mode === "resource-set")
                throw new ExecutionError("invalid_input", "Abandon the owning resource subscriptions.");
            if (record.status === "deleted" || record.status === "abandoned")
                return;
            if (record.mode === "resource")
                await this.options.runner.abandonResource(record, signal);
            record.status = "abandoned";
            await save();
        });
    }
    run() {
        if (this.shutdown.signal.aborted)
            return Promise.resolve();
        this.pending ??= withRuntimeExecution(this.options, { operation: "runtime" }, () => this.runBatch())
            .catch(() => {
            this.options.logger?.warn({ errorCode: "trigger_cleanup_failed" }, "Trigger cleanup batch failed; pending work is retained");
        })
            .finally(() => {
            this.pending = undefined;
        });
        return this.pending;
    }
    start() {
        if (this.timer || this.pending || this.shutdown.signal.aborted)
            return;
        const tick = () => {
            void this.run().finally(() => {
                if (this.shutdown.signal.aborted)
                    return;
                this.timer = setTimeout(tick, 60_000);
                this.timer.unref?.();
            });
        };
        tick();
    }
    async close() {
        this.shutdown.abort();
        clearTimeout(this.timer);
        await this.pending;
    }
    async runBatch() {
        const deadline = Date.now() + 50_000;
        const records = await this.options.store.listFlowTriggersForMaintenance(Date.now(), 10);
        for (const candidate of records) {
            if (this.shutdown.signal.aborted || Date.now() >= deadline)
                return;
            const signal = AbortSignal.any([
                this.shutdown.signal,
                AbortSignal.timeout(Math.max(1, Math.min(45_000, deadline - Date.now()))),
            ]);
            try {
                await withSubscription(this.options.store, candidate.id, signal, async (record, save) => {
                    if (record.status === "deleted" || record.status === "abandoned")
                        return;
                    const token = (await this.options.tokens.list()).find((token) => token.id === record.tokenId);
                    const runtime = await this.options.runtimePolicy.get();
                    const policy = this.options.deploymentPolicy.createSnapshot(runtime?.rules, token, runtime?.updatedAt);
                    if (record.status === "active" &&
                        token &&
                        policy.evaluateTrigger(record.triggerId).allowed &&
                        policy.evaluateConnection(await this.options.connections.getConnectionGrantTarget(record.connectionId))
                            .allowed) {
                        await save();
                        return;
                    }
                    record.status = "deleting";
                    await save();
                    try {
                        await this.options.runner.cleanup(record, save, signal);
                    }
                    catch (error) {
                        if (!signal.aborted)
                            await save();
                        throw error;
                    }
                });
            }
            catch {
                this.options.logger?.warn({ subscriptionId: candidate.id, errorCode: "trigger_cleanup_failed" }, "Trigger subscription cleanup failed; pending work is retained");
            }
        }
    }
}
