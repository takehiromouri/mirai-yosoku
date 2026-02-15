import { DEFAULT_B_POINTS, FORBIDDEN_ANALYTICS_FIELDS, INITIAL_GRANT_POINTS, MAX_B_POINTS, MAX_SHARES_PER_TRADE, MAX_SHARES_PER_USER_PER_MARKET, MIN_B_POINTS, MIN_SHARES_PER_TRADE, PAYOUT_POINTS_PER_SHARE, REQUIRED_ANALYTICS_FIELDS } from './constants.js';
import { hashRefreshToken, issueTokens } from './auth.js';
import { isRegisteredAnalyticsEvent } from './analyticsCatalog.js';
import { resolveConfig } from './config.js';
import { AppError } from './errors.js';
import { IdempotencyStore } from './idempotency.js';
import { computeBuyCost, computeSellProceeds, maxLossPoints, normalizePricePoints, priceForOption, voidPayoutForShares } from './lmsr.js';
import { FixedWindowRateLimiter, rateLimitRules } from './rateLimit.js';
import { createInitialState } from './state.js';
import { addMinutes, calculateAgeInJst, nowUnixSeconds, nowUtcIso, toJstDayStart } from './time.js';
import { canonicalUrl, createId, maskPhone, parseDomain, sha256 } from './utils.js';

const categoryJaBySlug = {
    sports: 'スポーツ',
    sport: 'スポーツ',
    politics: '政治',
    political: '政治',
    culture: '文化',
    weather: '天気',
    climate: '気候',
    economy: '経済',
    economic: '経済',
    finance: '経済',
    entertainment: 'エンタメ',
    top: 'トップ'
};

function normalizeCategoryToJapanese(input) {
    const raw = typeof input === 'string' ? input.trim() : '';
    if (!raw) {
        return 'トップ';
    }
    const mapped = categoryJaBySlug[raw.toLowerCase()];
    if (mapped) {
        return mapped;
    }
    return raw;
}

