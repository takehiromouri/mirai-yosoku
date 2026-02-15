import { ACCESS_TOKEN_TTL_SECONDS, INITIAL_GRANT_POINTS, REFRESH_TOKEN_TTL_DAYS } from './constants.js';
export function resolveConfig(overrides = {}) {
    return {
        appEnv: overrides.appEnv ?? process.env.APP_ENV ?? 'local',
        appTimezone: overrides.appTimezone ?? process.env.APP_TIMEZONE ?? 'Asia/Tokyo',
        jwtAccessSecret: overrides.jwtAccessSecret ?? process.env.JWT_ACCESS_SECRET ?? 'dev-user-secret',
        jwtAdminAccessSecret: overrides.jwtAdminAccessSecret ?? process.env.JWT_ADMIN_ACCESS_SECRET ?? 'dev-admin-secret',
        refreshTokenPepper: overrides.refreshTokenPepper ?? process.env.REFRESH_TOKEN_PEPPER ?? 'dev-pepper',
        deviceIdSalt: overrides.deviceIdSalt ?? process.env.DEVICE_ID_SALT ?? 'dev-device-salt',
        phoneHashPepper: overrides.phoneHashPepper ?? process.env.PHONE_HASH_PEPPER ?? 'dev-phone-pepper',
        adminBootstrapSecret: overrides.adminBootstrapSecret ?? process.env.ADMIN_BOOTSTRAP_SECRET ?? 'bootstrap-secret',
        smsOtpProvider: overrides.smsOtpProvider ??
            process.env.SMS_OTP_PROVIDER ??
            'fake',
        smsOtpTestCode: overrides.smsOtpTestCode ?? process.env.SMS_OTP_TEST_CODE ?? '123456',
        initialGrantPoints: overrides.initialGrantPoints ?? Number(process.env.INITIAL_GRANT_POINTS ?? INITIAL_GRANT_POINTS),
        accessTokenTtlSeconds: overrides.accessTokenTtlSeconds ??
            Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? ACCESS_TOKEN_TTL_SECONDS),
        refreshTokenTtlDays: overrides.refreshTokenTtlDays ?? Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? REFRESH_TOKEN_TTL_DAYS),
        platformReserveUserId: overrides.platformReserveUserId ?? process.env.PLATFORM_RESERVE_USER_ID ?? 'platform',
        allowlistStrictMode: overrides.allowlistStrictMode ?? (process.env.ALLOWLIST_STRICT_MODE ?? 'true') === 'true',
        ingestFailureDisableThreshold: overrides.ingestFailureDisableThreshold ??
            Number(process.env.INGEST_FAILURE_DISABLE_THRESHOLD ?? '20'),
        ffEnableAdminCorrection: overrides.ffEnableAdminCorrection ?? (process.env.FF_ENABLE_ADMIN_CORRECTION ?? 'true') === 'true',
        ffEnableEventIngestion: overrides.ffEnableEventIngestion ?? (process.env.FF_ENABLE_EVENT_INGESTION ?? 'true') === 'true',
        ffEnablePushNotifications: overrides.ffEnablePushNotifications ?? (process.env.FF_ENABLE_PUSH_NOTIFICATIONS ?? 'true') === 'true',
        evidenceFetchTimeoutMs: overrides.evidenceFetchTimeoutMs ?? Number(process.env.EVIDENCE_FETCH_TIMEOUT_MS ?? '10000'),
        evidenceMaxBytes: overrides.evidenceMaxBytes ?? Number(process.env.EVIDENCE_MAX_BYTES ?? '1048576'),
        pushProvider: overrides.pushProvider ?? process.env.PUSH_PROVIDER ?? 'noop',
        expoAccessToken: overrides.expoAccessToken ?? process.env.EXPO_ACCESS_TOKEN ?? '',
        analyticsCatalogStrictMode: overrides.analyticsCatalogStrictMode ?? (process.env.ANALYTICS_CATALOG_STRICT_MODE ?? 'false') === 'true',
        metricsEnabled: overrides.metricsEnabled ?? (process.env.METRICS_ENABLED ?? 'true') === 'true',
        requestTraceEnabled: overrides.requestTraceEnabled ??
            (process.env.REQUEST_TRACE_ENABLED ?? ((process.env.APP_ENV ?? 'local') === 'local' ? 'true' : 'false')) === 'true',
        openRouterApiKey: overrides.openRouterApiKey ?? process.env.OPENROUTER_API_KEY ?? '',
        openRouterModel: overrides.openRouterModel ?? process.env.OPENROUTER_MODEL ?? 'openai/gpt-4o-mini',
        openRouterBaseUrl: overrides.openRouterBaseUrl ?? process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1',
        openRouterTimeoutMs: overrides.openRouterTimeoutMs ?? Number(process.env.OPENROUTER_TIMEOUT_MS ?? '15000'),
        openRouterMaxRetries: overrides.openRouterMaxRetries ?? Number(process.env.OPENROUTER_MAX_RETRIES ?? '3'),
        housekeepingIntervalSeconds: overrides.housekeepingIntervalSeconds ??
            Number(process.env.HOUSEKEEPING_INTERVAL_SECONDS ?? '60'),
        housekeepingScanLimit: overrides.housekeepingScanLimit ??
            Number(process.env.HOUSEKEEPING_SCAN_LIMIT ?? '10000'),
        idempotencyRetentionSeconds: overrides.idempotencyRetentionSeconds ??
            Number(process.env.IDEMPOTENCY_RETENTION_SECONDS ?? '86400'),
        rateLimitRetentionSeconds: overrides.rateLimitRetentionSeconds ??
            Number(process.env.RATE_LIMIT_RETENTION_SECONDS ?? '86400'),
        outboxMaxAttempts: overrides.outboxMaxAttempts ?? Number(process.env.OUTBOX_MAX_ATTEMPTS ?? '5'),
        outboxBaseBackoffMs: overrides.outboxBaseBackoffMs ?? Number(process.env.OUTBOX_BASE_BACKOFF_MS ?? '1000'),
        outboxDeliveryBatchSize: overrides.outboxDeliveryBatchSize ?? Number(process.env.OUTBOX_DELIVERY_BATCH_SIZE ?? '200'),
        outboxRetentionSeconds: overrides.outboxRetentionSeconds ?? Number(process.env.OUTBOX_RETENTION_SECONDS ?? '604800')
    };
}
