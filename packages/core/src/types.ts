export type Provider = 'google' | 'apple';

export type MarketStatus = 'draft' | 'open' | 'betting_closed' | 'resolved' | 'voided' | 'suspended';

export type CandidateStatus = 'new' | 'reviewing' | 'approved' | 'rejected' | 'converted';

export type OutboxStatus = 'pending' | 'delivered' | 'failed';

export type SettlementRunStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export type AdminRole = 'super_admin' | 'market_admin' | 'support';

export type TradeSide = 'buy' | 'sell';

export type LedgerAccountType = 'user' | 'market_reserve' | 'platform_reserve';

export type LedgerEntryType =
  | 'onboarding_grant'
  | 'amm_market_subsidy_fund'
  | 'amm_trade_buy_debit'
  | 'amm_trade_sell_credit'
  | 'amm_settlement_payout_credit'
  | 'amm_void_payout_credit'
  | 'settlement_reversal'
  | 'admin_adjustment';

export interface User {
  id: string;
  createdAt: string;
  updatedAt: string;
  displayName: string;
  avatarUrl: string | null;
  gender: 'male' | 'female' | 'no_answer' | null;
  birthDate: string | null;
  onboardingCompleted: boolean;
  ageGatePassed: boolean;
  phoneVerified: boolean;
  phoneE164Masked: string | null;
  phoneE164Hash: string | null;
  phoneVerifiedAt: string | null;
  inviteCodeEntered: string | null;
  referralCode: string | null;
  referralAppliedCode: string | null;
  initialGrantApplied: boolean;
  banned: boolean;
}

export interface UserAuthProvider {
  id: string;
  userId: string;
  provider: Provider;
  providerUserId: string;
  email: string | null;
}

export interface RefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  revokedAt: string | null;
  expiresAt: string;
  createdAt: string;
  isAdmin: boolean;
}

export interface DeviceIdentity {
  deviceIdHash: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastUserId: string;
  initialGrantUserId: string | null;
  initialGrantAt: string | null;
}

export interface Market {
  id: string;
  title: string;
  description: string;
  category: string;
  status: MarketStatus;
  closeAt: string;
  resolutionDate: string;
  resolutionCriteria: string;
  resolutionSource: string;
  pricingModel: 'AMM_LMSR';
  bPoints: number;
  payoutPointsPerShare: number;
  featured: boolean;
  ammVersion: number;
  maxLossPoints: number;
  createdAt: string;
  updatedAt: string;
  sourceLabel: string;
  marketReserveAccountId: string | null;
  snapshotCaptured: boolean;
  latestWinnerOptionId: string | null;
}

export interface MarketOption {
  id: string;
  marketId: string;
  label: string;
  displayOrder: number;
  qPoints: number;
  isWinner: boolean | null;
}

export interface Trade {
  id: string;
  userId: string;
  marketId: string;
  optionId: string;
  side: TradeSide;
  shares: number;
  costPoints: number | null;
  proceedsPoints: number | null;
  createdAt: string;
  idempotencyKey: string;
}

export interface Position {
  id: string;
  userId: string;
  marketId: string;
  optionId: string;
  shares: number;
  updatedAt: string;
  buyCostPointsTotal: number;
  sellProceedsPointsTotal: number;
}

export interface PositionSnapshot {
  id: string;
  marketId: string;
  userId: string;
  optionId: string;
  sharesAtClose: number;
  capturedAt: string;
}

export interface MarketStateSnapshot {
  id: string;
  marketId: string;
  snapshotType: 'close' | 'settle';
  capturedAt: string;
  optionQPoints: Record<string, number>;
  positionHash: string;
}

export interface ProbabilitySnapshot {
  id: string;
  marketId: string;
  snapshotAt: string;
  bPoints: number;
  options: Array<{
    optionId: string;
    qPoints: number;
    probability: number;
    pricePointsPerShare: number;
  }>;
}

export interface LedgerAccount {
  id: string;
  type: LedgerAccountType;
  userId: string | null;
  marketId: string | null;
}

export interface LedgerEntry {
  id: string;
  accountId: string;
  amount: number;
  type: LedgerEntryType;
  referenceType: string;
  referenceId: string;
  idempotencyKey: string | null;
  reason: string | null;
  createdAt: string;
}

export interface BalanceProjection {
  userId: string;
  pointsBalance: number;
  pointsDebt: number;
  updatedAt: string;
  signedLedgerTotal: number;
}

