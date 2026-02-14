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
        ffEnableAdminCorrection: overrides.ffEnableAdminCorrection ?? (process.env.FF_ENABLE_ADMIN_CORRECTION ?? 'true') === 'true'
    };
}