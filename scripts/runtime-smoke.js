import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve('.');
const artifactDir = path.join(root, 'artifacts/smoke');
const databasePath = path.join(root, 'data/phase1.sqlite');

mkdirSync(artifactDir, { recursive: true });
for (const pathToRemove of [databasePath, `${databasePath}-shm`, `${databasePath}-wal`]) {
  rmSync(pathToRemove, { force: true });
}

const apiLogPath = path.join(artifactDir, 'runtime-api.log');
const workerLogPath = path.join(artifactDir, 'runtime-worker.log');
const requestsPath = path.join(artifactDir, 'runtime-smoke-requests.json');
const summaryPath = path.join(artifactDir, 'runtime-smoke-summary.json');
const traceExportPath = path.join(artifactDir, 'request-traces-db.json');

writeFileSync(apiLogPath, '');
writeFileSync(workerLogPath, '');

function spawnService(command, args, logPath, extraEnv = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: databasePath,
      ...extraEnv
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout.on('data', (chunk) => {
    writeFileSync(logPath, chunk, { flag: 'a' });
  });

  child.stderr.on('data', (chunk) => {
    writeFileSync(logPath, chunk, { flag: 'a' });
  });

  return child;
}

async function waitForHealth(baseUrl, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) {
        return;
      }
    } catch {
      // ignore
    }
    await sleep(300);
  }
  throw new Error('API health check timed out');
}

function idem() {
  return crypto.randomUUID();
}

const requestEvidence = [];

async function call(baseUrl, method, pathname, options = {}) {
  const { body, token, idempotency = false, headers = {} } = options;
  /** @type {Record<string, string>} */
  const requestHeaders = {
    'Content-Type': 'application/json',
    ...headers
  };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  if (idempotency) {
    requestHeaders['Idempotency-Key'] = idem();
  }

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: requestHeaders,
    body: body ? JSON.stringify(body) : undefined
  });

  const responseBody = await response.json().catch(() => ({}));
  requestEvidence.push({
    at: new Date().toISOString(),
    method,
    pathname,
    status: response.status,
    request_body: body ?? null,
    response_body: responseBody
  });

  return {
    status: response.status,
    body: responseBody
  };
}

