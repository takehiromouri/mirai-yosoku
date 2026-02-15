import { describe, expect, it } from 'vitest';
import { deliverOutboxEvents } from '../../apps/worker/src/job-handlers.js';
import { createHarness, signInUser } from '../helpers/harness.js';

function createOutboxEvent(userId) {
  return {
    id: 'outbox-1',
    status: 'pending',
    eventType: 'market_resolved',
    payload: {
      market_id: 'market-1',
      affected_users: [userId]
    },
    createdAt: '2026-02-14T00:00:00.000Z',
    deliveredAt: null,
    attempts: 0,
    nextAttemptAt: null,
    lastError: null
  };
}

describe('outbox delivery retries', () => {
  it('retries transient push failures with backoff and succeeds on later attempt', async () => {
    const { engine, client } = createHarness({
      ffEnablePushNotifications: true,
      pushProvider: 'expo',
      outboxMaxAttempts: 3,
      outboxBaseBackoffMs: 1000
    });

    const signed = await signInUser(client, 'outbox-user-a');
    engine.state.pushTokens.set('push-1', {
      id: 'push-1',
      userId: signed.userId,
      token: 'ExpoPushToken[test]',
      platform: 'ios',
      createdAt: '2026-02-14T00:00:00.000Z',
      disabledAt: null
    });

    const event = createOutboxEvent(signed.userId);
    engine.state.outboxEvents.set(event.id, event);

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    let callCount = 0;
    const fetchImpl = async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response('push failed', { status: 500 });
      }
      return new Response(JSON.stringify({ data: { status: 'ok' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    };

    const first = await deliverOutboxEvents(engine, { fetchImpl });
    expect(first.delivered).toBe(0);
    expect(first.failed).toBe(1);
    expect(event.status).toBe('pending');
    expect(event.attempts).toBe(1);
    expect(event.nextAttemptAt).toBeTruthy();
    expect(engine.state.pushTokens.get('push-1')?.disabledAt).toBeNull();

    const skipped = await deliverOutboxEvents(engine, { fetchImpl });
    expect(skipped.delivered).toBe(0);
    expect(skipped.failed).toBe(0);
    expect(event.status).toBe('pending');
    expect(event.attempts).toBe(1);

    now = new Date(new Date(String(event.nextAttemptAt)).getTime() + 1);
    const second = await deliverOutboxEvents(engine, { fetchImpl });
    expect(second.delivered).toBe(1);
    expect(second.failed).toBe(0);
    expect(event.status).toBe('delivered');
    expect(event.deliveredAt).toBeTruthy();
    expect(event.nextAttemptAt).toBeNull();
  });

  it('marks outbox events failed after max attempts', async () => {
    const { engine, client } = createHarness({
      ffEnablePushNotifications: true,
      pushProvider: 'expo',
      outboxMaxAttempts: 2,
      outboxBaseBackoffMs: 1000
    });

    const signed = await signInUser(client, 'outbox-user-b');
    engine.state.pushTokens.set('push-2', {
      id: 'push-2',
      userId: signed.userId,
      token: 'ExpoPushToken[test]',
      platform: 'ios',
      createdAt: '2026-02-14T00:00:00.000Z',
      disabledAt: null
    });

    const event = createOutboxEvent(signed.userId);
    engine.state.outboxEvents.set(event.id, event);

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const alwaysFail = async () => new Response('push failed', { status: 500 });

    const first = await deliverOutboxEvents(engine, { fetchImpl: alwaysFail });
    expect(first.failed).toBe(1);
    expect(event.status).toBe('pending');
    expect(event.attempts).toBe(1);
    expect(engine.state.pushTokens.get('push-2')?.disabledAt).toBeNull();

    now = new Date(new Date(String(event.nextAttemptAt)).getTime() + 1);
    const second = await deliverOutboxEvents(engine, { fetchImpl: alwaysFail });
    expect(second.failed).toBe(1);
    expect(event.status).toBe('failed');
    expect(event.attempts).toBe(2);
    expect(event.deliveredAt).toBeTruthy();

    const third = await deliverOutboxEvents(engine, {
      fetchImpl: async () =>
        new Response(JSON.stringify({ data: { status: 'ok' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    });
    expect(third.delivered).toBe(0);
    expect(event.status).toBe('failed');
  });

  it('disables permanently-invalid push tokens without retrying the outbox event', async () => {
    const { engine, client } = createHarness({
      ffEnablePushNotifications: true,
      pushProvider: 'expo',
      outboxMaxAttempts: 2,
      outboxBaseBackoffMs: 1000
    });

    const signed = await signInUser(client, 'outbox-user-c');
    engine.state.pushTokens.set('push-3', {
      id: 'push-3',
      userId: signed.userId,
      token: 'ExpoPushToken[test]',
      platform: 'ios',
      createdAt: '2026-02-14T00:00:00.000Z',
      disabledAt: null
    });

    const event = createOutboxEvent(signed.userId);
    engine.state.outboxEvents.set(event.id, event);

    const result = await deliverOutboxEvents(engine, {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: {
              status: 'error',
              message: 'device not registered',
              details: { error: 'DeviceNotRegistered' }
            }
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' }
          }
        )
    });

    expect(result.delivered).toBe(1);
    expect(result.failed).toBe(0);
    expect(event.status).toBe('delivered');
    expect(event.attempts).toBe(0);
    expect(engine.state.pushTokens.get('push-3')?.disabledAt).toBeTruthy();
  });

  it('limits delivery work per tick with outbox batch size', async () => {
    const { engine, client } = createHarness({
      ffEnablePushNotifications: true,
      pushProvider: 'expo',
      outboxDeliveryBatchSize: 1
    });

    const signed = await signInUser(client, 'outbox-user-d');
    engine.state.pushTokens.set('push-4', {
      id: 'push-4',
      userId: signed.userId,
      token: 'ExpoPushToken[test]',
      platform: 'ios',
      createdAt: '2026-02-14T00:00:00.000Z',
      disabledAt: null
    });

    const firstEvent = createOutboxEvent(signed.userId);
    firstEvent.id = 'outbox-1';
    const secondEvent = createOutboxEvent(signed.userId);
    secondEvent.id = 'outbox-2';
    engine.state.outboxEvents.set(firstEvent.id, firstEvent);
    engine.state.outboxEvents.set(secondEvent.id, secondEvent);

    const fetchImpl = async () =>
      new Response(JSON.stringify({ data: { status: 'ok' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });

    const firstTick = await deliverOutboxEvents(engine, { fetchImpl });
    expect(firstTick.delivered).toBe(1);
    expect(firstEvent.status).toBe('delivered');
    expect(secondEvent.status).toBe('pending');

    const secondTick = await deliverOutboxEvents(engine, { fetchImpl });
    expect(secondTick.delivered).toBe(1);
    expect(secondEvent.status).toBe('delivered');
  });

  it('notifies all market participants when event payload omits affected_users', async () => {
    const { engine, client } = createHarness({
      ffEnablePushNotifications: false,
      pushProvider: 'noop'
    });

    const userA = await signInUser(client, 'outbox-user-e');
    const userB = await signInUser(client, 'outbox-user-f');
    engine.state.positionSnapshots.set('snapshot-a', {
      id: 'snapshot-a',
      marketId: 'market-1',
      userId: userA.userId,
      optionId: 'option-1',
      sharesAtClose: 5,
      capturedAt: '2026-02-14T00:00:00.000Z'
    });
    engine.state.positionSnapshots.set('snapshot-b', {
      id: 'snapshot-b',
      marketId: 'market-1',
      userId: userB.userId,
      optionId: 'option-2',
      sharesAtClose: 5,
      capturedAt: '2026-02-14T00:00:00.000Z'
    });
    engine.state.settlementByMarketId.set('market-1', {
      marketId: 'market-1',
      resultType: 'resolved',
      settledAt: '2026-02-14T00:01:00.000Z',
      winnerOptionId: 'option-1',
      payoutByUserId: { [userA.userId]: 500 },
      voidPayoutByUserId: {}
    });
    engine.state.outboxEvents.set('outbox-participants', {
      id: 'outbox-participants',
      status: 'pending',
      eventType: 'market_resolved',
      payload: { market_id: 'market-1' },
      createdAt: '2026-02-14T00:00:00.000Z',
      deliveredAt: null,
      attempts: 0,
      nextAttemptAt: null,
      lastError: null
    });

    const result = await deliverOutboxEvents(engine, {
      fetchImpl: async () => new Response('noop', { status: 200 })
    });
    expect(result.delivered).toBe(1);
    const notifiedUserIds = [...engine.state.notifications.values()]
      .filter((notification) => notification.type === 'market_resolved')
      .map((notification) => notification.userId)
      .sort();
    expect(notifiedUserIds).toEqual([userA.userId, userB.userId].sort());
  });
});
