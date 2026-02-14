export interface PollingSubscription {
  stop(): void;
}

export function startPolling(callback: () => Promise<void>, intervalMs = 10_000): PollingSubscription {
  const timer = setInterval(() => {
    void callback();
  }, intervalMs);

  return {
    stop(): void {
      clearInterval(timer);
    }
  };
}
