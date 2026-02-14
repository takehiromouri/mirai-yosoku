import { nowUtcIso } from './time.js';
import { createId, sha256 } from './utils.js';

function mapFields(state) {
    return Object.entries(state).filter(([, value]) => value instanceof Map).map(([key]) => key);
}

export function createInitialState(input = {}) {
    const state = {
        users: new Map(),
        authProviders: new Map(),
        refreshTokens: new Map(),
        adminUsers: new Map(),
        markets: new Map(),
        marketOptions: new Map(),
        trades: new Map(),
        positions: new Map(),
        positionSnapshots: new Map(),
        marketStateSnapshots: new Map(),
        probabilitySnapshots: new Map(),
        ledgerAccounts: new Map(),
        ledgerEntries: new Map(),
        balanceProjections: new Map(),
        resolutions: new Map(),
        resolutionEvidence: new Map(),
        settlementRuns: new Map(),
        settlementByMarketId: new Map(),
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
        analyticsEvents: new Map()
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
    const sourceId = 'source:official';
    state.eventSources.set(sourceId, {
        id: sourceId,
        name: 'Official feed',
        domain: 'example.com',
        type: 'json',
        enabled: true,
        categoryTags: ['top'],
        fetchIntervalMinutes: 10,
        failureStreak: 0,
        lastFetchedAt: null
    });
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
    return state;
}