function must(status, expected, label, payload) {
  if (status !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${status} (${JSON.stringify(payload)})`);
  }
}

async function run() {
  const port = Number(process.env.SMOKE_PORT ?? 3105);
  const api = spawnService('node', ['apps/api/src/server.js'], apiLogPath, {
    PORT: String(port)
  });
  let worker = null;

  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await waitForHealth(baseUrl);
    worker = spawnService('node', ['apps/worker/src/worker.js'], workerLogPath, {
      WORKER_POLL_MS: '1000'
    });

    const mobileHtml = await fetch(`${baseUrl}/mobile`).then((response) => response.text());
    const adminHtml = await fetch(`${baseUrl}/admin`).then((response) => response.text());
    writeFileSync(path.join(artifactDir, 'mobile-page.html'), mobileHtml);
    writeFileSync(path.join(artifactDir, 'admin-page.html'), adminHtml);

    const adminLogin = await call(baseUrl, 'POST', '/api/admin/auth/login', {
      idempotency: true,
      body: { email: 'super@example.com', password: 'super-pass' }
    });
    must(adminLogin.status, 200, 'admin login', adminLogin.body);
    const adminToken = adminLogin.body.access_token;

    const candidate = await call(baseUrl, 'POST', '/api/admin/candidates/ingest', {
      token: adminToken,
      idempotency: true,
      body: {
        source_id: 'source:official',
        title: '台風が関東に上陸するか',
        url: 'https://example.com/news/typhoon',
        published_at: new Date().toISOString(),
        summary: '台風進路予測候補',
        category: 'top'
      }
    });
    must(candidate.status, 200, 'candidate ingest', candidate.body);
    const candidateId = candidate.body.candidate.id;

    must(
      (await call(baseUrl, 'POST', `/api/admin/candidates/${candidateId}/start-review`, {
        token: adminToken,
        idempotency: true,
        body: { reason: 'smoke review start' }
      })).status,
      200,
      'candidate start review',
      candidate.body
    );

    must(
      (await call(baseUrl, 'POST', `/api/admin/candidates/${candidateId}/approve`, {
        token: adminToken,
        idempotency: true,
        body: { reason: 'smoke approve' }
      })).status,
      200,
      'candidate approve',
      candidate.body
    );

    must(
      (await call(baseUrl, 'POST', `/api/admin/candidates/${candidateId}/convert`, {
        token: adminToken,
        idempotency: true,
        body: { status: 'draft' }
      })).status,
      200,
      'candidate convert',
      candidate.body
    );

    const userA = await call(baseUrl, 'POST', '/api/auth/social', {
      idempotency: true,
      body: {
        provider: 'google',
        provider_token: JSON.stringify({ provider_user_id: 'smoke-user-a', email: 'smoke-a@example.com' })
      }
    });
    must(userA.status, 200, 'userA sign-in', userA.body);

    const userB = await call(baseUrl, 'POST', '/api/auth/social', {
      idempotency: true,
      body: {
        provider: 'google',
        provider_token: JSON.stringify({ provider_user_id: 'smoke-user-b', email: 'smoke-b@example.com' })
      }
    });
    must(userB.status, 200, 'userB sign-in', userB.body);

    const unverified = await call(baseUrl, 'POST', '/api/auth/social', {
      idempotency: true,
      body: {
        provider: 'google',
        provider_token: JSON.stringify({ provider_user_id: 'smoke-user-unverified', email: 'smoke-u@example.com' })
      }
    });
    must(unverified.status, 200, 'unverified sign-in', unverified.body);

    const userAToken = userA.body.access_token;
    const userBToken = userB.body.access_token;
    const unverifiedToken = unverified.body.access_token;

    must(
      (await call(baseUrl, 'POST', '/api/onboarding/complete', {
        token: userAToken,
        idempotency: true,
        headers: { 'X-Device-Id': 'smoke-device-a' },
        body: {
          display_name: 'スモークA',
          gender: 'no_answer',
          birth_date: '1995-01-01'
        }
      })).status,
      200,
      'userA onboarding',
      userA.body
    );

    must(
      (await call(baseUrl, 'POST', '/api/onboarding/complete', {
        token: userBToken,
        idempotency: true,
        headers: { 'X-Device-Id': 'smoke-device-b' },
        body: {
          display_name: 'スモークB',
          gender: 'no_answer',
          birth_date: '1992-03-01'
        }
      })).status,
      200,
      'userB onboarding',
      userB.body
    );

    must(
      (await call(baseUrl, 'POST', '/api/onboarding/complete', {
        token: unverifiedToken,
        idempotency: true,
        headers: { 'X-Device-Id': 'smoke-device-u' },
        body: {
          display_name: '未認証ユーザー',
          gender: 'no_answer',
          birth_date: '1990-01-01'
        }
      })).status,
      200,
      'unverified onboarding',
      unverified.body
    );

    const phoneStartA = await call(baseUrl, 'POST', '/api/phone/start', {
      token: userAToken,
      idempotency: true,
      body: { phone_e164: '+819012341111' }
    });
    must(phoneStartA.status, 200, 'phone start A', phoneStartA.body);

    must(
      (await call(baseUrl, 'POST', '/api/phone/confirm', {
        token: userAToken,
        idempotency: true,
        body: { verification_id: phoneStartA.body.verification_id, otp: '123456' }
      })).status,
      200,
      'phone confirm A',
      phoneStartA.body
    );

    const phoneStartB = await call(baseUrl, 'POST', '/api/phone/start', {
      token: userBToken,
      idempotency: true,
      body: { phone_e164: '+819012341112' }
    });
    must(phoneStartB.status, 200, 'phone start B', phoneStartB.body);

    must(
      (await call(baseUrl, 'POST', '/api/phone/confirm', {
        token: userBToken,
        idempotency: true,
        body: { verification_id: phoneStartB.body.verification_id, otp: '123456' }
      })).status,
      200,
      'phone confirm B',
      phoneStartB.body
    );

    const closeAt = new Date(Date.now() + 3_000).toISOString();
    const resolutionDate = new Date(Date.now() + 6_000).toISOString();
    const marketOne = await call(baseUrl, 'POST', '/api/admin/markets', {
      token: adminToken,
      idempotency: true,
      body: {
        title: '明日の降水確率は50%を超えるか',
        description: '天気予報に基づく予測',
        category: 'weather',
        options: [
          { label: 'はい', display_order: 1 },
          { label: 'いいえ', display_order: 2 }
        ],
        close_at: closeAt,
        resolution_date: resolutionDate,
        resolution_criteria: 'official forecast',
        resolution_source_hint: 'https://example.com/weather',
        status: 'open',
        reason: 'smoke create market1'
      }
    });
    must(marketOne.status, 200, 'create market1', marketOne.body);

    const marketOneDetail = await call(baseUrl, 'GET', `/api/markets/${marketOne.body.market_id}`);
    const marketOneOptionA = marketOneDetail.body.options[0].option_id;
    const marketOneOptionB = marketOneDetail.body.options[1].option_id;

    const phoneGateBlocked = await call(baseUrl, 'POST', '/api/trades', {
      token: unverifiedToken,
      idempotency: true,
      body: {
        option_id: marketOneOptionA,
        side: 'buy',
        shares: 5,
        max_cost_points: 10_000
      }
    });
    must(phoneGateBlocked.status, 400, 'phone gate blocked', phoneGateBlocked.body);

    const quoteA = await call(baseUrl, 'POST', '/api/trades/quote', {
      token: userAToken,
      body: {
        option_id: marketOneOptionA,
        side: 'buy',
        shares: 5
      }
    });
    must(quoteA.status, 200, 'quote userA', quoteA.body);

    const tradeA = await call(baseUrl, 'POST', '/api/trades', {
      token: userAToken,
      idempotency: true,
      body: {
        option_id: marketOneOptionA,
        side: 'buy',
        shares: 5,
        max_cost_points: quoteA.body.quote.cost_points + 30
      }
    });
    must(tradeA.status, 200, 'trade userA', tradeA.body);

    await sleep(7_000);

    const resolve = await call(baseUrl, 'POST', `/api/admin/markets/${marketOne.body.market_id}/resolve`, {
      token: adminToken,
      idempotency: true,
      body: {
        winning_option_id: marketOneOptionA,
        resolution_note: 'official result',
        reason: 'smoke resolve',
        evidence: [
          {
            source_url: 'https://example.com/weather/result',
            extracted_fact: 'はい が的中'
          }
        ]
      }
    });
    must(resolve.status, 200, 'resolve market1', resolve.body);

    const marketOneResults = await call(baseUrl, 'GET', '/api/positions/results?limit=20', {
      token: userAToken
    });
    must(marketOneResults.status, 200, 'results userA', marketOneResults.body);

    const adjust = await call(baseUrl, 'POST', `/api/admin/users/${userA.body.user.id}/adjust-balance`, {
      token: adminToken,
      idempotency: true,
      body: {
        amount_points: -400,
        reason: 'smoke debt prep',
        incident_reference_id: 'INC-SMOKE-1'
      }
    });
    must(adjust.status, 200, 'adjust balance', adjust.body);

    const correction = await call(baseUrl, 'POST', `/api/admin/markets/${marketOne.body.market_id}/correct`, {
      token: adminToken,
      idempotency: true,
      body: {
        winning_option_id: marketOneOptionB,
        reason: 'smoke correction',
        evidence: [
          {
            source_url: 'https://example.com/weather/correction',
            extracted_fact: '結果を訂正'
          }
        ]
      }
    });
    must(correction.status, 200, 'correct market1', correction.body);

    const debtBlocked = await call(baseUrl, 'POST', '/api/trades', {
      token: userAToken,
      idempotency: true,
      body: {
        option_id: marketOneOptionA,
        side: 'buy',
        shares: 1,
        max_cost_points: 1000
      }
    });
    must(debtBlocked.status, 400, 'debt trade blocked', debtBlocked.body);

    const marketTwo = await call(baseUrl, 'POST', '/api/admin/markets', {
      token: adminToken,
      idempotency: true,
      body: {
        title: '明日の気温は20度以上か',
        description: '別マーケット',
        category: 'weather',
        options: [
          { label: 'はい', display_order: 1 },
          { label: 'いいえ', display_order: 2 }
        ],
        close_at: new Date(Date.now() + 60_000).toISOString(),
        resolution_date: new Date(Date.now() + 120_000).toISOString(),
        resolution_criteria: 'official weather source',
        resolution_source_hint: 'https://example.com/weather/2',
        status: 'open',
        reason: 'smoke create market2'
      }
    });
    must(marketTwo.status, 200, 'create market2', marketTwo.body);

    const marketTwoDetail = await call(baseUrl, 'GET', `/api/markets/${marketTwo.body.market_id}`);
    const marketTwoOption = marketTwoDetail.body.options[0].option_id;

    const quoteB = await call(baseUrl, 'POST', '/api/trades/quote', {
      token: userBToken,
      body: {
        option_id: marketTwoOption,
        side: 'buy',
        shares: 3
      }
    });
    must(quoteB.status, 200, 'quote userB', quoteB.body);

    const tradeB = await call(baseUrl, 'POST', '/api/trades', {
      token: userBToken,
      idempotency: true,
      body: {
        option_id: marketTwoOption,
        side: 'buy',
        shares: 3,
        max_cost_points: quoteB.body.quote.cost_points + 20
      }
    });
    must(tradeB.status, 200, 'trade userB', tradeB.body);

    const voided = await call(baseUrl, 'POST', `/api/admin/markets/${marketTwo.body.market_id}/void`, {
      token: adminToken,
      idempotency: true,
      body: { reason: 'smoke void' }
    });
    must(voided.status, 200, 'void market2', voided.body);

    const analytics = await call(baseUrl, 'POST', '/api/analytics/events', {
      token: userBToken,
      body: {
        events: [
          {
            event_id: crypto.randomUUID(),
            session_id: crypto.randomUUID(),
            screen_id: 'home',
            event_name: 'screen_view_home',
            timestamp_utc: new Date().toISOString(),
            platform: 'ios',
            app_version: '0.1.0',
            auth_state: 'authenticated',
            user_id: userB.body.user.id
          }
        ]
      }
    });
    must(analytics.status, 200, 'analytics events', analytics.body);

    writeFileSync(requestsPath, JSON.stringify(requestEvidence, null, 2));

    const db = new DatabaseSync(databasePath);
    const traceRows = db.prepare('SELECT * FROM request_traces ORDER BY id ASC').all();
    const analyticsCount = db.prepare('SELECT COUNT(*) AS count FROM analytics_events').get();
    db.close();

    writeFileSync(traceExportPath, JSON.stringify(traceRows, null, 2));

    const summary = {
      generated_at: new Date().toISOString(),
      flows: {
        onboarding_phone_gate: 'pass',
        trade_quote_execute: 'pass',
        history_results: 'pass',
        admin_resolve_void_correct: 'pass',
        analytics_ingest: 'pass'
      },
      trace_count: traceRows.length,
      analytics_event_count: Number(analyticsCount.count),
      artifacts: {
        api_log: apiLogPath,
        worker_log: workerLogPath,
        requests: requestsPath,
        db_traces: traceExportPath,
        mobile_html: path.join(artifactDir, 'mobile-page.html'),
        admin_html: path.join(artifactDir, 'admin-page.html'),
        mobile_screenshot: path.join(artifactDir, 'mobile-screenshot.png'),
        admin_screenshot: path.join(artifactDir, 'admin-screenshot.png')
      }
    };

    writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  } finally {
    if (!api.killed) {
      api.kill('SIGTERM');
    }
    if (worker && !worker.killed) {
      worker.kill('SIGTERM');
    }
    await sleep(500);
  }
}

run().catch((error) => {
  writeFileSync(summaryPath, JSON.stringify({ error: error.message }, null, 2));
  throw error;
});
