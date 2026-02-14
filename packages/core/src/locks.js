class Mutex {
    queue = [];
    locked = false;
    async lock() {
        await new Promise((resolve) => {
            const unlock = () => {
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
    mutexes = new Map();
    async withLocks(keys, task) {
        const uniqueKeys = [...new Set(keys)].sort();
        const releases = [];
        try {
            for (const key of uniqueKeys) {
                const mutex = this.mutexes.get(key) ?? new Mutex();
                this.mutexes.set(key, mutex);
                releases.push(await mutex.lock());
            }
            return await task();
        }
        finally {
            while (releases.length > 0) {
                const release = releases.pop();
                release?.();
            }
        }
    }
}