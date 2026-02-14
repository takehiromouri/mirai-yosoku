import { describe, expect, it } from 'vitest';
import { authHeader, createHarness, idempotencyKey, loginAdmin } from '../helpers/harness.js';

describe('candidate category localization', () => {
  it('normalizes English candidate category to Japanese on conversion', async () => {
    const { client } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const ingest = await client
      .post('/api/admin/candidates/ingest')
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        source_id: 'source:nhk:top',
        title: 'Category localization test',
        url: `https://news.web.nhk/newsweb/na/na-k10015052001000?test=${Date.now()}`,
        published_at: new Date().toISOString(),
        summary: 'category mapping check',
        category: 'sports'
      });
    expect(ingest.status).toBe(200);
    const candidateId = ingest.body.candidate.id;

    const start = await client
      .post(`/api/admin/candidates/${candidateId}/start-review`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({});
    expect(start.status).toBe(200);

    const approve = await client
      .post(`/api/admin/candidates/${candidateId}/approve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({});
    expect(approve.status).toBe(200);

    const convert = await client
      .post(`/api/admin/candidates/${candidateId}/convert`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({ status: 'draft' });
    expect(convert.status).toBe(200);
    const marketId = convert.body.market_id;

    const publish = await client
      .put(`/api/admin/markets/${marketId}`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({ status: 'open', reason: 'publish for category test' });
    expect(publish.status).toBe(200);

    const detail = await client.get(`/api/markets/${marketId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.category).toBe('スポーツ');
  });
});
