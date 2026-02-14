import express from 'express';
import { z } from 'zod';
import { verifyAccessToken } from '../../../packages/core/src/auth.js';
import { AppError, errorStatusMap, toAppError } from '../../../packages/core/src/errors.js';
import { Phase1Engine } from '../../../packages/core/src/engine.js';
const providerSchema = z.enum(['google', 'apple']);
const tradeSideSchema = z.enum(['buy', 'sell']);
function requireIdempotencyKey(request) {
    const value = request.header('Idempotency-Key');
    if (!value) {
        throw new AppError('VALIDATION_FAILED', 'Idempotency-Key header is required.');
    }
    return value;
}
function bearerToken(request) {
    const header = request.header('authorization') ?? request.header('Authorization');
    if (!header) {
        throw new AppError('UNAUTHENTICATED', 'Authorization header is required.', 401);
    }
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
        throw new AppError('UNAUTHENTICATED', 'Authorization header must use Bearer token.', 401);
    }
    return token;
}
function parseOptionalUser(request, engine) {
    const header = request.header('authorization') ?? request.header('Authorization');
    if (!header) {
        return undefined;
    }
    try {
        const token = bearerToken(request);
        const payload = verifyAccessToken({
            jwtAccessSecret: engine.config.jwtAccessSecret,
            jwtAdminAccessSecret: engine.config.jwtAdminAccessSecret,
            refreshTokenPepper: engine.config.refreshTokenPepper
        }, token, 'user');
        return payload.sub;
    }
    catch {
        return undefined;
    }
}
function requireUser(request, engine) {
    const token = bearerToken(request);
    const payload = verifyAccessToken({
        jwtAccessSecret: engine.config.jwtAccessSecret,
        jwtAdminAccessSecret: engine.config.jwtAdminAccessSecret,
        refreshTokenPepper: engine.config.refreshTokenPepper
    }, token, 'user');
    return payload.sub;
}
function requireAdmin(request, engine) {
    const token = bearerToken(request);
    const payload = verifyAccessToken({
        jwtAccessSecret: engine.config.jwtAccessSecret,
        jwtAdminAccessSecret: engine.config.jwtAdminAccessSecret,
        refreshTokenPepper: engine.config.refreshTokenPepper
    }, token, 'admin');
    return payload.sub;
}
function success(response, requestId, payload, status = 200) {
    const objectPayload = payload && typeof payload === 'object' ? payload : { data: payload };
    const body = {
        ...objectPayload,
        request_id: requestId
    };
    response.locals.responseBody = body;
    response.status(status).json(body);
}
function parseReason(request) {
    return z.string().trim().min(1).parse(request.body.reason);
}
export function createApiApp(engine = new Phase1Engine(), options = {}) {
    const app = express();
    const corsAllowedOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0);
    app.use(express.json({ limit: '1mb' }));
    app.use((request, response, next) => {
        const origin = request.header('origin');
        if (origin) {
            const allowOrigin = corsAllowedOrigins.length === 0 || corsAllowedOrigins.includes(origin);
            if (allowOrigin) {
                response.header('Access-Control-Allow-Origin', origin);
                response.header('Vary', 'Origin');
                response.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key, X-Device-Id');
                response.header('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS,HEAD');
            }
        }
        if (request.method === 'OPTIONS') {
            response.status(204).end();
            return;
        }
        next();
    });
    app.use((_request, response, next) => {
        response.locals.requestId = engine.createRequestId();
        next();
    });
    app.use((request, response, next) => {
        try {
            options.beforeEachRequest?.({
                request,
                response,
                engine
            });
            engine.runHousekeeping();
            let finalized = false;
            const finalize = () => {
                if (finalized) {
                    return;
                }
                finalized = true;
                options.afterEachRequest?.({
                    request,
                    response,
                    engine
                });
            };
            response.on('finish', finalize);
            response.on('close', finalize);
            next();
        }
        catch (error) {
            next(error);
        }
    });
    app.post('/api/auth/social', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            provider: providerSchema,
            provider_token: z.string().min(1),
            invite_code: z.string().optional()
        })
            .parse(request.body);
        const result = engine.authSocial({
            idempotencyKey,
            provider: body.provider,
            providerToken: body.provider_token,
            inviteCode: body.invite_code,
            ip: request.ip ?? '0.0.0.0'
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/auth/refresh', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ refresh_token: z.string().min(1) }).parse(request.body);
        const result = engine.authRefresh({
            idempotencyKey,
            refreshToken: body.refresh_token,
            isAdmin: false
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/auth/logout', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ refresh_token: z.string().min(1) }).parse(request.body);
        const result = engine.authLogout({
            idempotencyKey,
            userId,
            refreshToken: body.refresh_token
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/onboarding/complete', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z
            .object({
            display_name: z.string().trim().min(1).max(20),
            avatar_url: z.string().url().optional(),
            gender: z.enum(['male', 'female', 'no_answer']),
            birth_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            invite_code: z.string().regex(/^[A-Z0-9]{6,12}$/).optional()
        })
            .parse(request.body);
        const result = engine.onboardingComplete({
            idempotencyKey,
            userId,
            displayName: body.display_name,
            avatarUrl: body.avatar_url,
            gender: body.gender,
            birthDate: body.birth_date,
            inviteCode: body.invite_code,
            deviceId: request.header('X-Device-Id') ?? request.header('x-device-id')
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/markets', (request, response) => {
        const userId = parseOptionalUser(request, engine);
        const query = z
            .object({
            category: z.string().optional(),
            sort: z.enum(['recommended', 'closing_soon', 'most_participants', 'newest']).optional(),
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(50).optional()
        })
            .parse(request.query);
        const result = engine.listMarkets({
            userId,
            category: query.category,
            sort: query.sort,
            cursor: query.cursor,
            limit: query.limit
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/markets/:id', (request, response) => {
        const userId = parseOptionalUser(request, engine);
        const result = engine.marketDetail({
            marketId: request.params.id,
            userId
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/markets/:id/history', (request, response) => {
        const query = z
            .object({
            range: z.enum(['1D', '1W', '1M', 'ALL']).default('1W')
        })
            .parse(request.query);
        const result = engine.marketHistory({
            marketId: request.params.id,
            range: query.range
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/trades/quote', (request, response) => {
        const userId = requireUser(request, engine);
        const body = z
            .object({
            option_id: z.string().min(1),
            side: tradeSideSchema,
            shares: z.number().int().min(1)
        })
            .parse(request.body);
        const result = engine.tradeQuote({
            userId,
            optionId: body.option_id,
            side: body.side,
            shares: body.shares,
            ip: request.ip ?? '0.0.0.0'
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/trades', async (request, response, next) => {
        try {
            const idempotencyKey = requireIdempotencyKey(request);
            const userId = requireUser(request, engine);
            const body = z
                .object({
                option_id: z.string().min(1),
                side: tradeSideSchema,
                shares: z.number().int().min(1),
                max_cost_points: z.number().int().optional(),
                min_proceeds_points: z.number().int().optional()
            })
                .parse(request.body);
            const result = await engine.executeTrade({
                userId,
                idempotencyKey,
                optionId: body.option_id,
                side: body.side,
                shares: body.shares,
                maxCostPoints: body.max_cost_points,
                minProceedsPoints: body.min_proceeds_points,
                ip: request.ip ?? '0.0.0.0'
            });
            success(response, String(response.locals.requestId), result);
        }
        catch (error) {
            next(error);
        }
    });
    app.get('/api/positions/participating', (request, response) => {
        const userId = requireUser(request, engine);
        const query = z
            .object({
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(50).optional()
        })
            .parse(request.query);
        const result = engine.positionsParticipating({
            userId,
            cursor: query.cursor,
            limit: query.limit
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/positions/results', (request, response) => {
        const userId = requireUser(request, engine);
        const query = z
            .object({
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(50).optional()
        })
            .parse(request.query);
        const result = engine.positionsResults({
            userId,
            cursor: query.cursor,
            limit: query.limit
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/users/me', (request, response) => {
        const userId = requireUser(request, engine);
        const result = engine.me(userId);
        success(response, String(response.locals.requestId), result);
    });
    app.put('/api/users/me/profile', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z
            .object({
            display_name: z.string().trim().min(1).max(20),
            avatar_url: z.string().url().optional(),
            gender: z.enum(['male', 'female', 'no_answer']).optional()
        })
            .parse(request.body);
        const result = engine.updateProfile({
            idempotencyKey,
            userId,
            displayName: body.display_name,
            avatarUrl: body.avatar_url,
            gender: body.gender
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/users/me/avatar', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ upload_token: z.string().min(1) }).parse(request.body);
        const result = engine.setAvatar({
            idempotencyKey,
            userId,
            uploadToken: body.upload_token
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/referral/code', (request, response) => {
        const userId = requireUser(request, engine);
        const result = engine.referralCode(userId);
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/referral/apply', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ code: z.string().min(1) }).parse(request.body);
        const result = engine.referralApply({
            idempotencyKey,
            userId,
            code: body.code
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/notifications/push-token', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ token: z.string().min(1), platform: z.enum(['ios', 'android']) }).parse(request.body);
        const result = engine.pushTokenUpsert({
            idempotencyKey,
            userId,
            token: body.token,
            platform: body.platform
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/notifications', (request, response) => {
        const userId = requireUser(request, engine);
        const query = z
            .object({
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(50).optional()
        })
            .parse(request.query);
        const result = engine.notifications(userId, query.cursor, query.limit);
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/analytics/events', (request, response) => {
        const userId = parseOptionalUser(request, engine);
        const body = z
            .object({
            events: z.array(z.record(z.any())).min(1).max(200)
        })
            .parse(request.body);
        const events = body.events.map((event) => {
            if (!('user_id' in event) && userId) {
                return {
                    ...event,
                    user_id: userId
                };
            }
            if (!('user_id' in event)) {
                return {
                    ...event,
                    user_id: null
                };
            }
            return event;
        });
        const validation = engine.analyticsCatalogValidation(events);
        if (validation.missing_field_rate > 0) {
            throw new AppError('VALIDATION_FAILED', 'Analytics events are missing required fields.', 400, {
                missing_field_rate: validation.missing_field_rate
            });
        }
        if (validation.forbidden_field_hits.length > 0) {
            throw new AppError('VALIDATION_FAILED', 'Forbidden analytics fields detected.', 400, {
                forbidden_fields: validation.forbidden_field_hits
            });
        }
        if (engine.config.analyticsCatalogStrictMode && validation.unknown_event_count > 0) {
            throw new AppError('VALIDATION_FAILED', 'Unknown analytics event names detected in strict mode.', 400, {
                unknown_event_names: validation.unknown_event_names
            });
        }
        if (validation.unknown_event_count > 0) {
            engine.recordMetric('analytics.unknown_event_count', validation.unknown_event_count);
        }
        options.analyticsSink?.(events, String(response.locals.requestId));
        success(response, String(response.locals.requestId), {
            accepted: events.length,
            validation
        });
    });
    app.post('/api/phone/start', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ phone_e164: z.string().min(1) }).parse(request.body);
        const result = engine.phoneStart({
            idempotencyKey,
            userId,
            phoneE164: body.phone_e164,
            ip: request.ip ?? '0.0.0.0'
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/phone/confirm', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const userId = requireUser(request, engine);
        const body = z.object({ verification_id: z.string().min(1), otp: z.string().length(6) }).parse(request.body);
        const result = engine.phoneConfirm({
            idempotencyKey,
            userId,
            verificationId: body.verification_id,
            otp: body.otp
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/auth/login', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(request.body);
        const result = engine.adminAuthLogin({
            idempotencyKey,
            email: body.email,
            password: body.password,
            ip: request.ip ?? '0.0.0.0'
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/auth/refresh', (request, response) => {
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ refresh_token: z.string().min(1) }).parse(request.body);
        const result = engine.authRefresh({
            idempotencyKey,
            refreshToken: body.refresh_token,
            isAdmin: true
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/markets', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            title: z.string().min(1),
            description: z.string().min(1),
            category: z.string().min(1),
            options: z.array(z.object({ label: z.string().min(1), display_order: z.number().int().min(1) })).min(2).max(10),
            b_points: z.number().int().optional(),
            close_at: z.string().datetime(),
            resolution_date: z.string().datetime(),
            resolution_criteria: z.string().min(1),
            resolution_source_hint: z.string().min(1),
            status: z.enum(['draft', 'open']).optional(),
            featured: z.boolean().optional(),
            reason: z.string().optional()
        })
            .parse(request.body);
        const result = engine.createMarket({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            title: body.title,
            description: body.description,
            category: body.category,
            options: body.options,
            bPoints: body.b_points,
            closeAt: body.close_at,
            resolutionDate: body.resolution_date,
            resolutionCriteria: body.resolution_criteria,
            resolutionSourceHint: body.resolution_source_hint,
            status: body.status,
            featured: body.featured,
            reason: body.reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.put('/api/admin/markets/:id', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            title: z.string().optional(),
            description: z.string().optional(),
            category: z.string().optional(),
            featured: z.boolean().optional(),
            status: z.enum(['draft', 'open', 'betting_closed', 'resolved', 'voided', 'suspended']).optional(),
            options: z.array(z.object({ label: z.string().min(1), display_order: z.number().int().min(1) })).optional(),
            b_points: z.number().int().optional(),
            close_at: z.string().datetime().optional(),
            resolution_date: z.string().datetime().optional(),
            resolution_criteria: z.string().optional(),
            resolution_source_hint: z.string().optional(),
            reason: z.string().optional()
        })
            .parse(request.body);
        const result = engine.updateMarket({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            marketId: request.params.id,
            patch: {
                title: body.title,
                description: body.description,
                category: body.category,
                featured: body.featured,
                status: body.status,
                options: body.options,
                bPoints: body.b_points,
                closeAt: body.close_at,
                resolutionDate: body.resolution_date,
                resolutionCriteria: body.resolution_criteria,
                resolutionSourceHint: body.resolution_source_hint,
                reason: body.reason
            }
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/markets/:id/resolve', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            winning_option_id: z.string().min(1),
            resolution_note: z.string().min(1),
            reason: z.string().min(1),
            evidence: z
                .array(z.object({
                source_url: z.string().url(),
                extracted_fact: z.string().min(1)
            }))
                .min(1)
        })
            .parse(request.body);
        const result = engine.adminResolveMarket({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            marketId: request.params.id,
            winningOptionId: body.winning_option_id,
            resolutionNote: body.resolution_note,
            reason: body.reason,
            evidence: body.evidence
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/markets/:id/void', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const reason = parseReason(request);
        const result = engine.adminVoidMarket({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            marketId: request.params.id,
            reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/markets/:id/correct', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            winning_option_id: z.string().min(1),
            reason: z.string().min(1),
            evidence: z
                .array(z.object({
                source_url: z.string().url(),
                extracted_fact: z.string().min(1)
            }))
                .min(1)
        })
            .parse(request.body);
        const result = engine.adminCorrectMarket({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            marketId: request.params.id,
            winningOptionId: body.winning_option_id,
            reason: body.reason,
            evidence: body.evidence
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/candidates/ingest', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            source_id: z.string().min(1),
            title: z.string().min(1),
            url: z.string().url(),
            published_at: z.string().datetime(),
            summary: z.string().min(1),
            category: z.string().min(1),
            llm_input_sha256: z.string().optional(),
            llm_model: z.string().optional(),
            llm_prompt_hash: z.string().optional(),
            llm_output_sha256: z.string().optional(),
            llm_output_json: z.record(z.any()).optional()
        })
            .parse(request.body);
        const candidate = engine.ingestCandidate({
            idempotencyKey,
            sourceId: body.source_id,
            title: body.title,
            url: body.url,
            publishedAt: body.published_at,
            summary: body.summary,
            category: body.category,
            llmInputSha256: body.llm_input_sha256,
            llmModel: body.llm_model,
            llmPromptHash: body.llm_prompt_hash,
            llmOutputSha256: body.llm_output_sha256,
            llmOutputJson: body.llm_output_json
        });
        success(response, String(response.locals.requestId), {
            admin_id: adminId,
            candidate
        });
    });
    app.get('/api/admin/candidates', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const query = z
            .object({
            status: z.enum(['new', 'reviewing', 'approved', 'rejected', 'converted']).optional(),
            source_id: z.string().optional(),
            category: z.string().optional(),
            cursor: z.string().optional(),
            limit: z.coerce.number().int().min(1).max(50).optional()
        })
            .parse(request.query);
        const result = engine.listCandidates({
            adminId,
            status: query.status,
            sourceId: query.source_id,
            category: query.category,
            cursor: query.cursor,
            limit: query.limit
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/candidates/:id/start-review', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ reason: z.string().optional() }).parse(request.body);
        const result = engine.candidateStartReview({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            candidateId: request.params.id,
            reason: body.reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/candidates/:id/approve', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ reason: z.string().optional() }).parse(request.body);
        const result = engine.candidateApprove({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            candidateId: request.params.id,
            reason: body.reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/candidates/:id/reject', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ reason: z.string().min(1) }).parse(request.body);
        const result = engine.candidateReject({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            candidateId: request.params.id,
            reason: body.reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/candidates/:id/convert', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z.object({ status: z.literal('draft') }).parse(request.body);
        const result = engine.candidateConvert({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            candidateId: request.params.id,
            status: body.status
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/event-sources/:id/disable', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const reason = parseReason(request);
        const result = engine.disableEventSource({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            sourceId: request.params.id,
            reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/event-sources/:id/enable', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const reason = parseReason(request);
        const result = engine.enableEventSource({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            sourceId: request.params.id,
            reason
        });
        success(response, String(response.locals.requestId), result);
    });
    app.get('/api/admin/users', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const query = z.object({ q: z.string().optional() }).parse(request.query);
        const result = engine.listUsersForAdmin(adminId, query.q);
        success(response, String(response.locals.requestId), result);
    });
    app.post('/api/admin/users/:id/adjust-balance', (request, response) => {
        const adminId = requireAdmin(request, engine);
        const idempotencyKey = requireIdempotencyKey(request);
        const body = z
            .object({
            amount_points: z.number().int().refine((value) => value !== 0),
            reason: z.string().min(1),
            incident_reference_id: z.string().min(1)
        })
            .parse(request.body);
        const result = engine.adminAdjustBalance({
            adminId,
            requestId: String(response.locals.requestId),
            idempotencyKey,
            userId: request.params.id,
            amountPoints: body.amount_points,
            reason: body.reason,
            incidentReferenceId: body.incident_reference_id
        });
        success(response, String(response.locals.requestId), result);
    });
    app.use((error, _request, response, _next) => {
        if (error instanceof z.ZodError) {
            const appError = new AppError('VALIDATION_FAILED', 'Validation failed.', 400, {
                issues: error.issues
            });
            const body = {
                error: {
                    code: appError.code,
                    message: appError.message,
                    details: appError.details
                },
                request_id: String(response.locals.requestId ?? engine.createRequestId())
            };
            response.locals.responseBody = body;
            response.status(400).json(body);
            return;
        }
        const appError = toAppError(error);
        const status = appError.status ?? errorStatusMap[appError.code] ?? 400;
        const body = {
            error: {
                code: appError.code,
                message: appError.message,
                details: appError.details
            },
            request_id: String(response.locals.requestId ?? engine.createRequestId())
        };
        response.locals.responseBody = body;
        response.status(status).json(body);
    });
    return app;
}
