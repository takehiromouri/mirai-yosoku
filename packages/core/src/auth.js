import jwt from 'jsonwebtoken';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from './constants.js';
import { addDays, nowUnixSeconds } from './time.js';
import { createId, sha256 } from './utils.js';
export function issueTokens(config, userId, isAdmin, sessionId = createId()) {
    const accessTokenTtlSeconds = Number(config.accessTokenTtlSeconds ?? ACCESS_TOKEN_TTL_SECONDS);
    const refreshTokenTtlDays = Number(config.refreshTokenTtlDays ?? REFRESH_TOKEN_TTL_DAYS);
    const refreshToken = createId().replace(/-/g, '') + createId().replace(/-/g, '');
    const refreshTokenHash = hashRefreshToken(config.refreshTokenPepper, refreshToken);
    const refreshExpiresAt = addDays(new Date(), refreshTokenTtlDays).toISOString();
    const payload = {
        sub: userId,
        sid: sessionId,
        aud: isAdmin ? 'admin' : 'user'
    };
    const accessToken = jwt.sign(payload, isAdmin ? config.jwtAdminAccessSecret : config.jwtAccessSecret, {
        algorithm: 'HS256',
        expiresIn: accessTokenTtlSeconds
    });
    return {
        accessToken,
        refreshToken,
        refreshTokenHash,
        refreshTokenId: sessionId,
        refreshExpiresAt,
        expiresInSeconds: accessTokenTtlSeconds
    };
}
export function verifyAccessToken(config, token, expectedAudience) {
    const secret = expectedAudience === 'admin' ? config.jwtAdminAccessSecret : config.jwtAccessSecret;
    const verified = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (typeof verified === 'string') {
        throw new Error('invalid token payload');
    }
    const audience = Array.isArray(verified.aud) ? verified.aud[0] : verified.aud;
    if (audience !== expectedAudience) {
        throw new Error('invalid audience');
    }
    const sid = typeof verified.sid === 'string' ? verified.sid : undefined;
    if (typeof verified.sub !== 'string' || !sid) {
        throw new Error('missing claims');
    }
    if (typeof verified.exp !== 'number' || verified.exp <= nowUnixSeconds()) {
        throw new Error('expired');
    }
    return {
        sub: verified.sub,
        sid,
        aud: audience
    };
}
export function hashRefreshToken(pepper, refreshToken) {
    return sha256(`${refreshToken}:${pepper}`);
}
