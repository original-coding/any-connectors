/** Stop a caller's wait without cancelling shared work; optionally handle its late result. */
export function waitForSignal(pending, signal, onLate) {
    if (!signal)
        return pending;
    return new Promise((resolve, reject) => {
        let cancelled = false;
        const abort = () => {
            cancelled = true;
            reject(signal.reason);
        };
        if (signal.aborted)
            abort();
        else
            signal.addEventListener("abort", abort, { once: true });
        void pending.then((value) => {
            signal.removeEventListener("abort", abort);
            if (cancelled)
                onLate?.(value);
            else
                resolve(value);
        }, (error) => {
            signal.removeEventListener("abort", abort);
            reject(error);
        });
    });
}
