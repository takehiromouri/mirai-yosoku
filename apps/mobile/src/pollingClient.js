export function startPolling(callback, intervalMs = 10_000) {
    const timer = setInterval(() => {
        void callback();
    }, intervalMs);
    return {
        stop() {
            clearInterval(timer);
        }
    };
}