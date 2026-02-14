import { AppError } from './errors.js';
import { createId } from './utils.js';
export class FixedWindowRateLimiter {
    state;
    constructor(state) {
        this.state = state;
    }
    consume(key, rules, nowEpochSeconds) {
        let retryAfter = 0;
        for (const rule of rules) {
            const windowStart = Math.floor(nowEpochSeconds / rule.windowSeconds) * rule.windowSeconds;
            const counterKey = `${rule.id}:${key}:${windowStart}`;
            const existing = this.state.rateLimitCounters.get(counterKey);
            if (existing && existing.count >= rule.max) {
                const secondsUntilReset = windowStart + rule.windowSeconds - nowEpochSeconds;
                retryAfter = Math.max(retryAfter, secondsUntilReset);
            }
        }
        if (retryAfter > 0) {
            throw new AppError('RATE_LIMITED', 'Too many requests.', 429, {
                retry_after_seconds: retryAfter
            });
        }
        for (const rule of rules) {
            const windowStart = Math.floor(nowEpochSeconds / rule.windowSeconds) * rule.windowSeconds;
            const counterKey = `${rule.id}:${key}:${windowStart}`;
            const existing = this.state.rateLimitCounters.get(counterKey);
            if (existing) {
                existing.count += 1;
                continue;
            }
            const counter = {
                id: createId(),
                key,
                windowSeconds: rule.windowSeconds,
                windowStartEpochSeconds: windowStart,
                count: 1
            };
            this.state.rateLimitCounters.set(counterKey, counter);
        }
    }
}
export const rateLimitRules = {
    userAuthSocial: [
        { id: 'auth.social.ip.minute', windowSeconds: 60, max: 10 },
        { id: 'auth.social.ip.hour', windowSeconds: 3600, max: 30 }
    ],
    userAuthRefresh: [{ id: 'auth.refresh.sid.hour', windowSeconds: 3600, max: 30 }],
    tradeExecute: [
        { id: 'trade.execute.user.minute', windowSeconds: 60, max: 20 },
        { id: 'trade.execute.user.day', windowSeconds: 86400, max: 200 }
    ],
    tradeQuote: [{ id: 'trade.quote.user.minute', windowSeconds: 60, max: 120 }],
    adminLogin: [{ id: 'admin.login.ip.minute', windowSeconds: 60, max: 10 }],
    adminRefresh: [{ id: 'admin.refresh.sid.hour', windowSeconds: 3600, max: 30 }],
    phoneStartByPhone: [
        { id: 'phone.start.phone.hour', windowSeconds: 3600, max: 3 },
        { id: 'phone.start.phone.day', windowSeconds: 86400, max: 10 }
    ],
    phoneStartByIp: [{ id: 'phone.start.ip.hour', windowSeconds: 3600, max: 10 }],
    adminWriteGeneral: [{ id: 'admin.write.general.hour', windowSeconds: 3600, max: 60 }],
    adminResolveCritical: [{ id: 'admin.write.resolve.hour', windowSeconds: 3600, max: 10 }]
};