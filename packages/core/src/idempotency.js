import { AppError } from './errors.js';
import { nowUtcIso } from './time.js';
import { bodyHash } from './utils.js';
export class IdempotencyStore {
    state;
    constructor(state) {
        this.state = state;
    }
    start(scope, key, requestBody) {
        const normalizedHash = bodyHash(requestBody);
        const lookupKey = `${scope}:${key}`;
        const existing = this.state.idempotencyRecords.get(lookupKey);
        if (existing) {
            if (existing.requestHash !== normalizedHash) {
                throw new AppError('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY', 'Idempotency key reused with a different request body.', 409);
            }
            return {
                replay: true,
                statusCode: existing.statusCode,
                body: existing.responseBody
            };
        }
        return {
            replay: false,
            requestHash: normalizedHash
        };
    }
    finish(scope, key, requestHash, statusCode, responseBody) {
        const record = {
            key,
            scope,
            requestHash,
            statusCode,
            responseBody,
            createdAt: nowUtcIso()
        };
        this.state.idempotencyRecords.set(`${scope}:${key}`, record);
    }
}