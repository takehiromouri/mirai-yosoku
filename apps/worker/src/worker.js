import { Phase1Engine } from '../../../packages/core/src/engine.js';
import { nowUtcIso } from '../../../packages/core/src/time.js';
import { createApiPersistence } from '../../api/src/persistence.js';

const pollMs = Number(process.env.WORKER_POLL_MS ?? 5000);
const engine = new Phase1Engine();
const persistence = createApiPersistence();

function deliverOutboxEvents() {
  let delivered = 0;
  for (const event of engine.state.outboxEvents.values()) {
    if (event.status !== 'pending') {
      continue;
    }

    event.status = 'delivered';
    event.deliveredAt = nowUtcIso();
    delivered += 1;

    if (event.eventType === 'market_resolved' || event.eventType === 'market_voided' || event.eventType === 'market_corrected') {
      for (const user of engine.state.users.values()) {
        engine.state.notifications.set(engine.createRequestId(), {
          id: engine.createRequestId(),
          userId: user.id,
          type: event.eventType,
          title: 'マーケット結果が更新されました',
          body: `market_id=${String(event.payload.market_id ?? '')}`,
          createdAt: nowUtcIso(),
          readAt: null
        });
      }
    }
  }
  return delivered;
}

function tick() {
  persistence.hydrateEngine(engine);
  const closed = engine.closeDueMarkets();
  const delivered = deliverOutboxEvents();

  if (closed.closed_market_ids.length > 0 || delivered > 0) {
    persistence.persistEngine(engine);
  }

  // eslint-disable-next-line no-console
  console.log(
    JSON.stringify({
      at: nowUtcIso(),
      closed_markets: closed.closed_market_ids,
      delivered_outbox_events: delivered
    })
  );
}

tick();
const timer = setInterval(tick, pollMs);

process.on('SIGINT', () => {
  clearInterval(timer);
  persistence.close();
  process.exit(0);
});

process.on('SIGTERM', () => {
  clearInterval(timer);
  persistence.close();
  process.exit(0);
});
