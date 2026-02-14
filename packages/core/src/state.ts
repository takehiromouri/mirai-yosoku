import { nowUtcIso } from '@core/time';
import type {
  AdminRole,
  AdminUser,
  BalanceProjection,
  LedgerAccount,
  LedgerEntry,
  Notification,
  State,
  User
} from '@core/types';
import { createId, sha256 } from '@core/utils';

export interface SeedAdminInput {
  email: string;
  password: string;
  role: AdminRole;
}

export interface CreateInitialStateInput {
  seedAdmins?: SeedAdminInput[];
  seedUsers?: Array<Pick<User, 'id' | 'displayName'>>;
  platformReservePoints?: number;
}

export function createInitialState(input: CreateInitialStateInput = {}): State {
  const state: State = {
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
    referralByCode: new Map()
  };

  const platformAccountId = 'ledger:platform';
  const platformAccount: LedgerAccount = {
    id: platformAccountId,
    type: 'platform_reserve',
    userId: null,
    marketId: null
  };
  state.ledgerAccounts.set(platformAccount.id, platformAccount);

  const platformBalance = input.platformReservePoints ?? 10_000_000;
  const platformFunding: LedgerEntry = {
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
    const user: User = {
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

    const account: LedgerAccount = {
      id: `ledger:user:${user.id}`,
      type: 'user',
      userId: user.id,
      marketId: null
    };
    state.ledgerAccounts.set(account.id, account);

    const projection: BalanceProjection = {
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
    const admin: AdminUser = {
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

  const welcomeNotification: Notification = {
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
