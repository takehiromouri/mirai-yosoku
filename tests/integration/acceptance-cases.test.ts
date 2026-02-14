import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { createHarness, socialSignIn, completeOnboarding, verifyPhone, adminLogin, createOpenMarket, findOptionId, quoteAndTradeBuy, closeDueMarkets } from '../helpers/harness.js';
import { canonicalTabs, mobileScreenContracts } from '../../apps/mobile/src/screenContracts.js';
import { adminMinimumCapabilities } from '../../apps/admin/src/workflows.js';

describe('Acceptance cases AC-02..AC-15', () => {
  test('AC-02 under-18 onboarding is rejected without grant', async () => {
    const { client, engine } = createHarness();
    const user = await socialSignIn(client, {
      providerUserId: 'ac02-user',
      email: 'ac02-user@example.com'
    });

    const result = await completeOnboarding(client, user, {
      birthDate: '2012-01-01',
      deviceId: 'device-ac02'
    }).expect(400);

    expect(result.body.error.code).toBe('AGE_GATE_FAILED');
    expect(userLedgerEntryCount(engine, user.userId, 'onboarding_grant')).toBe(0);
  });

  test('AC-03 phone gate blocks trade execution', async () => {
    const harness = createHarness();
    const { client } = harness;
    const admin = await adminLogin(client, 'super@example.com', 'super-pass');
    const user = await socialSignIn(client, {
      providerUserId: 'ac03-user',
      email: 'ac03-user@example.com'
    });

    await completeOnboarding(client, user, { deviceId: 'device-ac03' }).expect(200);

    const marketId = await createOpenMarket(client, admin, {
      closeAt: '2026-02-14T03:00:00.000Z',
      resolutionDate: '2026-02-14T04:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');

    const blocked = await quoteAndTradeBuy(client, user, optionA, 1, 'idem-ac03-trade').expect(400);
    expect(blocked.body.error.code).toBe('PHONE_NOT_VERIFIED');
  });

  test('AC-08 candidate review -> approve -> convert creates market draft', async () => {
    const harness = createHarness();
    const { client, engine } = harness;
    const admin = await adminLogin(client, 'super@example.com', 'super-pass');

    const candidate = engine.ingestCandidate({
      sourceId: 'source:official',
      title: 'Candidate event',
      url: 'https://example.com/candidate',
      publishedAt: '2026-02-14T00:00:00.000Z',
      summary: 'Candidate summary',
      category: 'top'
    });

    const review = await client
      .post(`/api/admin/candidates/${candidate.id}/start-review`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-ac08-review')
      .send({ reason: 'start review' })
      .expect(200);
    expect(review.body.status).toBe('reviewing');

    const approve = await client
      .post(`/api/admin/candidates/${candidate.id}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-ac08-approve')
      .send({ reason: 'good candidate' })
      .expect(200);
    expect(approve.body.status).toBe('approved');

    const convert = await client
      .post(`/api/admin/candidates/${candidate.id}/convert`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-ac08-convert')
      .send({ status: 'draft' })
      .expect(200);

    expect(convert.body.status).toBe('converted');
    expect(convert.body.market_id).toBeTypeOf('string');
  });

  test('AC-09 void path credits neutral payout and marks market voided', async () => {
    const harness = createHarness();
    const { client } = harness;
    const admin = await adminLogin(client, 'super@example.com', 'super-pass');
    const user = await socialSignIn(client, {
      providerUserId: 'ac09-user',
      email: 'ac09-user@example.com'
    });

    await completeOnboarding(client, user, { deviceId: 'device-ac09' }).expect(200);
    await verifyPhone(client, user);

    const marketId = await createOpenMarket(client, admin, {
      closeAt: '2026-02-14T10:00:00.000Z',
      resolutionDate: '2026-02-14T12:00:00.000Z',
      options: [
        { label: 'A', display_order: 1 },
        { label: 'B', display_order: 2 },
        { label: 'C', display_order: 3 }
      ]
    });
    const optionA = await findOptionId(client, marketId, 'A');

    await quoteAndTradeBuy(client, user, optionA, 3, 'idem-ac09-buy').expect(200);

    const voidResponse = await client
      .post(`/api/admin/markets/${marketId}/void`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-ac09-void')
      .send({ reason: 'void reason' })
      .expect(200);

    expect(voidResponse.body.status).toBe('voided');

    const results = await client
      .get('/api/positions/results')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(200);
    expect(results.body.items[0].result_type).toBe('voided');
  });

  test('AC-11 + AC-12 + AC-13 mobile/admin minimum contracts are present', async () => {
    expect(canonicalTabs).toEqual(['Home', 'History', 'My Page']);

    const home = mobileScreenContracts.find((screen) => screen.route === '/home');
    const history = mobileScreenContracts.find((screen) => screen.route === '/history');
    const myPage = mobileScreenContracts.find((screen) => screen.route === '/my');

    expect(home).toBeDefined();
    expect(history).toBeDefined();
    expect(myPage).toBeDefined();
    expect(adminMinimumCapabilities.balanceAdjustment).toBe(true);
  });

  test('AC-15 required runbooks exist and include actionable sections', () => {
    const runbooks = [
      'docs/operations/runbook-settlement-incident.md',
      'docs/operations/runbook-balance-drift.md',
      'docs/operations/runbook-ingestion-source-failure.md',
      'docs/operations/runbook-deploy-and-rollback.md',
      'docs/operations/runbook-backfill-and-replay.md'
    ];

    for (const relativePath of runbooks) {
      const absolutePath = path.resolve(relativePath);
      const content = readFileSync(absolutePath, 'utf8');
      expect(content).toContain('## Purpose');
      expect(content).toMatch(/## (Exit criteria|Exit Criteria)/);
    }
  });
});

function userLedgerEntryCount(engine: ReturnType<typeof createHarness>['engine'], userId: string, type: string): number {
  return [...engine.state.ledgerEntries.values()].filter((entry) => {
    const account = engine.state.ledgerAccounts.get(entry.accountId);
    return account?.userId === userId && entry.type === type;
  }).length;
}
