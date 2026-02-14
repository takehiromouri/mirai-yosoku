import { nowUtcIso } from './time.js';
import { createId, sha256 } from './utils.js';

function mapFields(state) {
    return Object.entries(state).filter(([, value]) => value instanceof Map).map(([key]) => key);
}

const requiredMapFields = [
    'users',
    'authProviders',
    'refreshTokens',
    'adminUsers',
    'markets',
    'marketOptions',
    'marketOptionIdsByMarketId',
    'latestProbabilitySnapshotIdByMarketId',
    'trades',
    'tradeIdsByUserId',
    'positions',
    'positionSnapshots',
    'marketStateSnapshots',
    'probabilitySnapshots',
    'ledgerAccounts',
    'ledgerEntries',
    'ledgerEntryIdByIdempotencyKey',
    'ledgerBalanceByAccountId',
    'balanceProjections',
    'resolutions',
    'resolutionEvidence',
    'settlementRuns',
    'settlementByMarketId',
    'settlementMarketIdsByUserId',
    'outboxEvents',
    'eventSources',
    'eventCandidates',
    'candidateDecisions',
    'candidateLinks',
    'adminAuditLogs',
    'notifications',
    'pushTokens',
    'phoneVerifications',
    'devices',
    'idempotencyRecords',
    'rateLimitCounters',
    'referralByCode',
    'analyticsEvents',
    'jobs',
    'jobIdByJobKey',
    'operationalMetrics',
    'operationalAlerts'
];