export interface SettlementRun {
  id: string;
  marketId: string;
  status: SettlementRunStatus;
  trigger: 'resolve' | 'void' | 'correct';
  inputsHash: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface MarketResolution {
  id: string;
  marketId: string;
  winningOptionId: string;
  resolvedByAdminId: string;
  resolvedAt: string;
  resolutionNote: string;
  reason: string;
  supersedesResolutionId: string | null;
}

export interface ResolutionEvidence {
  id: string;
  resolutionId: string;
  sourceUrl: string;
  sourceDomain: string;
  capturedAtUtc: string;
  httpStatus: number;
  contentType: string;
  contentSha256: string;
  extractedFact: string;
}

export interface OutboxEvent {
  id: string;
  status: OutboxStatus;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
  deliveredAt: string | null;
}

export interface EventSource {
  id: string;
  name: string;
  domain: string;
  type: 'rss' | 'json' | 'manual';
  enabled: boolean;
  categoryTags: string[];
  fetchIntervalMinutes: number;
  failureStreak: number;
  lastFetchedAt: string | null;
}

export interface EventCandidate {
  id: string;
  sourceId: string;
  title: string;
  url: string;
  publishedAt: string;
  summary: string;
  dedupeHash: string;
  category: string;
  status: CandidateStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EventCandidateDecision {
  id: string;
  candidateId: string;
  decidedByAdminId: string;
  decision: 'approve' | 'reject';
  reason: string;
  createdAt: string;
}

export interface CandidateToMarketLink {
  id: string;
  candidateId: string;
  marketId: string;
  createdAt: string;
}

export interface AdminUser {
  id: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  createdAt: string;
}

export interface AdminAuditLog {
  id: string;
  adminId: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string;
  requestId: string;
  diff: Record<string, unknown>;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface PushToken {
  id: string;
  userId: string;
  token: string;
  platform: 'ios' | 'android';
  createdAt: string;
}

export interface PhoneVerification {
  id: string;
  userId: string;
  phoneE164Hash: string;
  phoneE164Masked: string;
  otpHash: string;
  expiresAt: string;
  attempts: number;
  createdAt: string;
  consumedAt: string | null;
}

export interface IdempotencyRecord {
  key: string;
  scope: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
  createdAt: string;
}

export interface RateLimitCounter {
  id: string;
  key: string;
  windowSeconds: number;
  windowStartEpochSeconds: number;
  count: number;
}

export interface MarketSettlementSummary {
  marketId: string;
  resultType: 'resolved' | 'voided' | 'corrected';
  settledAt: string;
  winnerOptionId: string | null;
  payoutByUserId: Record<string, number>;
  voidPayoutByUserId: Record<string, number>;
}

export interface State {
  users: Map<string, User>;
  authProviders: Map<string, UserAuthProvider>;
  refreshTokens: Map<string, RefreshToken>;
  adminUsers: Map<string, AdminUser>;
  markets: Map<string, Market>;
  marketOptions: Map<string, MarketOption>;
  trades: Map<string, Trade>;
  positions: Map<string, Position>;
  positionSnapshots: Map<string, PositionSnapshot>;
  marketStateSnapshots: Map<string, MarketStateSnapshot>;
  probabilitySnapshots: Map<string, ProbabilitySnapshot>;
  ledgerAccounts: Map<string, LedgerAccount>;
  ledgerEntries: Map<string, LedgerEntry>;
  balanceProjections: Map<string, BalanceProjection>;
  resolutions: Map<string, MarketResolution>;
  resolutionEvidence: Map<string, ResolutionEvidence>;
  settlementRuns: Map<string, SettlementRun>;
  settlementByMarketId: Map<string, MarketSettlementSummary>;
  outboxEvents: Map<string, OutboxEvent>;
  eventSources: Map<string, EventSource>;
  eventCandidates: Map<string, EventCandidate>;
  candidateDecisions: Map<string, EventCandidateDecision>;
  candidateLinks: Map<string, CandidateToMarketLink>;
  adminAuditLogs: Map<string, AdminAuditLog>;
  notifications: Map<string, Notification>;
  pushTokens: Map<string, PushToken>;
  phoneVerifications: Map<string, PhoneVerification>;
  devices: Map<string, DeviceIdentity>;
  idempotencyRecords: Map<string, IdempotencyRecord>;
  rateLimitCounters: Map<string, RateLimitCounter>;
  referralByCode: Map<string, string>;
}
