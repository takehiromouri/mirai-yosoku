class Mutex {
  private queue: Array<() => void> = [];

  private locked = false;

  public async lock(): Promise<() => void> {
    await new Promise<void>((resolve) => {
      const unlock = (): void => {
        this.locked = true;
        resolve();
      };

      if (!this.locked) {
        unlock();
        return;
      }

      this.queue.push(unlock);
    });

    return () => {
      const next = this.queue.shift();
      if (next) {
        next();
        return;
      }

      this.locked = false;
    };
  }
}

export class LockManager {
  private readonly mutexes = new Map<string, Mutex>();

  public async withLocks<T>(keys: string[], task: () => Promise<T> | T): Promise<T> {
    const uniqueKeys = [...new Set(keys)].sort();
    const releases: Array<() => void> = [];

    try {
      for (const key of uniqueKeys) {
        const mutex = this.mutexes.get(key) ?? new Mutex();
        this.mutexes.set(key, mutex);
        releases.push(await mutex.lock());
      }

      return await task();
    } finally {
      while (releases.length > 0) {
        const release = releases.pop();
        release?.();
      }
    }
  }
}