function defaultEventSources() {
    return [
        {
            id: 'source:nhk:top',
            name: 'NHK 主要ニュース',
            domain: 'news.web.nhk',
            type: 'rss',
            feedUrl: 'https://news.web.nhk/n-data/conf/na/rss/cat0.xml',
            fetchArticle: true,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['トップ'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:nhk:politics',
            name: 'NHK 政治',
            domain: 'news.web.nhk',
            type: 'rss',
            feedUrl: 'https://news.web.nhk/n-data/conf/na/rss/cat4.xml',
            fetchArticle: true,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['政治'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:nhk:economy',
            name: 'NHK 経済',
            domain: 'news.web.nhk',
            type: 'rss',
            feedUrl: 'https://news.web.nhk/n-data/conf/na/rss/cat5.xml',
            fetchArticle: true,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['経済'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:nhk:culture',
            name: 'NHK 文化・エンタメ',
            domain: 'news.web.nhk',
            type: 'rss',
            feedUrl: 'https://news.web.nhk/n-data/conf/na/rss/cat2.xml',
            fetchArticle: true,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['文化'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:nhk:sports',
            name: 'NHK スポーツ',
            domain: 'news.web.nhk',
            type: 'rss',
            feedUrl: 'https://news.web.nhk/n-data/conf/na/rss/cat7.xml',
            fetchArticle: true,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['スポーツ'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:jma:regular',
            name: '気象庁 高頻度（定時）',
            domain: 'www.data.jma.go.jp',
            type: 'atom',
            feedUrl: 'https://www.data.jma.go.jp/developer/xml/feed/regular.xml',
            fetchArticle: false,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['天気'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        },
        {
            id: 'source:jma:extra',
            name: '気象庁 高頻度（随時）',
            domain: 'www.data.jma.go.jp',
            type: 'atom',
            feedUrl: 'https://www.data.jma.go.jp/developer/xml/feed/extra.xml',
            fetchArticle: false,
            sendToLlm: true,
            useForSettlement: true,
            enabled: true,
            categoryTags: ['気候'],
            fetchIntervalMinutes: 10,
            failureStreak: 0,
            lastFetchedAt: null
        }
    ];
}

function isLegacyPlaceholderSource(sourceId, source) {
    const domain = String(source?.domain ?? '').toLowerCase();
    const feedUrl = String(source?.feedUrl ?? '').toLowerCase();
    return sourceId === 'source:official' || domain.includes('example.com') || feedUrl.includes('example.com');
}

export function reconcileEventSources(state) {
    if (!state.eventSources || !(state.eventSources instanceof Map)) {
        state.eventSources = new Map();
    }
    for (const [sourceId, source] of state.eventSources.entries()) {
        if (isLegacyPlaceholderSource(sourceId, source)) {
            state.eventSources.delete(sourceId);
        }
    }
    for (const source of defaultEventSources()) {
        if (!state.eventSources.has(source.id)) {
            state.eventSources.set(source.id, source);
        }
    }
}

export function reconcileStateSchema(state) {
    for (const field of requiredMapFields) {
        if (!(state[field] instanceof Map)) {
            state[field] = new Map();
        }
    }
    state.marketOptionIdsByMarketId.clear();
    for (const option of state.marketOptions.values()) {
        const ids = state.marketOptionIdsByMarketId.get(option.marketId) ?? [];
        ids.push(option.id);
        state.marketOptionIdsByMarketId.set(option.marketId, ids);
    }
    for (const [marketId, optionIds] of state.marketOptionIdsByMarketId.entries()) {
        optionIds.sort((leftId, rightId) => {
            const left = state.marketOptions.get(leftId);
            const right = state.marketOptions.get(rightId);
            if (!left || !right) {
                return String(leftId).localeCompare(String(rightId));
            }
            if (left.displayOrder !== right.displayOrder) {
                return left.displayOrder - right.displayOrder;
            }
            return left.id.localeCompare(right.id);
        });
        state.marketOptionIdsByMarketId.set(marketId, optionIds);
    }
    state.latestProbabilitySnapshotIdByMarketId.clear();
    for (const snapshot of state.probabilitySnapshots.values()) {
        const currentId = state.latestProbabilitySnapshotIdByMarketId.get(snapshot.marketId);
        if (!currentId) {
            state.latestProbabilitySnapshotIdByMarketId.set(snapshot.marketId, snapshot.id);
            continue;
        }
        const current = state.probabilitySnapshots.get(currentId);
        if (!current || snapshot.snapshotAt > current.snapshotAt) {
            state.latestProbabilitySnapshotIdByMarketId.set(snapshot.marketId, snapshot.id);
        }
    }
    state.ledgerEntryIdByIdempotencyKey.clear();
    for (const entry of state.ledgerEntries.values()) {
        if (typeof entry.idempotencyKey === 'string' && entry.idempotencyKey.length > 0) {
            state.ledgerEntryIdByIdempotencyKey.set(entry.idempotencyKey, entry.id);
        }
    }
    // Rebuild derived ledger balances so runtime checks never need full entry scans.
    state.ledgerBalanceByAccountId.clear();
    for (const entry of state.ledgerEntries.values()) {
        const current = state.ledgerBalanceByAccountId.get(entry.accountId) ?? 0;
        state.ledgerBalanceByAccountId.set(entry.accountId, current + entry.amount);
    }
    state.tradeIdsByUserId.clear();
    for (const trade of state.trades.values()) {
        const ids = state.tradeIdsByUserId.get(trade.userId) ?? [];
        ids.push(trade.id);
        state.tradeIdsByUserId.set(trade.userId, ids);
    }
    state.settlementMarketIdsByUserId.clear();
    for (const summary of state.settlementByMarketId.values()) {
        const affectedUsers = new Set([
            ...Object.keys(summary.payoutByUserId ?? {}),
            ...Object.keys(summary.voidPayoutByUserId ?? {})
        ]);
        for (const userId of affectedUsers) {
            const marketIds = state.settlementMarketIdsByUserId.get(userId) ?? [];
            if (!marketIds.includes(summary.marketId)) {
                marketIds.push(summary.marketId);
            }
            state.settlementMarketIdsByUserId.set(userId, marketIds);
        }
    }
    for (const event of state.outboxEvents.values()) {
        if (typeof event.attempts !== 'number' || !Number.isFinite(event.attempts) || event.attempts < 0) {
            event.attempts = 0;
        }
        if (!('nextAttemptAt' in event)) {
            event.nextAttemptAt = null;
        }
        if (!('lastError' in event)) {
            event.lastError = null;
        }
    }
    state.jobIdByJobKey.clear();
    for (const job of state.jobs.values()) {
        if (!state.jobIdByJobKey.has(job.jobKey)) {
            state.jobIdByJobKey.set(job.jobKey, job.id);
        }
    }
    reconcileEventSources(state);
}

export function createInitialState(input = {}) {
    const state = {
        users: new Map(),
        authProviders: new Map(),
        refreshTokens: new Map(),
        adminUsers: new Map(),
        markets: new Map(),
        marketOptions: new Map(),
        marketOptionIdsByMarketId: new Map(),
        latestProbabilitySnapshotIdByMarketId: new Map(),
        trades: new Map(),
        tradeIdsByUserId: new Map(),
        positions: new Map(),
        positionSnapshots: new Map(),
        marketStateSnapshots: new Map(),
        probabilitySnapshots: new Map(),
        ledgerAccounts: new Map(),
        ledgerEntries: new Map(),
        ledgerEntryIdByIdempotencyKey: new Map(),
        ledgerBalanceByAccountId: new Map(),
        balanceProjections: new Map(),
        resolutions: new Map(),
        resolutionEvidence: new Map(),
        settlementRuns: new Map(),
        settlementByMarketId: new Map(),
        settlementMarketIdsByUserId: new Map(),
        outboxEvents: new Map(),
        eventSources: new Map(),
        eventCandidates: new Map(),
        candidateDecisions: new Map(),
        candidateLinks: new Map(),
        adminAuditLogs: new Map(),
        notifications: new Map(),
        pushTokens: new Map(),
        phoneVerifications: new Map(),
        devices: new Map(),
        idempotencyRecords: new Map(),
        rateLimitCounters: new Map(),
        referralByCode: new Map(),
        analyticsEvents: new Map(),
        jobs: new Map(),
        jobIdByJobKey: new Map(),
        operationalMetrics: new Map(),
        operationalAlerts: new Map()
    };
    const platformAccountId = 'ledger:platform';
    const platformAccount = {
        id: platformAccountId,
        type: 'platform_reserve',
        userId: null,
        marketId: null
    };
    state.ledgerAccounts.set(platformAccount.id, platformAccount);
    const platformBalance = input.platformReservePoints ?? 10_000_000;
    const platformFunding = {
        id: createId(),
        accountId: platformAccount.id,
        amount: platformBalance,
        type: 'admin_adjustment',
        referenceType: 'bootstrap',
        referenceId: 'platform_funding',
        idempotencyKey: null,
        reason: 'Platform reserve bootstrap',
        createdAt: nowUtcIso()
    };
    state.ledgerEntries.set(platformFunding.id, platformFunding);
    state.ledgerBalanceByAccountId.set(platformAccount.id, platformBalance);
    for (const seedUser of input.seedUsers ?? []) {
        const now = nowUtcIso();
        const user = {
            id: seedUser.id,
            createdAt: now,
            updatedAt: now,
            displayName: seedUser.displayName,
            avatarUrl: null,
            gender: null,
            birthDate: null,
            onboardingCompleted: false,
            ageGatePassed: false,
            phoneVerified: false,
            phoneE164Masked: null,
            phoneE164Hash: null,
            phoneVerifiedAt: null,
            inviteCodeEntered: null,
            referralCode: null,
            referralAppliedCode: null,
            initialGrantApplied: false,
            banned: false
        };
        state.users.set(user.id, user);
        const account = {
            id: `ledger:user:${user.id}`,
            type: 'user',
            userId: user.id,
            marketId: null
        };
        state.ledgerAccounts.set(account.id, account);
        const projection = {
            userId: user.id,
            pointsBalance: 0,
            pointsDebt: 0,
            updatedAt: now,
            signedLedgerTotal: 0
        };
        state.balanceProjections.set(user.id, projection);
    }
    for (const adminSeed of input.seedAdmins ?? [
        { email: 'super@example.com', password: 'super-pass', role: 'super_admin' },
        { email: 'market@example.com', password: 'market-pass', role: 'market_admin' },
        { email: 'support@example.com', password: 'support-pass', role: 'support' }
    ]) {
        const admin = {
            id: createId(),
            email: adminSeed.email,
            passwordHash: sha256(adminSeed.password),
            role: adminSeed.role,
            createdAt: nowUtcIso()
        };
        state.adminUsers.set(admin.id, admin);
    }
    reconcileEventSources(state);
    const welcomeNotification = {
        id: createId(),
        userId: '__system__',
        type: 'system',
        title: 'Phase 1 boot',
        body: 'System initialized',
        createdAt: nowUtcIso(),
        readAt: null
    };
    state.notifications.set(welcomeNotification.id, welcomeNotification);
    return state;
}

export function serializeState(state) {
    const serialized = {};
    for (const [key, value] of Object.entries(state)) {
        if (value instanceof Map) {
            serialized[key] = [...value.entries()];
            continue;
        }
        serialized[key] = value;
    }
    return serialized;
}

export function deserializeState(serializedState) {
    const state = createInitialState();
    if (!serializedState || typeof serializedState !== 'object') {
        return state;
    }
    const defaultMapFields = new Set(mapFields(state));
    for (const [key, value] of Object.entries(serializedState)) {
        if (defaultMapFields.has(key) && Array.isArray(value)) {
            state[key] = new Map(value);
            continue;
        }
        state[key] = value;
    }
    reconcileStateSchema(state);
    return state;
}