export class Phase1Engine {
    state;
    config;
    idempotency;
    rateLimiter;
    nowProvider;
    lastHousekeepingAtUnixSeconds;
    constructor(configOverrides = {}) {
        this.config = resolveConfig(configOverrides);
        this.state = createInitialState();
        this.idempotency = new IdempotencyStore(this.state);
        this.rateLimiter = new FixedWindowRateLimiter(this.state);
        this.nowProvider = () => new Date();
        this.lastHousekeepingAtUnixSeconds = 0;
    }
    setNowProvider(nowProvider) {
        this.nowProvider = nowProvider;
    }
    now() {
        return this.nowProvider();
    }
    createRequestId() {
        return createId();
    }
    scopeFrom(operation, subject) {
        return `${operation}:${subject}`;
    }
    withIdempotency(scope, idempotencyKey, body, handler) {
        const normalizedBody = this.normalizeIdempotencyBody(body);
        const start = this.idempotency.start(scope, idempotencyKey, normalizedBody);
        if (start.replay) {
            return {
                statusCode: start.statusCode,
                body: start.body
            };
        }
        const result = handler();
        this.idempotency.finish(scope, idempotencyKey, start.requestHash, result.statusCode, result.body);
        return result;
    }
    normalizeIdempotencyBody(body) {
        if (Array.isArray(body)) {
            return body.map((item) => this.normalizeIdempotencyBody(item));
        }
        if (body && typeof body === 'object') {
            const entries = Object.entries(body)
                .filter(([key]) => key !== 'requestId' && key !== 'request_id')
                .map(([key, value]) => [key, this.normalizeIdempotencyBody(value)]);
            return Object.fromEntries(entries);
        }
        return body;
    }
    requireUser(userId) {
        const user = this.state.users.get(userId);
        if (!user) {
            throw new AppError('UNAUTHENTICATED', 'Missing user session.', 401);
        }
        if (user.banned) {
            throw new AppError('UNAUTHORIZED', 'User is banned.', 403);
        }
        return user;
    }
    requireAdmin(adminId, allowedRoles) {
        const admin = this.state.adminUsers.get(adminId);
        if (!admin) {
            throw new AppError('UNAUTHENTICATED', 'Missing admin session.', 401);
        }
        if (!allowedRoles.includes(admin.role)) {
            throw new AppError('UNAUTHORIZED', 'Insufficient admin permissions.', 403);
        }
        return admin;
    }
    providerPayload(providerToken) {
        try {
            const parsed = JSON.parse(providerToken);
            if (!parsed.provider_user_id || typeof parsed.provider_user_id !== 'string') {
                throw new Error('missing provider_user_id');
            }
            return parsed;
        }
        catch {
            return {
                provider_user_id: providerToken
            };
        }
    }
    userLedgerAccount(userId) {
        const accountId = `ledger:user:${userId}`;
        const existing = this.state.ledgerAccounts.get(accountId);
        if (existing) {
            return existing;
        }
        const account = {
            id: accountId,
            type: 'user',
            userId,
            marketId: null
        };
        this.state.ledgerAccounts.set(account.id, account);
        return account;
    }
    platformLedgerAccount() {
        const account = this.state.ledgerAccounts.get('ledger:platform');
        if (!account) {
            throw new Error('platform account missing');
        }
        return account;
    }
    marketReserveAccount(marketId) {
        const accountId = `ledger:market:${marketId}`;
        const existing = this.state.ledgerAccounts.get(accountId);
        if (existing) {
            return existing;
        }
        const account = {
            id: accountId,
            type: 'market_reserve',
            userId: null,
            marketId
        };
        this.state.ledgerAccounts.set(account.id, account);
        return account;
    }
    ledgerBalance(accountId) {
        return this.state.ledgerBalanceByAccountId.get(accountId) ?? 0;
    }
    appendLedgerEntry(input) {
        if (input.amount === 0) {
            throw new Error('ledger amount cannot be zero');
        }
        if (input.idempotencyKey) {
            const existingId = this.state.ledgerEntryIdByIdempotencyKey.get(input.idempotencyKey);
            const existing = existingId ? this.state.ledgerEntries.get(existingId) : null;
            if (existing) {
                return existing;
            }
            const discovered = [...this.state.ledgerEntries.values()].find((entry) => entry.idempotencyKey === input.idempotencyKey);
            if (discovered) {
                this.state.ledgerEntryIdByIdempotencyKey.set(input.idempotencyKey, discovered.id);
                return discovered;
            }
            if (existingId) {
                this.state.ledgerEntryIdByIdempotencyKey.delete(input.idempotencyKey);
            }
        }
        const entry = {
            id: createId(),
            accountId: input.accountId,
            amount: input.amount,
            type: input.type,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: input.idempotencyKey,
            reason: input.reason ?? null,
            createdAt: nowUtcIso(this.now())
        };
        this.state.ledgerEntries.set(entry.id, entry);
        if (entry.idempotencyKey) {
            this.state.ledgerEntryIdByIdempotencyKey.set(entry.idempotencyKey, entry.id);
        }
        const current = this.state.ledgerBalanceByAccountId.get(entry.accountId) ?? 0;
        this.state.ledgerBalanceByAccountId.set(entry.accountId, current + entry.amount);
        return entry;
    }
    transferPoints(input) {
        if (input.amount <= 0) {
            throw new Error('transfer amount must be positive');
        }
        const fromBalance = this.ledgerBalance(input.fromAccountId);
        const fromAccount = this.state.ledgerAccounts.get(input.fromAccountId);
        if (fromAccount?.type === 'market_reserve' || fromAccount?.type === 'platform_reserve') {
            if (fromBalance < input.amount) {
                throw new AppError('INSUFFICIENT_BALANCE', 'Reserve account lacks sufficient points.', 400, {
                    account_id: input.fromAccountId
                });
            }
        }
        this.appendLedgerEntry({
            accountId: input.fromAccountId,
            amount: -input.amount,
            type: input.type,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: `${input.idempotencyKeyBase}:debit`,
            reason: input.reason
        });
        this.appendLedgerEntry({
            accountId: input.toAccountId,
            amount: input.amount,
            type: input.type,
            referenceType: input.referenceType,
            referenceId: input.referenceId,
            idempotencyKey: `${input.idempotencyKeyBase}:credit`,
            reason: input.reason
        });
    }
    refreshProjectionForUser(userId) {
        const account = this.userLedgerAccount(userId);
        const signedTotal = this.ledgerBalance(account.id);
        const projection = {
            userId,
            pointsBalance: Math.max(signedTotal, 0),
            pointsDebt: Math.max(-signedTotal, 0),
            updatedAt: nowUtcIso(this.now()),
            signedLedgerTotal: signedTotal
        };
        this.state.balanceProjections.set(userId, projection);
        return projection;
    }
    refreshAllProjections() {
        for (const user of this.state.users.values()) {
            this.refreshProjectionForUser(user.id);
        }
    }
    refreshProjectionsForUsers(userIds) {
        for (const userId of new Set(userIds)) {
            if (this.state.users.has(userId)) {
                this.refreshProjectionForUser(userId);
            }
        }
    }
    userProjection(userId) {
        const projection = this.state.balanceProjections.get(userId);
        if (projection) {
            return projection;
        }
        return this.refreshProjectionForUser(userId);
    }
    adminAudit(input) {
        const log = {
            id: createId(),
            adminId: input.adminId,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId,
            reason: input.reason,
            requestId: input.requestId,
            diff: input.diff,
            createdAt: nowUtcIso(this.now())
        };
        this.state.adminAuditLogs.set(log.id, log);
        return log;
    }
    findJobByKey(jobKey) {
        const jobId = this.state.jobIdByJobKey.get(jobKey);
        if (jobId) {
            const job = this.state.jobs.get(jobId);
            if (job) {
                return job;
            }
            this.state.jobIdByJobKey.delete(jobKey);
        }
        const discovered = [...this.state.jobs.values()].find((job) => job.jobKey === jobKey);
        if (discovered) {
            this.state.jobIdByJobKey.set(jobKey, discovered.id);
        }
        return discovered;
    }
    enqueueJob(input) {
        const existing = this.findJobByKey(input.jobKey);
        const scheduledAt = input.scheduledAt ?? nowUtcIso(this.now());
        if (existing) {
            if (existing.status === 'queued' || existing.status === 'running' || existing.status === 'succeeded') {
                return existing;
            }
            existing.status = 'queued';
            existing.lastError = null;
            existing.updatedAt = nowUtcIso(this.now());
            existing.scheduledAt = scheduledAt;
            return existing;
        }
        const job = {
            id: createId(),
            jobKey: input.jobKey,
            jobType: input.jobType,
            payload: input.payload,
            status: 'queued',
            attempts: 0,
            maxAttempts: input.maxAttempts ?? 3,
            scheduledAt,
            startedAt: null,
            finishedAt: null,
            lastError: null,
            createdAt: nowUtcIso(this.now()),
            updatedAt: nowUtcIso(this.now())
        };
        this.state.jobs.set(job.id, job);
        this.state.jobIdByJobKey.set(job.jobKey, job.id);
        return job;
    }
    claimDueJobs(limit = 10) {
        const now = this.now();
        const dueJobs = [...this.state.jobs.values()]
            .filter((job) => job.status === 'queued' && new Date(job.scheduledAt) <= now)
            .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
            .slice(0, limit);
        for (const job of dueJobs) {
            job.status = 'running';
            job.startedAt = nowUtcIso(now);
            job.updatedAt = nowUtcIso(now);
        }
        return dueJobs;
    }
    completeJob(jobId) {
        const job = this.state.jobs.get(jobId);
        if (!job) {
            return;
        }
        job.status = 'succeeded';
        job.finishedAt = nowUtcIso(this.now());
        job.updatedAt = nowUtcIso(this.now());
    }
    failJob(jobId, errorMessage, delayMs = 0) {
        const job = this.state.jobs.get(jobId);
        if (!job) {
            return;
        }
        job.attempts += 1;
        job.lastError = errorMessage;
        job.updatedAt = nowUtcIso(this.now());
        if (job.attempts >= job.maxAttempts) {
            job.status = 'failed';
            job.finishedAt = nowUtcIso(this.now());
            return;
        }
        job.status = 'queued';
        job.startedAt = null;
        job.scheduledAt = nowUtcIso(new Date(this.now().getTime() + delayMs));
    }
    jobsByType(jobType, statuses = []) {
        return [...this.state.jobs.values()].filter((job) => job.jobType === jobType && (statuses.length === 0 || statuses.includes(job.status)));
    }
    recordMetric(metricName, value = 1) {
        const existing = this.state.operationalMetrics.get(metricName);
        if (existing) {
            existing.value += value;
            existing.updatedAt = nowUtcIso(this.now());
            return existing;
        }
        const next = {
            name: metricName,
            value,
            updatedAt: nowUtcIso(this.now())
        };
        this.state.operationalMetrics.set(metricName, next);
        return next;
    }
    setMetric(metricName, value) {
        const next = {
            name: metricName,
            value,
            updatedAt: nowUtcIso(this.now())
        };
        this.state.operationalMetrics.set(metricName, next);
        return next;
    }
    pruneIdempotencyRecords(nowUnix = nowUnixSeconds(this.now())) {
        let removed = 0;
        let inspected = 0;
        const scanLimit = Math.max(1, Number(this.config.housekeepingScanLimit ?? 10_000));
        const cutoff = nowUnix - this.config.idempotencyRetentionSeconds;
        for (const [key, record] of this.state.idempotencyRecords.entries()) {
            if (inspected >= scanLimit) {
                break;
            }
            inspected += 1;
            const createdAt = Number.isFinite(Date.parse(record.createdAt)) ? Math.floor(Date.parse(record.createdAt) / 1000) : 0;
            if (createdAt === 0 || createdAt < cutoff) {
                this.state.idempotencyRecords.delete(key);
                removed += 1;
            }
        }
        if (removed > 0) {
            this.recordMetric('housekeeping.idempotency_pruned_count', removed);
        }
        return removed;
    }
    pruneRateLimitCounters(nowUnix = nowUnixSeconds(this.now())) {
        let removed = 0;
        let inspected = 0;
        const scanLimit = Math.max(1, Number(this.config.housekeepingScanLimit ?? 10_000));
        const retentionSeconds = this.config.rateLimitRetentionSeconds;
        for (const [key, counter] of this.state.rateLimitCounters.entries()) {
            if (inspected >= scanLimit) {
                break;
            }
            inspected += 1;
            const expiresAt = counter.windowStartEpochSeconds + counter.windowSeconds + retentionSeconds;
            if (expiresAt < nowUnix) {
                this.state.rateLimitCounters.delete(key);
                removed += 1;
            }
        }
        if (removed > 0) {
            this.recordMetric('housekeeping.rate_limit_pruned_count', removed);
        }
        return removed;
    }
    pruneOutboxEvents(nowUnix = nowUnixSeconds(this.now())) {
        let removed = 0;
        let inspected = 0;
        const scanLimit = Math.max(1, Number(this.config.housekeepingScanLimit ?? 10_000));
        const cutoff = nowUnix - this.config.outboxRetentionSeconds;
        for (const [eventId, event] of this.state.outboxEvents.entries()) {
            if (inspected >= scanLimit) {
                break;
            }
            inspected += 1;
            if (event.status !== 'delivered' && event.status !== 'failed') {
                continue;
            }
            const terminalAt = event.deliveredAt ?? event.createdAt;
            const terminalUnix = Number.isFinite(Date.parse(terminalAt ?? ''))
                ? Math.floor(Date.parse(String(terminalAt)) / 1000)
                : 0;
            if (terminalUnix !== 0 && terminalUnix >= cutoff) {
                continue;
            }
            this.state.outboxEvents.delete(eventId);
            removed += 1;
        }
        if (removed > 0) {
            this.recordMetric('housekeeping.outbox_pruned_count', removed);
        }
        return removed;
    }
    runHousekeeping() {
        const nowUnix = nowUnixSeconds(this.now());
        // Keep pruning cost bounded under high request volume.
        if (nowUnix - this.lastHousekeepingAtUnixSeconds < this.config.housekeepingIntervalSeconds) {
            return {
                idempotency_pruned: 0,
                rate_limits_pruned: 0,
                outbox_pruned: 0
            };
        }
        this.lastHousekeepingAtUnixSeconds = nowUnix;
        return {
            idempotency_pruned: this.pruneIdempotencyRecords(nowUnix),
            rate_limits_pruned: this.pruneRateLimitCounters(nowUnix),
            outbox_pruned: this.pruneOutboxEvents(nowUnix)
        };
    }
    createAlert(input) {
        const alert = {
            id: createId(),
            type: input.type,
            severity: input.severity ?? 'warning',
            message: input.message,
            details: input.details ?? {},
            createdAt: nowUtcIso(this.now()),
            resolvedAt: null
        };
        this.state.operationalAlerts.set(alert.id, alert);
        return alert;
    }
    parsePagination(cursor, limit = 20) {
        const parsedLimit = Math.min(Math.max(limit, 1), 50);
        const offset = cursor ? Number(Buffer.from(cursor, 'base64url').toString('utf8')) : 0;
        return {
            offset: Number.isFinite(offset) ? offset : 0,
            limit: parsedLimit
        };
    }
    nextCursor(offset, pageSize, total) {
        const nextOffset = offset + pageSize;
        if (nextOffset >= total) {
            return null;
        }
        return Buffer.from(String(nextOffset), 'utf8').toString('base64url');
    }
    indexTradeForUser(trade) {
        const tradeIds = this.state.tradeIdsByUserId.get(trade.userId) ?? [];
        tradeIds.push(trade.id);
        this.state.tradeIdsByUserId.set(trade.userId, tradeIds);
    }
    indexSettlementForUsers(summary) {
        const affectedUsers = new Set([
            ...Object.keys(summary.payoutByUserId ?? {}),
            ...Object.keys(summary.voidPayoutByUserId ?? {})
        ]);
        for (const userId of affectedUsers) {
            const marketIds = this.state.settlementMarketIdsByUserId.get(userId) ?? [];
            if (!marketIds.includes(summary.marketId)) {
                marketIds.push(summary.marketId);
            }
            this.state.settlementMarketIdsByUserId.set(userId, marketIds);
        }
    }
    sortOptionIdsForMarket(marketId, optionIds) {
        optionIds.sort((leftId, rightId) => {
            const left = this.state.marketOptions.get(leftId);
            const right = this.state.marketOptions.get(rightId);
            if (!left || !right) {
                return String(leftId).localeCompare(String(rightId));
            }
            if (left.displayOrder !== right.displayOrder) {
                return left.displayOrder - right.displayOrder;
            }
            return left.id.localeCompare(right.id);
        });
        this.state.marketOptionIdsByMarketId.set(marketId, optionIds);
    }
    upsertMarketOption(option) {
        this.state.marketOptions.set(option.id, option);
        const optionIds = this.state.marketOptionIdsByMarketId.get(option.marketId) ?? [];
        if (!optionIds.includes(option.id)) {
            optionIds.push(option.id);
        }
        this.sortOptionIdsForMarket(option.marketId, optionIds);
    }
    deleteMarketOption(optionId) {
        const option = this.state.marketOptions.get(optionId);
        if (!option) {
            return;
        }
        this.state.marketOptions.delete(optionId);
        const optionIds = this.state.marketOptionIdsByMarketId.get(option.marketId) ?? [];
        const remaining = optionIds.filter((id) => id !== optionId);
        if (remaining.length === 0) {
            this.state.marketOptionIdsByMarketId.delete(option.marketId);
            return;
        }
        this.sortOptionIdsForMarket(option.marketId, remaining);
    }
    tradePositionKey(userId, marketId) {
        return `${userId}:${marketId}`;
    }
    captureProbabilitySnapshot(market) {
        const now = this.now();
        const options = this.marketOptionsForMarket(market.id);
        const latestSnapshotId = this.state.latestProbabilitySnapshotIdByMarketId.get(market.id);
        const latest = latestSnapshotId ? this.state.probabilitySnapshots.get(latestSnapshotId) : null;
        if (latest) {
            const deltaMs = now.getTime() - new Date(latest.snapshotAt).getTime();
            if (deltaMs < 5 * 60_000) {
                return;
            }
        }
        const qPoints = options.map((option) => option.qPoints);
        const prices = normalizePricePoints(qPoints, market.bPoints);
        const snapshot = {
            id: createId(),
            marketId: market.id,
            snapshotAt: nowUtcIso(now),
            bPoints: market.bPoints,
            options: options.map((option, index) => ({
                optionId: option.id,
                qPoints: option.qPoints,
                pricePointsPerShare: prices[index],
                probability: prices[index] / PAYOUT_POINTS_PER_SHARE
            }))
        };
        this.state.probabilitySnapshots.set(snapshot.id, snapshot);
        this.state.latestProbabilitySnapshotIdByMarketId.set(market.id, snapshot.id);
    }
    marketOptionsForMarket(marketId) {
        let optionIds = this.state.marketOptionIdsByMarketId.get(marketId) ?? [];
        if (optionIds.length === 0) {
            optionIds = [...this.state.marketOptions.values()]
                .filter((option) => option.marketId === marketId)
                .map((option) => option.id);
            if (optionIds.length > 0) {
                this.sortOptionIdsForMarket(marketId, optionIds);
            }
        }
        const options = [];
        for (const optionId of optionIds) {
            const option = this.state.marketOptions.get(optionId);
            if (option) {
                options.push(option);
            }
        }
        if (options.length !== optionIds.length) {
            this.sortOptionIdsForMarket(marketId, options.map((option) => option.id));
        }
        return options;
    }
    ensureCloseSnapshot(market) {
        if (market.snapshotCaptured) {
            return;
        }
        const options = this.marketOptionsForMarket(market.id);
        const qSnapshot = Object.fromEntries(options.map((option) => [option.id, option.qPoints]));
        const positions = [...this.state.positions.values()].filter((position) => position.marketId === market.id && position.shares > 0);
        for (const position of positions) {
            const snapshot = {
                id: createId(),
                marketId: market.id,
                userId: position.userId,
                optionId: position.optionId,
                sharesAtClose: position.shares,
                capturedAt: nowUtcIso(this.now())
            };
            this.state.positionSnapshots.set(snapshot.id, snapshot);
        }
        const hash = sha256(JSON.stringify({ qSnapshot, positions }));
        const snapshotId = createId();
        this.state.marketStateSnapshots.set(snapshotId, {
            id: snapshotId,
            marketId: market.id,
            snapshotType: 'close',
            capturedAt: nowUtcIso(this.now()),
            optionQPoints: qSnapshot,
            positionHash: hash
        });
        market.snapshotCaptured = true;
        market.updatedAt = nowUtcIso(this.now());
    }
    listUsersForAdmin(adminId, query) {
        this.requireAdmin(adminId, ['super_admin', 'support']);
        const filtered = [...this.state.users.values()].filter((user) => {
            if (!query) {
                return true;
            }
            const needle = query.toLowerCase();
            return user.id.toLowerCase().includes(needle) || user.displayName.toLowerCase().includes(needle);
        });
        return {
            items: filtered
        };
    }
    adminAdjustBalance(input) {
        this.requireAdmin(input.adminId, ['super_admin']);
        if (!input.reason.trim()) {
            throw new AppError('VALIDATION_FAILED', 'Reason is required.');
        }
        const user = this.requireUser(input.userId);
        const scope = this.scopeFrom('admin.adjust-balance', input.userId);
        const idempotent = this.withIdempotency(scope, input.idempotencyKey, input, () => {
            const userAccount = this.userLedgerAccount(user.id);
            const platform = this.platformLedgerAccount();
            if (input.amountPoints > 0) {
                this.transferPoints({
                    fromAccountId: platform.id,
                    toAccountId: userAccount.id,
                    amount: input.amountPoints,
                    type: 'admin_adjustment',
                    referenceType: 'admin_adjustment',
                    referenceId: input.incidentReferenceId,
                    idempotencyKeyBase: `${input.idempotencyKey}:admin_adjustment`,
                    reason: input.reason
                });
            }
            else {
                const debit = Math.abs(input.amountPoints);
                const currentBalance = this.userProjection(user.id).pointsBalance;
                if (currentBalance < debit) {
                    throw new AppError('INSUFFICIENT_BALANCE', 'User balance too low for negative adjustment.');
                }
                this.transferPoints({
                    fromAccountId: userAccount.id,
                    toAccountId: platform.id,
                    amount: debit,
                    type: 'admin_adjustment',
                    referenceType: 'admin_adjustment',
                    referenceId: input.incidentReferenceId,
                    idempotencyKeyBase: `${input.idempotencyKey}:admin_adjustment`,
                    reason: input.reason
                });
            }
            const projection = this.refreshProjectionForUser(user.id);
            this.adminAudit({
                adminId: input.adminId,
                action: 'adjust_balance',
                entityType: 'user',
                entityId: user.id,
                reason: input.reason,
                requestId: input.requestId,
                diff: {
                    amount_points: input.amountPoints,
                    incident_reference_id: input.incidentReferenceId,
                    points_balance: projection.pointsBalance,
                    points_debt: projection.pointsDebt
                }
            });
            return {
                statusCode: 200,
                body: {
                    adjusted: true,
                    balances: {
                        points: projection.pointsBalance,
                        points_debt: projection.pointsDebt
                    }
                }
            };
        });
        return idempotent.body;
    }
    authSocial(input) {
        this.rateLimiter.consume(input.ip, rateLimitRules.userAuthSocial, nowUnixSeconds(this.now()));
        return this.withIdempotency('auth.social', input.idempotencyKey, input, () => {
            const tokenPayload = this.providerPayload(input.providerToken);
            const providerKey = `${input.provider}:${tokenPayload.provider_user_id}`;
            const existingProvider = [...this.state.authProviders.values()].find((provider) => provider.provider === input.provider && provider.providerUserId === tokenPayload.provider_user_id);
            let user;
            if (existingProvider) {
                user = this.requireUser(existingProvider.userId);
            }
            else {
                if (tokenPayload.email) {
                    const matchedUsers = [...this.state.authProviders.values()].filter((provider) => provider.email?.toLowerCase() === tokenPayload.email?.toLowerCase());
                    const hasDifferentProvider = matchedUsers.some((provider) => provider.provider !== input.provider);
                    if (hasDifferentProvider) {
                        throw new AppError('ACCOUNT_EXISTS_DIFFERENT_PROVIDER', 'Existing account uses another provider.', 409, {
                            providers: [...new Set(matchedUsers.map((provider) => provider.provider))]
                        });
                    }
                }
                const now = nowUtcIso(this.now());
                user = {
                    id: createId(),
                    createdAt: now,
                    updatedAt: now,
                    displayName: '新規ユーザー',
                    avatarUrl: null,
                    gender: null,
                    birthDate: null,
                    onboardingCompleted: false,
                    ageGatePassed: false,
                    phoneVerified: false,
                    phoneE164Masked: null,
                    phoneE164Hash: null,
                    phoneVerifiedAt: null,
                    inviteCodeEntered: input.inviteCode ?? null,
                    referralCode: null,
                    referralAppliedCode: null,
                    initialGrantApplied: false,
                    banned: false
                };
                this.state.users.set(user.id, user);
                const authProvider = {
                    id: createId(),
                    userId: user.id,
                    provider: input.provider,
                    providerUserId: tokenPayload.provider_user_id,
                    email: tokenPayload.email ?? null
                };
                this.state.authProviders.set(`${providerKey}:${authProvider.id}`, authProvider);
                this.userLedgerAccount(user.id);
                this.refreshProjectionForUser(user.id);
            }
            const issued = issueTokens({
                jwtAccessSecret: this.config.jwtAccessSecret,
                jwtAdminAccessSecret: this.config.jwtAdminAccessSecret,
                refreshTokenPepper: this.config.refreshTokenPepper,
                accessTokenTtlSeconds: this.config.accessTokenTtlSeconds,
                refreshTokenTtlDays: this.config.refreshTokenTtlDays
            }, user.id, false);
            const refresh = {
                id: issued.refreshTokenId,
                userId: user.id,
                tokenHash: issued.refreshTokenHash,
                revokedAt: null,
                expiresAt: issued.refreshExpiresAt,
                createdAt: nowUtcIso(this.now()),
                isAdmin: false
            };
            this.state.refreshTokens.set(refresh.id, refresh);
            return {
                statusCode: 200,
                body: {
                    access_token: issued.accessToken,
                    refresh_token: issued.refreshToken,
                    expires_in_seconds: issued.expiresInSeconds,
                    user: {
                        id: user.id,
                        onboarding_completed: user.onboardingCompleted,
                        phone_verified: user.phoneVerified
                    }
                }
            };
        }).body;
    }
    authRefresh(input) {
        const tokenHash = hashRefreshToken(this.config.refreshTokenPepper, input.refreshToken);
        const existing = [...this.state.refreshTokens.values()].find((token) => token.tokenHash === tokenHash);
        if (!existing) {
            throw new AppError('UNAUTHENTICATED', 'Refresh token is invalid.', 401);
        }
        const limiterKey = existing.id;
        this.rateLimiter.consume(limiterKey, input.isAdmin ? rateLimitRules.adminRefresh : rateLimitRules.userAuthRefresh, nowUnixSeconds(this.now()));
        return this.withIdempotency(input.isAdmin ? 'admin.auth.refresh' : 'auth.refresh', input.idempotencyKey, input, () => {
            if (existing.revokedAt) {
                for (const token of this.state.refreshTokens.values()) {
                    if (token.userId === existing.userId && token.isAdmin === existing.isAdmin && !token.revokedAt) {
                        token.revokedAt = nowUtcIso(this.now());
                    }
                }
                throw new AppError('UNAUTHENTICATED', 'Refresh token replay detected.', 401);
            }
            existing.revokedAt = nowUtcIso(this.now());
            const issued = issueTokens({
                jwtAccessSecret: this.config.jwtAccessSecret,
                jwtAdminAccessSecret: this.config.jwtAdminAccessSecret,
                refreshTokenPepper: this.config.refreshTokenPepper,
                accessTokenTtlSeconds: this.config.accessTokenTtlSeconds,
                refreshTokenTtlDays: this.config.refreshTokenTtlDays
            }, existing.userId, input.isAdmin);
            const replacement = {
                id: issued.refreshTokenId,
                userId: existing.userId,
                tokenHash: issued.refreshTokenHash,
                revokedAt: null,
                expiresAt: issued.refreshExpiresAt,
                createdAt: nowUtcIso(this.now()),
                isAdmin: input.isAdmin
            };
            this.state.refreshTokens.set(replacement.id, replacement);
            return {
                statusCode: 200,
                body: {
                    access_token: issued.accessToken,
                    refresh_token: issued.refreshToken,
                    expires_in_seconds: issued.expiresInSeconds
                }
            };
        }).body;
    }
    authLogout(input) {
        this.requireUser(input.userId);
        return this.withIdempotency('auth.logout', input.idempotencyKey, input, () => {
            const tokenHash = hashRefreshToken(this.config.refreshTokenPepper, input.refreshToken);
            for (const token of this.state.refreshTokens.values()) {
                if (token.tokenHash === tokenHash && token.userId === input.userId) {
                    token.revokedAt = nowUtcIso(this.now());
                }
            }
            return {
                statusCode: 200,
                body: { ok: true }
            };
        }).body;
    }
    adminAuthLogin(input) {
        this.rateLimiter.consume(input.ip, rateLimitRules.adminLogin, nowUnixSeconds(this.now()));
        return this.withIdempotency('admin.auth.login', input.idempotencyKey, input, () => {
            const admin = [...this.state.adminUsers.values()].find((candidate) => candidate.email.toLowerCase() === input.email.toLowerCase());
            if (!admin || admin.passwordHash !== sha256(input.password)) {
                throw new AppError('UNAUTHENTICATED', 'Admin credentials are invalid.', 401);
            }
            const issued = issueTokens({
                jwtAccessSecret: this.config.jwtAccessSecret,
                jwtAdminAccessSecret: this.config.jwtAdminAccessSecret,
                refreshTokenPepper: this.config.refreshTokenPepper,
                accessTokenTtlSeconds: this.config.accessTokenTtlSeconds,
                refreshTokenTtlDays: this.config.refreshTokenTtlDays
            }, admin.id, true);
            const refresh = {
                id: issued.refreshTokenId,
                userId: admin.id,
                tokenHash: issued.refreshTokenHash,
                revokedAt: null,
                expiresAt: issued.refreshExpiresAt,
                createdAt: nowUtcIso(this.now()),
                isAdmin: true
            };
            this.state.refreshTokens.set(refresh.id, refresh);
            return {
                statusCode: 200,
                body: {
                    access_token: issued.accessToken,
                    refresh_token: issued.refreshToken,
                    expires_in_seconds: issued.expiresInSeconds
                }
            };
        }).body;
    }
    onboardingComplete(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('onboarding.complete', input.idempotencyKey, input, () => {
            const age = calculateAgeInJst(input.birthDate, this.now());
            if (age < 18) {
                throw new AppError('AGE_GATE_FAILED', 'Age gate failed.', 400);
            }
            user.displayName = input.displayName.trim();
            user.avatarUrl = input.avatarUrl ?? user.avatarUrl;
            user.gender = input.gender;
            user.birthDate = input.birthDate;
            user.ageGatePassed = true;
            user.onboardingCompleted = true;
            user.updatedAt = nowUtcIso(this.now());
            if (input.inviteCode && !user.referralAppliedCode) {
                user.referralAppliedCode = input.inviteCode;
            }
            let reasonCode = 'INITIAL_GRANT_ALREADY_APPLIED_USER';
            let applied = false;
            let amount = 0;
            if (!user.initialGrantApplied) {
                if (!input.deviceId) {
                    reasonCode = 'INITIAL_GRANT_DEVICE_ID_REQUIRED';
                }
                else {
                    const deviceHash = sha256(`${input.deviceId}:${this.config.deviceIdSalt}`);
                    const now = nowUtcIso(this.now());
                    const existingDevice = this.state.devices.get(deviceHash);
                    if (existingDevice?.initialGrantUserId) {
                        reasonCode = 'INITIAL_GRANT_NOT_ELIGIBLE_DEVICE';
                        existingDevice.lastSeenAt = now;
                        existingDevice.lastUserId = user.id;
                    }
                    else {
                        const device = existingDevice ?? {
                            deviceIdHash: deviceHash,
                            firstSeenAt: now,
                            lastSeenAt: now,
                            lastUserId: user.id,
                            initialGrantUserId: null,
                            initialGrantAt: null
                        };
                        device.lastSeenAt = now;
                        device.lastUserId = user.id;
                        device.initialGrantUserId = user.id;
                        device.initialGrantAt = now;
                        this.state.devices.set(deviceHash, device);
                        this.transferPoints({
                            fromAccountId: this.platformLedgerAccount().id,
                            toAccountId: this.userLedgerAccount(user.id).id,
                            amount: this.config.initialGrantPoints ?? INITIAL_GRANT_POINTS,
                            type: 'onboarding_grant',
                            referenceType: 'onboarding',
                            referenceId: user.id,
                            idempotencyKeyBase: `${input.idempotencyKey}:onboarding_grant`
                        });
                        user.initialGrantApplied = true;
                        reasonCode = 'APPLIED';
                        applied = true;
                        amount = this.config.initialGrantPoints ?? INITIAL_GRANT_POINTS;
                    }
                }
            }
            const projection = this.refreshProjectionForUser(user.id);
            return {
                statusCode: 200,
                body: {
                    onboarding_completed: true,
                    initial_grant: {
                        applied,
                        amount_points: amount,
                        reason_code: reasonCode
                    },
                    balances: {
                        points: projection.pointsBalance,
                        points_debt: projection.pointsDebt
                    }
                }
            };
        }).body;
    }
    phoneStart(input) {
        const user = this.requireUser(input.userId);
        if (!input.phoneE164.startsWith('+81')) {
            throw new AppError('PHONE_COUNTRY_NOT_SUPPORTED', 'Only JP numbers are supported in Phase 1.');
        }
        const phoneHash = sha256(`${input.phoneE164}:${this.config.phoneHashPepper}`);
        this.rateLimiter.consume(phoneHash, rateLimitRules.phoneStartByPhone, nowUnixSeconds(this.now()));
        this.rateLimiter.consume(input.ip, rateLimitRules.phoneStartByIp, nowUnixSeconds(this.now()));
        return this.withIdempotency('phone.start', input.idempotencyKey, input, () => {
            const verification = {
                id: createId(),
                userId: user.id,
                phoneE164Hash: phoneHash,
                phoneE164Masked: maskPhone(input.phoneE164),
                otpHash: sha256(`${this.config.smsOtpTestCode}:${phoneHash}`),
                expiresAt: addMinutes(this.now(), 10).toISOString(),
                attempts: 0,
                createdAt: nowUtcIso(this.now()),
                consumedAt: null
            };
            this.state.phoneVerifications.set(verification.id, verification);
            return {
                statusCode: 200,
                body: {
                    verification_id: verification.id
                }
            };
        }).body;
    }
    phoneConfirm(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('phone.confirm', input.idempotencyKey, input, () => {
            const verification = this.state.phoneVerifications.get(input.verificationId);
            if (!verification || verification.userId !== user.id) {
                throw new AppError('PHONE_VERIFICATION_NOT_FOUND', 'Verification request not found.', 404);
            }
            if (verification.consumedAt) {
                return {
                    statusCode: 200,
                    body: { phone_verified: true }
                };
            }
            if (new Date(verification.expiresAt) <= this.now()) {
                throw new AppError('VALIDATION_FAILED', 'OTP has expired.');
            }
            if (verification.attempts >= 5) {
                throw new AppError('RATE_LIMITED', 'Too many verification attempts.', 429, {
                    retry_after_seconds: 600
                });
            }
            const inputHash = sha256(`${input.otp}:${verification.phoneE164Hash}`);
            if (inputHash !== verification.otpHash) {
                verification.attempts += 1;
                if (verification.attempts >= 5) {
                    throw new AppError('RATE_LIMITED', 'Too many verification attempts.', 429, {
                        retry_after_seconds: 600
                    });
                }
                throw new AppError('VALIDATION_FAILED', 'Invalid OTP code.');
            }
            verification.consumedAt = nowUtcIso(this.now());
            user.phoneVerified = true;
            user.phoneE164Masked = verification.phoneE164Masked;
            user.phoneE164Hash = verification.phoneE164Hash;
            user.phoneVerifiedAt = nowUtcIso(this.now());
            user.updatedAt = nowUtcIso(this.now());
            return {
                statusCode: 200,
                body: {
                    phone_verified: true
                }
            };
        }).body;
    }
    me(userId) {
        const user = this.requireUser(userId);
        const projection = this.userProjection(user.id);
        return {
            id: user.id,
            display_name: user.displayName,
            avatar_url: user.avatarUrl,
            gender: user.gender,
            birth_date: user.birthDate,
            age_gate_passed: user.ageGatePassed,
            phone_verified: user.phoneVerified,
            phone_e164_masked: user.phoneE164Masked,
            balances: {
                points: projection.pointsBalance,
                points_debt: projection.pointsDebt
            },
            rank_summary: {
                daily: this.pointsEarned(user.id, 'daily'),
                weekly: this.pointsEarned(user.id, 'weekly'),
                monthly: this.pointsEarned(user.id, 'monthly')
            }
        };
    }
    updateProfile(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('users.profile', input.idempotencyKey, input, () => {
            user.displayName = input.displayName.trim();
            user.avatarUrl = input.avatarUrl ?? user.avatarUrl;
            if (input.gender) {
                user.gender = input.gender;
            }
            user.updatedAt = nowUtcIso(this.now());
            return {
                statusCode: 200,
                body: { ok: true }
            };
        }).body;
    }
    setAvatar(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('users.avatar', input.idempotencyKey, input, () => {
            user.avatarUrl = `https://cdn.example.com/avatar/${encodeURIComponent(input.uploadToken)}.png`;
            user.updatedAt = nowUtcIso(this.now());
            return {
                statusCode: 200,
                body: {
                    avatar_url: user.avatarUrl
                }
            };
        }).body;
    }
    generateReferralCode(userId) {
        const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const seed = sha256(userId).toUpperCase();
        let code = '';
        for (let index = 0; index < 8; index += 1) {
            const slice = seed.slice(index * 2, index * 2 + 2);
            const value = Number.parseInt(slice, 16);
            code += alphabet[value % alphabet.length];
        }
        return code;
    }
    referralCode(userId) {
        const user = this.requireUser(userId);
        if (!user.referralCode) {
            user.referralCode = this.generateReferralCode(user.id);
            this.state.referralByCode.set(user.referralCode, user.id);
        }
        return {
            code: user.referralCode
        };
    }
    referralApply(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('referral.apply', input.idempotencyKey, input, () => {
            if (user.referralAppliedCode) {
                return {
                    statusCode: 200,
                    body: { applied: false }
                };
            }
            const ownerId = this.state.referralByCode.get(input.code);
            if (!ownerId || ownerId === user.id) {
                return {
                    statusCode: 200,
                    body: { applied: false }
                };
            }
            user.referralAppliedCode = input.code;
            user.updatedAt = nowUtcIso(this.now());
            return {
                statusCode: 200,
                body: { applied: true }
            };
        }).body;
    }
    pushTokenUpsert(input) {
        const user = this.requireUser(input.userId);
        return this.withIdempotency('notifications.push-token', input.idempotencyKey, input, () => {
            const existing = [...this.state.pushTokens.values()].find((candidate) => candidate.userId === user.id && candidate.token === input.token);
            if (existing) {
                existing.platform = input.platform;
            }
            else {
                const tokenId = createId();
                this.state.pushTokens.set(tokenId, {
                    id: tokenId,
                    userId: user.id,
                    token: input.token,
                    platform: input.platform,
                    createdAt: nowUtcIso(this.now())
                });
            }
            return {
                statusCode: 200,
                body: { ok: true }
            };
        }).body;
    }
    notifications(userId, cursor, limit) {
        this.requireUser(userId);
        const all = [...this.state.notifications.values()]
            .filter((notification) => notification.userId === userId)
            .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        const page = this.parsePagination(cursor, limit ?? 20);
        const items = all.slice(page.offset, page.offset + page.limit);
        return {
            items: items.map((notification) => ({
                id: notification.id,
                type: notification.type,
                title: notification.title,
                body: notification.body,
                created_at: notification.createdAt,
                read_at: notification.readAt
            })),
            next_cursor: this.nextCursor(page.offset, items.length, all.length)
        };
    }
    createMarket(input) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:market:create`, rateLimitRules.adminWriteGeneral, nowUnixSeconds(this.now()));
        const reason = input.reason ?? 'create market';
        return this.withIdempotency('admin.markets.create', input.idempotencyKey, input, () => {
            if (input.options.length < 2 || input.options.length > 10) {
                throw new AppError('VALIDATION_FAILED', 'Market options must contain 2..10 options.');
            }
            const uniqueLabels = new Set(input.options.map((option) => option.label.trim().toLowerCase()));
            if (uniqueLabels.size !== input.options.length) {
                throw new AppError('VALIDATION_FAILED', 'Option labels must be unique.');
            }
            const closeAt = new Date(input.closeAt);
            const resolutionDate = new Date(input.resolutionDate);
            if (!(closeAt < resolutionDate)) {
                throw new AppError('VALIDATION_FAILED', 'close_at must be before resolution_date.');
            }
            const bPoints = input.bPoints ?? DEFAULT_B_POINTS;
            if (bPoints < MIN_B_POINTS || bPoints > MAX_B_POINTS) {
                throw new AppError('VALIDATION_FAILED', 'b_points out of range.');
            }
            const marketId = createId();
            const now = nowUtcIso(this.now());
            const market = {
                id: marketId,
                title: input.title,
                description: input.description,
                category: input.category,
                status: input.status ?? 'draft',
                closeAt: closeAt.toISOString(),
                resolutionDate: resolutionDate.toISOString(),
                resolutionCriteria: input.resolutionCriteria,
                resolutionSource: input.resolutionSourceHint,
                pricingModel: 'AMM_LMSR',
                bPoints,
                payoutPointsPerShare: PAYOUT_POINTS_PER_SHARE,
                featured: input.featured ?? false,
                ammVersion: 0,
                maxLossPoints: maxLossPoints(input.options.length, bPoints),
                createdAt: now,
                updatedAt: now,
                sourceLabel: parseDomain(input.resolutionSourceHint) || 'editorial',
                marketReserveAccountId: null,
                snapshotCaptured: false,
                latestWinnerOptionId: null
            };
            this.state.markets.set(market.id, market);
            for (const option of input.options) {
                const row = {
                    id: createId(),
                    marketId: market.id,
                    label: option.label.trim(),
                    displayOrder: option.display_order,
                    qPoints: 0,
                    isWinner: null
                };
                this.upsertMarketOption(row);
            }
            if (market.status === 'open') {
                this.publishMarketInternal(market, input.idempotencyKey, reason, admin.id, input.requestId);
            }
            this.adminAudit({
                adminId: admin.id,
                action: 'create_market',
                entityType: 'market',
                entityId: market.id,
                reason,
                requestId: input.requestId,
                diff: {
                    status: market.status,
                    options_count: input.options.length,
                    b_points: market.bPoints,
                    close_at: market.closeAt,
                    resolution_date: market.resolutionDate
                }
            });
            return {
                statusCode: 200,
                body: {
                    market_id: market.id,
                    status: market.status
                }
            };
        }).body;
    }
    publishMarketInternal(market, idempotencyKey, reason, adminId, requestId) {
        if (market.marketReserveAccountId) {
            return;
        }
        market.status = 'open';
        market.updatedAt = nowUtcIso(this.now());
        const reserve = this.marketReserveAccount(market.id);
        market.marketReserveAccountId = reserve.id;
        this.transferPoints({
            fromAccountId: this.platformLedgerAccount().id,
            toAccountId: reserve.id,
            amount: market.maxLossPoints,
            type: 'amm_market_subsidy_fund',
            referenceType: 'market_publish',
            referenceId: market.id,
            idempotencyKeyBase: `${idempotencyKey}:market_subsidy`
        });
        this.adminAudit({
            adminId,
            action: 'publish_market',
            entityType: 'market',
            entityId: market.id,
            reason,
            requestId,
            diff: {
                status: 'open',
                max_loss_points: market.maxLossPoints,
                market_reserve_account_id: reserve.id
            }
        });
        this.enqueueJob({
            jobKey: `market.close:${market.id}`,
            jobType: 'market.close',
            payload: {
                market_id: market.id
            },
            scheduledAt: market.closeAt,
            maxAttempts: 5
        });
    }
    updateMarket(input) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:market:update`, rateLimitRules.adminWriteGeneral, nowUnixSeconds(this.now()));
        const market = this.state.markets.get(input.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        return this.withIdempotency('admin.markets.update', input.idempotencyKey, input, () => {
            const reason = input.patch.reason ?? 'update market';
            const originalStatus = market.status;
            if (market.status === 'draft') {
                if (input.patch.title) {
                    market.title = input.patch.title;
                }
                if (input.patch.description) {
                    market.description = input.patch.description;
                }
                if (input.patch.category) {
                    market.category = input.patch.category;
                }
                if (typeof input.patch.featured === 'boolean') {
                    market.featured = input.patch.featured;
                }
                if (input.patch.closeAt) {
                    market.closeAt = new Date(input.patch.closeAt).toISOString();
                }
                if (input.patch.resolutionDate) {
                    market.resolutionDate = new Date(input.patch.resolutionDate).toISOString();
                }
                if (input.patch.resolutionCriteria) {
                    market.resolutionCriteria = input.patch.resolutionCriteria;
                }
                if (input.patch.resolutionSourceHint) {
                    market.resolutionSource = input.patch.resolutionSourceHint;
                }
                if (input.patch.bPoints !== undefined) {
                    if (input.patch.bPoints < MIN_B_POINTS || input.patch.bPoints > MAX_B_POINTS) {
                        throw new AppError('VALIDATION_FAILED', 'b_points out of range.');
                    }
                    market.bPoints = input.patch.bPoints;
                }
                if (input.patch.options) {
                    const existing = this.marketOptionsForMarket(market.id);
                    for (const option of existing) {
                        this.deleteMarketOption(option.id);
                    }
                    for (const option of input.patch.options) {
                        const optionId = createId();
                        this.upsertMarketOption({
                            id: optionId,
                            marketId: market.id,
                            label: option.label,
                            displayOrder: option.display_order,
                            qPoints: 0,
                            isWinner: null
                        });
                    }
                }
            }
            else {
                if (input.patch.options ||
                    input.patch.bPoints !== undefined ||
                    input.patch.closeAt ||
                    input.patch.resolutionDate) {
                    throw new AppError('INVALID_STATE_TRANSITION', 'AMM-critical fields are immutable after publish.');
                }
                if (input.patch.title) {
                    market.title = input.patch.title;
                }
                if (input.patch.description) {
                    market.description = input.patch.description;
                }
                if (input.patch.category) {
                    market.category = input.patch.category;
                }
                if (typeof input.patch.featured === 'boolean') {
                    market.featured = input.patch.featured;
                }
                if (input.patch.status === 'suspended' && market.status === 'open') {
                    market.status = 'suspended';
                }
                else if (input.patch.status === 'open' &&
                    market.status === 'suspended' &&
                    this.now() < new Date(market.closeAt)) {
                    market.status = 'open';
                }
                else if (input.patch.status && input.patch.status !== market.status) {
                    throw new AppError('INVALID_STATE_TRANSITION', 'Unsupported status transition.');
                }
            }
            if (!(new Date(market.closeAt) < new Date(market.resolutionDate))) {
                throw new AppError('VALIDATION_FAILED', 'close_at must remain before resolution_date.');
            }
            if (input.patch.status === 'open' && originalStatus === 'draft') {
                this.publishMarketInternal(market, input.idempotencyKey, reason, admin.id, input.requestId);
            }
            market.updatedAt = nowUtcIso(this.now());
            this.adminAudit({
                adminId: admin.id,
                action: 'update_market',
                entityType: 'market',
                entityId: market.id,
                reason,
                requestId: input.requestId,
                diff: {
                    from_status: originalStatus,
                    to_status: market.status
                }
            });
            return {
                statusCode: 200,
                body: {
                    market_id: market.id,
                    status: market.status
                }
            };
        }).body;
    }
    listMarkets(input) {
        const all = [...this.state.markets.values()].filter((market) => market.status !== 'draft');
        const participantCountByMarketId = new Map();
        for (const position of this.state.positions.values()) {
            if (position.shares <= 0) {
                continue;
            }
            const current = participantCountByMarketId.get(position.marketId) ?? 0;
            participantCountByMarketId.set(position.marketId, current + 1);
        }
        let filtered = all;
        if (input.category) {
            filtered = filtered.filter((market) => market.category === input.category);
        }
        const enriched = filtered.map((market) => {
            const options = this.marketOptionsForMarket(market.id);
            const qPoints = options.map((option) => option.qPoints);
            const prices = normalizePricePoints(qPoints, market.bPoints);
            const participants = participantCountByMarketId.get(market.id) ?? 0;
            return {
                id: market.id,
                title: market.title,
                category: market.category,
                status: market.status,
                close_at: market.closeAt,
                participants,
                comments_count: 0,
                source_label: market.sourceLabel,
                created_at: market.createdAt,
                options: options.map((option, index) => ({
                    option_id: option.id,
                    label: option.label,
                    probability: prices[index] / 100,
                    price_points_per_share: prices[index]
                }))
            };
        });
        if (input.sort === 'closing_soon') {
            enriched.sort((left, right) => String(left.close_at).localeCompare(String(right.close_at)));
        }
        else if (input.sort === 'most_participants') {
            enriched.sort((left, right) => Number(right.participants) - Number(left.participants));
        }
        else if (input.sort === 'newest') {
            enriched.sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)));
        }
        else {
            enriched.sort((left, right) => {
                const leftFeatured = this.state.markets.get(String(left.id))?.featured ? 1 : 0;
                const rightFeatured = this.state.markets.get(String(right.id))?.featured ? 1 : 0;
                return rightFeatured - leftFeatured;
            });
        }
        const page = this.parsePagination(input.cursor, input.limit ?? 20);
        const items = enriched.slice(page.offset, page.offset + page.limit);
        return {
            items,
            next_cursor: this.nextCursor(page.offset, items.length, enriched.length)
        };
    }
    marketDetail(input) {
        const market = this.state.markets.get(input.marketId);
        if (!market || market.status === 'draft') {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        const options = this.marketOptionsForMarket(market.id);
        const prices = normalizePricePoints(options.map((option) => option.qPoints), market.bPoints);
        const userPosition = input.userId
            ? this.state.positions.get(this.tradePositionKey(input.userId, market.id))
            : null;
        return {
            id: market.id,
            title: market.title,
            description: market.description,
            category: market.category,
            status: market.status,
            close_at: market.closeAt,
            source_label: market.sourceLabel,
            resolution_date: market.resolutionDate,
            resolution_criteria: market.resolutionCriteria,
            resolution_source: market.resolutionSource,
            options: options.map((option, index) => ({
                option_id: option.id,
                label: option.label,
                q_points: option.qPoints,
                probability: prices[index] / 100,
                price_points_per_share: prices[index]
            })),
            user_position: userPosition && userPosition.shares > 0
                ? {
                    option_id: userPosition.optionId,
                    shares: userPosition.shares
                }
                : null
        };
    }
    marketHistory(input) {
        const market = this.state.markets.get(input.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        const snapshots = [...this.state.probabilitySnapshots.values()]
            .filter((snapshot) => snapshot.marketId === market.id)
            .sort((left, right) => left.snapshotAt.localeCompare(right.snapshotAt));
        const step = input.range === '1D' ? 1 : input.range === '1W' ? Math.max(1, Math.ceil(snapshots.length / 336)) : input.range === '1M' ? Math.max(1, Math.ceil(snapshots.length / 360)) : Math.max(1, Math.ceil(snapshots.length / 500));
        const points = snapshots.filter((_, index) => index % step === 0).map((snapshot) => ({
            snapshot_at: snapshot.snapshotAt,
            b_points: snapshot.bPoints,
            options: snapshot.options.map((option) => ({
                option_id: option.optionId,
                q_points: option.qPoints,
                probability: option.probability,
                price_points_per_share: option.pricePointsPerShare
            }))
        }));
        return {
            market_id: market.id,
            range: input.range,
            points
        };
    }
    tradeQuote(input) {
        this.requireUser(input.userId);
        this.rateLimiter.consume(input.userId, rateLimitRules.tradeQuote, nowUnixSeconds(this.now()));
        const option = this.state.marketOptions.get(input.optionId);
        if (!option) {
            throw new AppError('MARKET_NOT_FOUND', 'Market option not found.', 404);
        }
        const market = this.state.markets.get(option.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        const options = this.marketOptionsForMarket(market.id);
        const qPoints = options.map((candidate) => candidate.qPoints);
        const index = options.findIndex((candidate) => candidate.id === option.id);
        const price = priceForOption(qPoints, market.bPoints, index);
        if (input.shares < MIN_SHARES_PER_TRADE || input.shares > MAX_SHARES_PER_TRADE) {
            throw new AppError('TRADE_LIMIT_EXCEEDED', 'Trade share amount out of allowed range.');
        }
        if (input.side === 'buy') {
            return {
                quote: {
                    side: input.side,
                    shares: input.shares,
                    cost_points: computeBuyCost(qPoints, index, input.shares, market.bPoints),
                    price_points_per_share: price,
                    amm_version: market.ammVersion
                }
            };
        }
        return {
            quote: {
                side: input.side,
                shares: input.shares,
                proceeds_points: computeSellProceeds(qPoints, index, input.shares, market.bPoints),
                price_points_per_share: price,
                amm_version: market.ammVersion
            }
        };
    }
    executeTrade(input) {
        const user = this.requireUser(input.userId);
        if (!user.phoneVerified) {
            throw new AppError('PHONE_NOT_VERIFIED', 'Phone verification required for trading.');
        }
        const projection = this.userProjection(user.id);
        if (projection.pointsDebt > 0) {
            throw new AppError('POINTS_DEBT_PRESENT', 'Outstanding points debt blocks trading.');
        }
        this.rateLimiter.consume(user.id, rateLimitRules.tradeExecute, nowUnixSeconds(this.now()));
        const option = this.state.marketOptions.get(input.optionId);
        if (!option) {
            throw new AppError('MARKET_NOT_FOUND', 'Market option not found.', 404);
        }
        const market = this.state.markets.get(option.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        const execute = () => {
            if (market.status !== 'open') {
                throw new AppError('MARKET_NOT_OPEN', 'Market is not open for trading.');
            }
            if (this.now() >= new Date(market.closeAt)) {
                throw new AppError('TRADING_CLOSED', 'Trading is closed for this market.');
            }
            if (input.shares < MIN_SHARES_PER_TRADE || input.shares > MAX_SHARES_PER_TRADE) {
                throw new AppError('TRADE_LIMIT_EXCEEDED', 'Trade share amount out of allowed range.');
            }
            const positionKey = this.tradePositionKey(user.id, market.id);
            const existing = this.state.positions.get(positionKey);
            if (input.side === 'buy' && existing && existing.shares > 0 && existing.optionId !== option.id) {
                throw new AppError('POSITION_SIDE_CONFLICT', 'Position must remain single-sided.');
            }
            const options = this.marketOptionsForMarket(market.id);
            const qPoints = options.map((candidate) => candidate.qPoints);
            const optionIndex = options.findIndex((candidate) => candidate.id === option.id);
            let cost = null;
            let proceeds = null;
            if (input.side === 'buy') {
                cost = computeBuyCost(qPoints, optionIndex, input.shares, market.bPoints);
                const buyCost = cost;
                const currentProjection = this.userProjection(user.id);
                if (currentProjection.pointsBalance < buyCost) {
                    throw new AppError('INSUFFICIENT_BALANCE', 'Not enough points.');
                }
                if (input.maxCostPoints !== undefined && buyCost > input.maxCostPoints) {
                    throw new AppError('SLIPPAGE_EXCEEDED', 'Buy slippage exceeded.');
                }
                const heldShares = existing?.shares ?? 0;
                if (heldShares + input.shares > MAX_SHARES_PER_USER_PER_MARKET) {
                    throw new AppError('TRADE_LIMIT_EXCEEDED', 'Per-market share cap exceeded.');
                }
                this.transferPoints({
                    fromAccountId: this.userLedgerAccount(user.id).id,
                    toAccountId: this.marketReserveAccount(market.id).id,
                    amount: buyCost,
                    type: 'amm_trade_buy_debit',
                    referenceType: 'trade',
                    referenceId: `${market.id}:${input.idempotencyKey}`,
                    idempotencyKeyBase: `${input.idempotencyKey}:trade_buy`
                });
            }
            else {
                if (!existing || existing.optionId !== option.id || existing.shares < input.shares) {
                    throw new AppError('INSUFFICIENT_SHARES', 'Insufficient shares to sell.');
                }
                proceeds = computeSellProceeds(qPoints, optionIndex, input.shares, market.bPoints);
                const sellProceeds = proceeds;
                if (input.minProceedsPoints !== undefined && sellProceeds < input.minProceedsPoints) {
                    throw new AppError('SLIPPAGE_EXCEEDED', 'Sell slippage exceeded.');
                }
                this.transferPoints({
                    fromAccountId: this.marketReserveAccount(market.id).id,
                    toAccountId: this.userLedgerAccount(user.id).id,
                    amount: sellProceeds,
                    type: 'amm_trade_sell_credit',
                    referenceType: 'trade',
                    referenceId: `${market.id}:${input.idempotencyKey}`,
                    idempotencyKeyBase: `${input.idempotencyKey}:trade_sell`
                });
            }
            option.qPoints += input.side === 'buy' ? input.shares * PAYOUT_POINTS_PER_SHARE : -input.shares * PAYOUT_POINTS_PER_SHARE;
            market.ammVersion += 1;
            market.updatedAt = nowUtcIso(this.now());
            const nextPosition = existing ?? {
                id: createId(),
                userId: user.id,
                marketId: market.id,
                optionId: option.id,
                shares: 0,
                updatedAt: nowUtcIso(this.now()),
                buyCostPointsTotal: 0,
                sellProceedsPointsTotal: 0
            };
            nextPosition.optionId = option.id;
            nextPosition.shares += input.side === 'buy' ? input.shares : -input.shares;
            nextPosition.updatedAt = nowUtcIso(this.now());
            if (cost !== null) {
                nextPosition.buyCostPointsTotal += cost;
            }
            if (proceeds !== null) {
                nextPosition.sellProceedsPointsTotal += proceeds;
            }
            if (nextPosition.shares < 0) {
                throw new Error('position became negative');
            }
            this.state.positions.set(positionKey, nextPosition);
            const trade = {
                id: createId(),
                userId: user.id,
                marketId: market.id,
                optionId: option.id,
                side: input.side,
                shares: input.shares,
                costPoints: cost,
                proceedsPoints: proceeds,
                createdAt: nowUtcIso(this.now()),
                idempotencyKey: input.idempotencyKey
            };
            this.state.trades.set(trade.id, trade);
            this.indexTradeForUser(trade);
            const refreshed = this.refreshProjectionForUser(user.id);
            this.captureProbabilitySnapshot(market);
            return {
                trade: {
                    id: trade.id,
                    market_id: market.id,
                    option_id: trade.optionId,
                    side: trade.side,
                    shares: trade.shares,
                    cost_points: trade.costPoints,
                    proceeds_points: trade.proceedsPoints,
                    created_at: trade.createdAt,
                    amm_version: market.ammVersion
                },
                position: {
                    market_id: market.id,
                    option_id: nextPosition.optionId,
                    shares: nextPosition.shares
                },
                balance: {
                    points: refreshed.pointsBalance,
                    points_debt: refreshed.pointsDebt
                }
            };
        };
        const idempotent = this.withIdempotency('trades.execute', input.idempotencyKey, input, () => {
            return {
                statusCode: 200,
                body: execute()
            };
        });
        return idempotent.body;
    }
    closeMarketById(marketId, force = false) {
        const market = this.state.markets.get(marketId);
        if (!market || market.status !== 'open') {
            return false;
        }
        if (!force && this.now() < new Date(market.closeAt)) {
            return false;
        }
        market.status = 'betting_closed';
        market.updatedAt = nowUtcIso(this.now());
        this.ensureCloseSnapshot(market);
        this.captureProbabilitySnapshot(market);
        return true;
    }
    closeDueMarkets() {
        const closed = [];
        for (const market of this.state.markets.values()) {
            if (this.closeMarketById(market.id)) {
                closed.push(market.id);
            }
        }
        return {
            closed_market_ids: closed
        };
    }
    settlementSnapshotByMarket(marketId) {
        return [...this.state.positionSnapshots.values()].filter((snapshot) => snapshot.marketId === marketId);
    }
    sourceDomainMatches(allowlistedDomain, candidateDomain) {
        const sourceDomain = allowlistedDomain.trim().toLowerCase();
        const inspectedDomain = candidateDomain.trim().toLowerCase();
        if (!sourceDomain || !inspectedDomain) {
            return false;
        }
        return inspectedDomain === sourceDomain || inspectedDomain.endsWith(`.${sourceDomain}`);
    }
    resolutionAllowedDomain(url) {
        const domain = parseDomain(url);
        if (!domain) {
            return false;
        }
        const sourceDomains = [...this.state.eventSources.values()].map((source) => source.domain.toLowerCase());
        return sourceDomains.some((sourceDomain) => this.sourceDomainMatches(sourceDomain, domain));
    }
    validateEvidence(evidence) {
        if (evidence.length < 1) {
            throw new AppError('VALIDATION_FAILED', 'At least one evidence URL is required.');
        }
        for (const item of evidence) {
            if (this.config.allowlistStrictMode && !this.resolutionAllowedDomain(item.source_url)) {
                throw new AppError('VALIDATION_FAILED', 'Evidence source domain is not allowlisted.');
            }
        }
    }
    createEvidenceRecords(resolutionId, evidence) {
        const records = [];
        for (const item of evidence) {
            const evidenceId = createId();
            const next = {
                id: evidenceId,
                resolutionId,
                sourceUrl: item.source_url,
                sourceDomain: parseDomain(item.source_url),
                capturedAtUtc: nowUtcIso(this.now()),
                httpStatus: null,
                contentType: null,
                contentSha256: null,
                extractedFact: item.extracted_fact,
                captureStatus: 'pending',
                captureError: null
            };
            this.state.resolutionEvidence.set(next.id, next);
            records.push(next);
        }
        return records;
    }
    evidenceForResolution(resolutionId) {
        return [...this.state.resolutionEvidence.values()].filter((evidence) => evidence.resolutionId === resolutionId);
    }
    queueEvidenceCaptureJobs(input) {
        for (const evidence of input.evidenceRows) {
            this.enqueueJob({
                jobKey: `evidence.capture:${input.resolutionId}:${evidence.id}`,
                jobType: 'evidence.capture',
                payload: {
                    market_id: input.marketId,
                    resolution_id: input.resolutionId,
                    settlement_run_id: input.settlementRunId,
                    evidence_id: evidence.id
                },
                scheduledAt: nowUtcIso(this.now()),
                maxAttempts: 3
            });
        }
    }
    latestResolutionForMarket(marketId) {
        return [...this.state.resolutions.values()]
            .filter((resolution) => resolution.marketId === marketId)
            .sort((left, right) => right.resolvedAt.localeCompare(left.resolvedAt))[0];
    }
    activeSettlementRunForMarket(marketId) {
        return [...this.state.settlementRuns.values()]
            .filter((run) => run.marketId === marketId && (run.status === 'queued' || run.status === 'running'))
            .sort((left, right) => String(right.startedAt ?? '').localeCompare(String(left.startedAt ?? '')))[0];
    }
    settlementRunResponse(market, run) {
        return {
            market_id: market.id,
            status: market.status,
            settlement_run_id: run.id,
            settlement_status: run.status
        };
    }
    ensureNoConflictingActiveSettlementRun(market, trigger, winningOptionId) {
        const activeRun = this.activeSettlementRunForMarket(market.id);
        if (!activeRun) {
            return null;
        }
        const activeResolution = activeRun.resolutionId ? this.state.resolutions.get(activeRun.resolutionId) : null;
        const sameIntent = activeRun.trigger === trigger && activeResolution?.winningOptionId === winningOptionId;
        if (sameIntent) {
            return this.settlementRunResponse(market, activeRun);
        }
        throw new AppError('INVALID_STATE_TRANSITION', 'Another settlement run is already active for this market.');
    }
    markSettlementRunFailed(settlementRunId, errorMessage) {
        const run = this.state.settlementRuns.get(settlementRunId);
        if (!run) {
            return;
        }
        run.status = 'failed';
        run.finishedAt = nowUtcIso(this.now());
        run.lastError = errorMessage;
    }
    executeSettlementRun(settlementRunId) {
        const run = this.state.settlementRuns.get(settlementRunId);
        if (!run) {
            throw new AppError('VALIDATION_FAILED', 'Settlement run not found.');
        }
        const market = this.state.markets.get(run.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        const resolution = run.resolutionId ? this.state.resolutions.get(run.resolutionId) : this.latestResolutionForMarket(market.id);
        if (!resolution) {
            throw new AppError('VALIDATION_FAILED', 'Resolution not found for settlement run.');
        }
        run.status = 'running';
        run.startedAt = nowUtcIso(this.now());
        const correctionAffectedUserIds = [];
        if (run.trigger === 'correct') {
            const previousSummary = this.state.settlementByMarketId.get(market.id);
            const reserve = this.marketReserveAccount(market.id);
            if (previousSummary) {
                correctionAffectedUserIds.push(...Object.keys(previousSummary.payoutByUserId));
                for (const [userId, payout] of Object.entries(previousSummary.payoutByUserId)) {
                    if (payout <= 0) {
                        continue;
                    }
                    this.transferPoints({
                        fromAccountId: this.userLedgerAccount(userId).id,
                        toAccountId: reserve.id,
                        amount: payout,
                        type: 'settlement_reversal',
                        referenceType: 'correction_reversal',
                        referenceId: `${market.id}:${run.id}`,
                        idempotencyKeyBase: `settlement-run:${run.id}:reversal:${userId}`,
                        reason: resolution.reason
                    });
                }
            }
        }
        const summary = this.runSettlement(market, resolution.winningOptionId, `settlement-run:${run.id}`, run.trigger, correctionAffectedUserIds);
        market.status = 'resolved';
        market.updatedAt = nowUtcIso(this.now());
        run.status = 'succeeded';
        run.finishedAt = nowUtcIso(this.now());
        run.lastError = null;
        const outboxEventId = createId();
        this.state.outboxEvents.set(outboxEventId, {
            id: outboxEventId,
            status: 'pending',
            eventType: run.trigger === 'correct' ? 'market_corrected' : 'market_resolved',
            payload: {
                market_id: market.id,
                winner_option_id: resolution.winningOptionId
            },
            createdAt: nowUtcIso(this.now()),
            deliveredAt: null,
            attempts: 0,
            nextAttemptAt: null,
            lastError: null
        });
        return summary;
    }
    runSettlement(market, winnerOptionId, idempotencyBase, runTrigger, additionalAffectedUserIds = []) {
        this.ensureCloseSnapshot(market);
        const snapshots = this.settlementSnapshotByMarket(market.id);
        const reserve = this.marketReserveAccount(market.id);
        const payoutsByUser = {};
        for (const snapshot of snapshots) {
            if (snapshot.optionId !== winnerOptionId) {
                continue;
            }
            payoutsByUser[snapshot.userId] = (payoutsByUser[snapshot.userId] ?? 0) +
                snapshot.sharesAtClose * PAYOUT_POINTS_PER_SHARE;
        }
        for (const [userId, payout] of Object.entries(payoutsByUser)) {
            if (payout <= 0) {
                continue;
            }
            this.transferPoints({
                fromAccountId: reserve.id,
                toAccountId: this.userLedgerAccount(userId).id,
                amount: payout,
                type: 'amm_settlement_payout_credit',
                referenceType: 'settlement',
                referenceId: market.id,
                idempotencyKeyBase: `${idempotencyBase}:settlement:${userId}`
            });
        }
        for (const option of this.marketOptionsForMarket(market.id)) {
            option.isWinner = option.id === winnerOptionId;
        }
        market.latestWinnerOptionId = winnerOptionId;
        this.refreshProjectionsForUsers([...Object.keys(payoutsByUser), ...additionalAffectedUserIds]);
        const summary = {
            marketId: market.id,
            resultType: runTrigger === 'resolve' ? 'resolved' : 'corrected',
            settledAt: nowUtcIso(this.now()),
            winnerOptionId,
            payoutByUserId: payoutsByUser,
            voidPayoutByUserId: {}
        };
        this.state.settlementByMarketId.set(market.id, summary);
        this.indexSettlementForUsers(summary);
        return summary;
    }
    adminResolveMarket(input) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:market:resolve`, [...rateLimitRules.adminWriteGeneral, ...rateLimitRules.adminResolveCritical], nowUnixSeconds(this.now()));
        const market = this.state.markets.get(input.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        return this.withIdempotency('admin.markets.resolve', input.idempotencyKey, input, () => {
            if (market.status !== 'betting_closed') {
                throw new AppError('MARKET_BETTING_CLOSED', 'Market must be betting_closed before resolution.');
            }
            if (this.now() < new Date(market.resolutionDate)) {
                throw new AppError('MARKET_NOT_RESOLVABLE_YET', 'Market cannot be resolved yet.');
            }
            const option = this.state.marketOptions.get(input.winningOptionId);
            if (!option || option.marketId !== market.id) {
                throw new AppError('VALIDATION_FAILED', 'Invalid winning_option_id.');
            }
            const existing = this.ensureNoConflictingActiveSettlementRun(market, 'resolve', option.id);
            if (existing) {
                return {
                    statusCode: 200,
                    body: existing
                };
            }
            this.validateEvidence(input.evidence);
            this.ensureCloseSnapshot(market);
            const resolution = {
                id: createId(),
                marketId: market.id,
                winningOptionId: option.id,
                resolvedByAdminId: admin.id,
                resolvedAt: nowUtcIso(this.now()),
                resolutionNote: input.resolutionNote,
                reason: input.reason,
                supersedesResolutionId: null
            };
            this.state.resolutions.set(resolution.id, resolution);
            const evidenceRows = this.createEvidenceRecords(resolution.id, input.evidence);
            const runId = createId();
            this.state.settlementRuns.set(runId, {
                id: runId,
                marketId: market.id,
                status: 'queued',
                trigger: 'resolve',
                inputsHash: sha256(JSON.stringify({ marketId: market.id, winnerOptionId: option.id })),
                startedAt: nowUtcIso(this.now()),
                finishedAt: null,
                resolutionId: resolution.id,
                lastError: null
            });
            this.queueEvidenceCaptureJobs({
                marketId: market.id,
                resolutionId: resolution.id,
                settlementRunId: runId,
                evidenceRows
            });
            this.adminAudit({
                adminId: admin.id,
                action: 'resolve_market',
                entityType: 'market',
                entityId: market.id,
                reason: input.reason,
                requestId: input.requestId,
                diff: {
                    winning_option_id: option.id,
                    settlement_run_id: runId
                }
            });
            return {
                statusCode: 200,
                body: this.settlementRunResponse(market, this.state.settlementRuns.get(runId))
            };
        }).body;
    }
    adminVoidMarket(input) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:market:void`, [...rateLimitRules.adminWriteGeneral, ...rateLimitRules.adminResolveCritical], nowUnixSeconds(this.now()));
        const market = this.state.markets.get(input.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        return this.withIdempotency('admin.markets.void', input.idempotencyKey, input, () => {
            if (!['open', 'betting_closed', 'suspended'].includes(market.status)) {
                throw new AppError('INVALID_STATE_TRANSITION', 'Market cannot be voided in current state.');
            }
            this.ensureCloseSnapshot(market);
            const reserve = this.marketReserveAccount(market.id);
            const snapshots = this.settlementSnapshotByMarket(market.id);
            const optionCount = this.marketOptionsForMarket(market.id).length;
            const payoutByUser = {};
            for (const snapshot of snapshots) {
                payoutByUser[snapshot.userId] = (payoutByUser[snapshot.userId] ?? 0) + snapshot.sharesAtClose;
            }
            for (const [userId, sharesTotal] of Object.entries(payoutByUser)) {
                const payout = voidPayoutForShares(sharesTotal, optionCount);
                if (payout <= 0) {
                    continue;
                }
                this.transferPoints({
                    fromAccountId: reserve.id,
                    toAccountId: this.userLedgerAccount(userId).id,
                    amount: payout,
                    type: 'amm_void_payout_credit',
                    referenceType: 'void',
                    referenceId: market.id,
                    idempotencyKeyBase: `${input.idempotencyKey}:void:${userId}`
                });
            }
            for (const position of this.state.positions.values()) {
                if (position.marketId === market.id) {
                    position.shares = 0;
                    position.updatedAt = nowUtcIso(this.now());
                }
            }
            market.status = 'voided';
            market.updatedAt = nowUtcIso(this.now());
            const runId = createId();
            this.state.settlementRuns.set(runId, {
                id: runId,
                marketId: market.id,
                status: 'succeeded',
                trigger: 'void',
                inputsHash: sha256(`${market.id}:void`),
                startedAt: nowUtcIso(this.now()),
                finishedAt: nowUtcIso(this.now())
            });
            const summary = {
                marketId: market.id,
                resultType: 'voided',
                settledAt: nowUtcIso(this.now()),
                winnerOptionId: null,
                payoutByUserId: {},
                voidPayoutByUserId: Object.fromEntries(Object.entries(payoutByUser).map(([userId, shares]) => [
                    userId,
                    voidPayoutForShares(shares, optionCount)
                ]))
            };
            this.state.settlementByMarketId.set(market.id, summary);
            this.indexSettlementForUsers(summary);
            this.refreshProjectionsForUsers(Object.keys(summary.voidPayoutByUserId));
            const outboxEventId = createId();
            this.state.outboxEvents.set(outboxEventId, {
                id: outboxEventId,
                status: 'pending',
                eventType: 'market_voided',
                payload: {
                    market_id: market.id
                },
                createdAt: nowUtcIso(this.now()),
                deliveredAt: null,
                attempts: 0,
                nextAttemptAt: null,
                lastError: null
            });
            this.adminAudit({
                adminId: admin.id,
                action: 'void_market',
                entityType: 'market',
                entityId: market.id,
                reason: input.reason,
                requestId: input.requestId,
                diff: {
                    settlement_run_id: runId
                }
            });
            return {
                statusCode: 200,
                body: {
                    market_id: market.id,
                    status: market.status,
                    settlement_run_id: runId
                }
            };
        }).body;
    }
    adminCorrectMarket(input) {
        if (!this.config.ffEnableAdminCorrection) {
            throw new AppError('UNAUTHORIZED', 'Correction workflow is disabled.');
        }
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:market:correct`, [...rateLimitRules.adminWriteGeneral, ...rateLimitRules.adminResolveCritical], nowUnixSeconds(this.now()));
        const market = this.state.markets.get(input.marketId);
        if (!market) {
            throw new AppError('MARKET_NOT_FOUND', 'Market not found.', 404);
        }
        return this.withIdempotency('admin.markets.correct', input.idempotencyKey, input, () => {
            if (market.status !== 'resolved') {
                throw new AppError('INVALID_STATE_TRANSITION', 'Only resolved markets can be corrected.');
            }
            const option = this.state.marketOptions.get(input.winningOptionId);
            if (!option || option.marketId !== market.id) {
                throw new AppError('VALIDATION_FAILED', 'Invalid winning_option_id.');
            }
            const existing = this.ensureNoConflictingActiveSettlementRun(market, 'correct', option.id);
            if (existing) {
                return {
                    statusCode: 200,
                    body: existing
                };
            }
            this.validateEvidence(input.evidence);
            this.ensureCloseSnapshot(market);
            const previousResolution = [...this.state.resolutions.values()]
                .filter((resolution) => resolution.marketId === market.id)
                .sort((left, right) => right.resolvedAt.localeCompare(left.resolvedAt))[0];
            const correction = {
                id: createId(),
                marketId: market.id,
                winningOptionId: option.id,
                resolvedByAdminId: admin.id,
                resolvedAt: nowUtcIso(this.now()),
                resolutionNote: 'correction',
                reason: input.reason,
                supersedesResolutionId: previousResolution?.id ?? null
            };
            this.state.resolutions.set(correction.id, correction);
            const evidenceRows = this.createEvidenceRecords(correction.id, input.evidence);
            const runId = createId();
            this.state.settlementRuns.set(runId, {
                id: runId,
                marketId: market.id,
                status: 'queued',
                trigger: 'correct',
                inputsHash: sha256(JSON.stringify({ marketId: market.id, winnerOptionId: option.id, correct: true })),
                startedAt: nowUtcIso(this.now()),
                finishedAt: null,
                resolutionId: correction.id,
                lastError: null
            });
            this.queueEvidenceCaptureJobs({
                marketId: market.id,
                resolutionId: correction.id,
                settlementRunId: runId,
                evidenceRows
            });
            this.adminAudit({
                adminId: admin.id,
                action: 'correct_market',
                entityType: 'market',
                entityId: market.id,
                reason: input.reason,
                requestId: input.requestId,
                diff: {
                    winning_option_id: option.id,
                    settlement_run_id: runId,
                    supersedes_resolution_id: correction.supersedesResolutionId
                }
            });
            return {
                statusCode: 200,
                body: this.settlementRunResponse(market, this.state.settlementRuns.get(runId))
            };
        }).body;
    }
    positionsParticipating(input) {
        this.requireUser(input.userId);
        const positions = [...this.state.positions.values()]
            .filter((position) => position.userId === input.userId && position.shares > 0)
            .filter((position) => {
            const market = this.state.markets.get(position.marketId);
            return market ? !['resolved', 'voided'].includes(market.status) : false;
        })
            .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
        const page = this.parsePagination(input.cursor, input.limit ?? 20);
        const slice = positions.slice(page.offset, page.offset + page.limit);
        return {
            items: slice.map((position) => {
                const market = this.state.markets.get(position.marketId);
                const option = this.state.marketOptions.get(position.optionId);
                return {
                    market_id: position.marketId,
                    market_title: market?.title ?? '',
                    option_label: option?.label ?? '',
                    shares: position.shares,
                    avg_price_points_per_share: position.shares > 0
                        ? Math.floor(Math.max(position.buyCostPointsTotal - position.sellProceedsPointsTotal, 0) / position.shares)
                        : undefined,
                    updated_at: position.updatedAt
                };
            }),
            next_cursor: this.nextCursor(page.offset, slice.length, positions.length)
        };
    }
    positionsResults(input) {
        this.requireUser(input.userId);
        const userMarketsAtClose = new Set([...this.state.positionSnapshots.values()]
            .filter((snapshot) => snapshot.userId === input.userId && snapshot.sharesAtClose > 0)
            .map((snapshot) => snapshot.marketId));
        const summaries = [...this.state.settlementByMarketId.values()]
            .filter((summary) => summary.payoutByUserId[input.userId] !== undefined ||
            summary.voidPayoutByUserId[input.userId] !== undefined ||
            userMarketsAtClose.has(summary.marketId))
            .sort((left, right) => right.settledAt.localeCompare(left.settledAt));
        const page = this.parsePagination(input.cursor, input.limit ?? 20);
        const slice = summaries.slice(page.offset, page.offset + page.limit);
        return {
            items: slice.map((summary) => {
                const market = this.state.markets.get(summary.marketId);
                const position = this.state.positions.get(this.tradePositionKey(input.userId, summary.marketId));
                const option = position ? this.state.marketOptions.get(position.optionId) : undefined;
                const settlementPayout = summary.payoutByUserId[input.userId] ?? 0;
                const voidPayout = summary.voidPayoutByUserId[input.userId] ?? 0;
                const net = (position?.sellProceedsPointsTotal ?? 0) + settlementPayout + voidPayout - (position?.buyCostPointsTotal ?? 0);
                return {
                    market_id: summary.marketId,
                    market_title: market?.title ?? '',
                    option_label: option?.label ?? '',
                    shares: position?.shares ?? 0,
                    settled_at: summary.settledAt,
                    result_type: summary.resultType,
                    settlement_payout_points: settlementPayout,
                    void_payout_points: voidPayout,
                    net_points: net
                };
            }),
            next_cursor: this.nextCursor(page.offset, slice.length, summaries.length)
        };
    }
    listCandidates(input) {
        this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        let candidates = [...this.state.eventCandidates.values()];
        if (input.status) {
            candidates = candidates.filter((candidate) => candidate.status === input.status);
        }
        if (input.sourceId) {
            candidates = candidates.filter((candidate) => candidate.sourceId === input.sourceId);
        }
        if (input.category) {
            candidates = candidates.filter((candidate) => candidate.category === input.category);
        }
        candidates.sort((left, right) => right.publishedAt.localeCompare(left.publishedAt));
        const page = this.parsePagination(input.cursor, input.limit ?? 20);
        const slice = candidates.slice(page.offset, page.offset + page.limit);
        return {
            items: slice.map((candidate) => ({
                id: candidate.id,
                status: candidate.status,
                source_id: candidate.sourceId,
                title: candidate.title,
                url: candidate.url,
                canonical_url: candidate.canonicalUrl,
                published_at: candidate.publishedAt,
                summary: candidate.summary,
                dedupe_hash: candidate.dedupeHash,
                created_at: candidate.createdAt
            })),
            next_cursor: this.nextCursor(page.offset, slice.length, candidates.length)
        };
    }
    transitionCandidate(input, allowedFrom, nextStatus) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:candidate:${input.action}`, rateLimitRules.adminWriteGeneral, nowUnixSeconds(this.now()));
        const candidate = this.state.eventCandidates.get(input.candidateId);
        if (!candidate) {
            throw new AppError('CANDIDATE_NOT_FOUND', 'Candidate not found.', 404);
        }
        if (input.action === 'reject' && !input.reason?.trim()) {
            throw new AppError('VALIDATION_FAILED', 'Reject reason is required.');
        }
        return this.withIdempotency(`admin.candidates.${input.action}`, input.idempotencyKey, input, () => {
            if (candidate.status === nextStatus) {
                return {
                    statusCode: 200,
                    body: {
                        candidate_id: candidate.id,
                        status: candidate.status
                    }
                };
            }
            if (!allowedFrom.includes(candidate.status)) {
                throw new AppError('CANDIDATE_INVALID_STATE', 'Invalid candidate transition.');
            }
            candidate.status = nextStatus;
            candidate.updatedAt = nowUtcIso(this.now());
            if (input.action === 'approve' || input.action === 'reject') {
                const decision = {
                    id: createId(),
                    candidateId: candidate.id,
                    decidedByAdminId: admin.id,
                    decision: input.action === 'approve' ? 'approve' : 'reject',
                    reason: input.reason ?? '',
                    createdAt: nowUtcIso(this.now())
                };
                this.state.candidateDecisions.set(decision.id, decision);
            }
            this.adminAudit({
                adminId: admin.id,
                action: `candidate_${input.action}`,
                entityType: 'event_candidate',
                entityId: candidate.id,
                reason: input.reason ?? 'candidate review',
                requestId: input.requestId,
                diff: {
                    status: candidate.status
                }
            });
            return {
                statusCode: 200,
                body: {
                    candidate_id: candidate.id,
                    status: candidate.status
                }
            };
        }).body;
    }
    candidateStartReview(input) {
        return this.transitionCandidate({ ...input, action: 'start-review' }, ['new'], 'reviewing');
    }
    candidateApprove(input) {
        return this.transitionCandidate({ ...input, action: 'approve' }, ['new', 'reviewing'], 'approved');
    }
    candidateReject(input) {
        return this.transitionCandidate({ ...input, action: 'reject' }, ['new', 'reviewing'], 'rejected');
    }
    candidateConvert(input) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:candidate:convert`, rateLimitRules.adminWriteGeneral, nowUnixSeconds(this.now()));
        const candidate = this.state.eventCandidates.get(input.candidateId);
        if (!candidate) {
            throw new AppError('CANDIDATE_NOT_FOUND', 'Candidate not found.', 404);
        }
        return this.withIdempotency('admin.candidates.convert', input.idempotencyKey, input, () => {
            if (candidate.status !== 'approved') {
                if (candidate.status === 'converted') {
                    const existingLink = [...this.state.candidateLinks.values()].find((link) => link.candidateId === candidate.id);
                    if (!existingLink) {
                        throw new AppError('CANDIDATE_INVALID_STATE', 'Candidate already converted without link record.');
                    }
                    return {
                        statusCode: 200,
                        body: {
                            candidate_id: candidate.id,
                            status: candidate.status,
                            market_id: existingLink.marketId
                        }
                    };
                }
                throw new AppError('CANDIDATE_INVALID_STATE', 'Candidate must be approved before convert.');
            }
            const closeAt = new Date(this.now().getTime() + 24 * 60 * 60_000);
            const resolutionDate = new Date(closeAt.getTime() + 6 * 60 * 60_000);
            const llmDraft = candidate.llmOutputJson && typeof candidate.llmOutputJson === 'object' ? candidate.llmOutputJson : null;
            const draftCloseAt = llmDraft?.close_at_suggestion_utc ? new Date(llmDraft.close_at_suggestion_utc) : closeAt;
            const draftResolutionDate = llmDraft?.resolution_date_suggestion_utc ? new Date(llmDraft.resolution_date_suggestion_utc) : resolutionDate;
            const resolvedCloseAt = draftCloseAt < draftResolutionDate ? draftCloseAt : closeAt;
            const resolvedResolutionDate = draftCloseAt < draftResolutionDate ? draftResolutionDate : resolutionDate;
            const draftOptions = Array.isArray(llmDraft?.options) && llmDraft.options.length >= 2
                ? llmDraft.options.map((label, index) => ({ label: String(label), display_order: index + 1 }))
                : [
                    { label: 'はい', display_order: 1 },
                    { label: 'いいえ', display_order: 2 }
                ];
            const marketResponse = this.createMarket({
                adminId: admin.id,
                requestId: input.requestId,
                idempotencyKey: `${input.idempotencyKey}:market_create`,
                title: llmDraft?.market_question ?? candidate.title,
                description: llmDraft?.market_description ?? candidate.summary,
                category: normalizeCategoryToJapanese(llmDraft?.category ?? candidate.category),
                options: draftOptions,
                closeAt: resolvedCloseAt.toISOString(),
                resolutionDate: resolvedResolutionDate.toISOString(),
                resolutionCriteria: llmDraft?.resolution_criteria ?? 'Candidate conversion default criteria',
                resolutionSourceHint: candidate.url,
                status: 'draft',
                reason: 'candidate conversion'
            });
            candidate.status = 'converted';
            candidate.updatedAt = nowUtcIso(this.now());
            const link = {
                id: createId(),
                candidateId: candidate.id,
                marketId: marketResponse.market_id,
                createdAt: nowUtcIso(this.now())
            };
            this.state.candidateLinks.set(link.id, link);
            this.adminAudit({
                adminId: admin.id,
                action: 'candidate_convert',
                entityType: 'event_candidate',
                entityId: candidate.id,
                reason: 'candidate conversion',
                requestId: input.requestId,
                diff: {
                    market_id: marketResponse.market_id,
                    status: candidate.status
                }
            });
            return {
                statusCode: 200,
                body: {
                    candidate_id: candidate.id,
                    status: candidate.status,
                    market_id: marketResponse.market_id
                }
            };
        }).body;
    }
    setSourceEnabled(input, enabled) {
        const admin = this.requireAdmin(input.adminId, ['super_admin', 'market_admin']);
        this.rateLimiter.consume(`${admin.id}:source:${enabled ? 'enable' : 'disable'}`, rateLimitRules.adminWriteGeneral, nowUnixSeconds(this.now()));
        const source = this.state.eventSources.get(input.sourceId);
        if (!source) {
            throw new AppError('VALIDATION_FAILED', 'Event source not found.');
        }
        if (!input.reason.trim()) {
            throw new AppError('VALIDATION_FAILED', 'Reason is required.');
        }
        return this.withIdempotency(enabled ? 'admin.event-sources.enable' : 'admin.event-sources.disable', input.idempotencyKey, input, () => {
            source.enabled = enabled;
            this.adminAudit({
                adminId: admin.id,
                action: enabled ? 'enable_source' : 'disable_source',
                entityType: 'event_source',
                entityId: source.id,
                reason: input.reason,
                requestId: input.requestId,
                diff: {
                    enabled
                }
            });
            return {
                statusCode: 200,
                body: {
                    source_id: source.id,
                    enabled: source.enabled
                }
            };
        }).body;
    }
    disableEventSource(input) {
        return this.setSourceEnabled(input, false);
    }
    enableEventSource(input) {
        return this.setSourceEnabled(input, true);
    }
    ingestCandidate(input) {
        const operation = () => {
            const source = this.state.eventSources.get(input.sourceId);
            if (!source) {
                throw new AppError('VALIDATION_FAILED', 'Unknown event source.');
            }
            if (!source.enabled) {
                throw new AppError('VALIDATION_FAILED', 'Source disabled.');
            }
            const canonicalCandidateUrl = canonicalUrl(input.url);
            const candidateDomain = parseDomain(canonicalCandidateUrl);
            if (!this.sourceDomainMatches(source.domain, candidateDomain)) {
                throw new AppError('VALIDATION_FAILED', 'Candidate URL domain does not match source allowlist domain.');
            }
            const normalizedTitle = input.title.trim().replace(/\s+/g, ' ');
            const dedupeHash = sha256(`${canonicalCandidateUrl}:${normalizedTitle}:${input.publishedAt.slice(0, 10)}`);
            const existing = [...this.state.eventCandidates.values()].find((candidate) => candidate.dedupeHash === dedupeHash);
            if (existing) {
                return existing;
            }
            const candidate = {
                id: createId(),
                sourceId: source.id,
                title: input.title,
                url: input.url,
                canonicalUrl: canonicalCandidateUrl,
                normalizedTitle,
                publishedAt: input.publishedAt,
                summary: input.summary,
                dedupeHash,
                category: normalizeCategoryToJapanese(input.category),
                llmInputSha256: input.llmInputSha256 ?? null,
                llmModel: input.llmModel ?? null,
                llmPromptHash: input.llmPromptHash ?? null,
                llmOutputSha256: input.llmOutputSha256 ?? null,
                llmOutputJson: input.llmOutputJson ?? null,
                status: 'new',
                createdAt: nowUtcIso(this.now()),
                updatedAt: nowUtcIso(this.now())
            };
            this.state.eventCandidates.set(candidate.id, candidate);
            return candidate;
        };
        if (!input.idempotencyKey) {
            return operation();
        }
        return this.withIdempotency('admin.candidates.ingest', input.idempotencyKey, input, () => ({
            statusCode: 200,
            body: operation()
        })).body;
    }
    pointsEarned(userId, timeframe) {
        const now = this.now();
        const jstDayStart = toJstDayStart(now);
        let windowStart = jstDayStart;
        if (timeframe === 'weekly') {
            const day = (jstDayStart.getDay() + 6) % 7;
            windowStart = new Date(jstDayStart.getTime() - day * 24 * 60 * 60_000);
        }
        if (timeframe === 'monthly') {
            const jst = new Date(jstDayStart);
            const year = jst.getUTCFullYear();
            const month = jst.getUTCMonth();
            windowStart = new Date(Date.UTC(year, month, 1, 0, 0, 0));
        }
        const byMarket = new Map();
        const tradeIds = this.state.tradeIdsByUserId.get(userId) ?? [];
        for (const tradeId of tradeIds) {
            const trade = this.state.trades.get(tradeId);
            if (!trade) {
                continue;
            }
            const createdAt = new Date(trade.createdAt);
            if (createdAt < windowStart) {
                continue;
            }
            const current = byMarket.get(trade.marketId) ?? 0;
            byMarket.set(trade.marketId, current + (trade.proceedsPoints ?? 0) - (trade.costPoints ?? 0));
        }
        const settlementMarketIds = this.state.settlementMarketIdsByUserId.get(userId) ?? [];
        for (const marketId of settlementMarketIds) {
            const summary = this.state.settlementByMarketId.get(marketId);
            if (!summary) {
                continue;
            }
            const settledAt = new Date(summary.settledAt);
            if (settledAt < windowStart) {
                continue;
            }
            const current = byMarket.get(summary.marketId) ?? 0;
            byMarket.set(summary.marketId, current + (summary.payoutByUserId[userId] ?? 0) + (summary.voidPayoutByUserId[userId] ?? 0));
        }
        let total = 0;
        for (const value of byMarket.values()) {
            total += Math.max(value, 0);
        }
        return total;
    }
    analyticsCatalogValidation(events) {
        let missing = 0;
        const forbiddenHits = [];
        let unknownEventCount = 0;
        const unknownEventNames = new Set();
        for (const event of events) {
            for (const requiredField of REQUIRED_ANALYTICS_FIELDS) {
                if (!(requiredField in event)) {
                    missing += 1;
                }
            }
            for (const forbiddenField of FORBIDDEN_ANALYTICS_FIELDS) {
                if (forbiddenField in event) {
                    forbiddenHits.push(forbiddenField);
                }
            }
            const eventName = typeof event.event_name === 'string' ? event.event_name : '';
            if (!isRegisteredAnalyticsEvent(eventName)) {
                unknownEventCount += 1;
                if (eventName) {
                    unknownEventNames.add(eventName);
                }
            }
        }
        return {
            missing_field_rate: events.length === 0 ? 0 : missing / (events.length * REQUIRED_ANALYTICS_FIELDS.length),
            forbidden_field_hits: [...new Set(forbiddenHits)],
            unknown_event_count: unknownEventCount,
            unknown_event_rate: events.length === 0 ? 0 : unknownEventCount / events.length,
            unknown_event_names: [...unknownEventNames]
        };
    }
}
