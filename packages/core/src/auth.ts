import jwt from 'jsonwebtoken';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS } from '@core/constants';
import { addDays, nowUnixSeconds } from '@core/time';
import { createId, sha256 } from '@core/utils';

export interface AuthTokenConfig {
  jwtAccessSecret: string;
  jwtAdminAccessSecret: string;
  refreshTokenPepper: string;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  aud: 'user' | 'admin';
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshTokenHash: string;
  refreshTokenId: string;
  refreshExpiresAt: string;
  expiresInSeconds: number;
}

export function issueTokens(
  config: AuthTokenConfig,
  userId: string,
  isAdmin: boolean,
  sessionId = createId()
): IssuedTokens {
  const refreshToken = createId().replace(/-/g, '') + createId().replace(/-/g, '');
  const refreshTokenHash = hashRefreshToken(config.refreshTokenPepper, refreshToken);
  const refreshExpiresAt = addDays(new Date(), REFRESH_TOKEN_TTL_DAYS).toISOString();

  const payload: AccessTokenPayload = {
    sub: userId,
    sid: sessionId,
    aud: isAdmin ? 'admin' : 'user'
  };

  const accessToken = jwt.sign(payload, isAdmin ? config.jwtAdminAccessSecret : config.jwtAccessSecret, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TOKEN_TTL_SECONDS
  });

  return {
    accessToken,
    refreshToken,
    refreshTokenHash,
    refreshTokenId: sessionId,
    refreshExpiresAt,
    expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS
  };
}

export function verifyAccessToken(
  config: AuthTokenConfig,
  token: string,
  expectedAudience: 'user' | 'admin'
): AccessTokenPayload {
  const secret = expectedAudience === 'admin' ? config.jwtAdminAccessSecret : config.jwtAccessSecret;
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as AccessTokenPayload & {
    exp: number;
  };

  if (payload.aud !== expectedAudience) {
    throw new Error('invalid audience');
  }

  if (!payload.sub || !payload.sid) {
    throw new Error('missing claims');
  }

  if (payload.exp <= nowUnixSeconds()) {
    throw new Error('expired');
  }

  return {
    sub: payload.sub,
    sid: payload.sid,
    aud: payload.aud
  };
}

export function hashRefreshToken(pepper: string, refreshToken: string): string {
  return sha256(`${refreshToken}:${pepper}`);
}
