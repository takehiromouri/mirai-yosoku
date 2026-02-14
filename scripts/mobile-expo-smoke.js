import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';

const root = path.resolve('.');
const artifactDir = path.join(root, 'artifacts/smoke/mobile-expo');
const databasePath = path.join(root, 'data/phase1-mobile-expo.sqlite');

mkdirSync(artifactDir, { recursive: true });
rmSync(databasePath, { force: true });

const apiLogPath = path.join(artifactDir, 'mobile-expo-api.log');
const workerLogPath = path.join(artifactDir, 'mobile-expo-worker.log');
const expoLogPath = path.join(artifactDir, 'mobile-expo-web.log');
const summaryPath = path.join(artifactDir, 'mobile-expo-smoke-summary.json');
const tracesPath = path.join(artifactDir, 'mobile-expo-request-traces.json');
const analyticsPath = path.join(artifactDir, 'mobile-expo-analytics-events.json');
const requestEvidencePath = path.join(artifactDir, 'mobile-expo-requests.json');
const homeScreenshotPath = path.join(artifactDir, 'mobile-expo-home.png');
const historyScreenshotPath = path.join(artifactDir, 'mobile-expo-history.png');
const myPageScreenshotPath = path.join(artifactDir, 'mobile-expo-my-page.png');

writeFileSync(apiLogPath, '');
writeFileSync(workerLogPath, '');
writeFileSync(expoLogPath, '');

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

async function waitForHttp(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // retry
    }
    await sleep(500);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function waitForCondition(label, callback, timeoutMs = 20_000, intervalMs = 250) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await callback();
    if (result) {
      return;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

function idem() {
  return crypto.randomUUID();
}

const requestEvidence = [];

async function apiCall(baseUrl, method, pathname, options = {}) {
  const { body, token, idempotent = false } = options;
  const headers = {
    'Content-Type': 'application/json'
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (idempotent) {
    headers['Idempotency-Key'] = idem();
  }

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const payload = await response.json().catch(() => ({}));
  requestEvidence.push({
    at: new Date().toISOString(),
    method,
    pathname,
    status: response.status,
    request_body: body ?? null,
    response_body: payload
  });

  return {
    status: response.status,
    body: payload
  };
}

function mustStatus(actual, expected, label, payload) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}: ${JSON.stringify(payload)}`);
  }
}

async function run() {
  const apiPort = Number(process.env.MOBILE_SMOKE_API_PORT ?? 3205);
  const expoPort = Number(process.env.MOBILE_SMOKE_EXPO_PORT ?? 19006);
  const baseUrl = `http://127.0.0.1:${apiPort}`;
  const expoUrl = `http://127.0.0.1:${expoPort}`;

  const api = spawnService('node', ['apps/api/src/server.js'], apiLogPath, {
    PORT: String(apiPort)
  });

  const worker = spawnService('node', ['apps/worker/src/worker.js'], workerLogPath, {
    WORKER_POLL_MS: '1000'
  });

  const expo = spawnService(
    'pnpm',
    [
      '--filter',
      '@mirai/mobile-expo',
      'exec',
      'expo',
      'start',
      '--web',
      '--port',
      String(expoPort),
      '--non-interactive',
      '--clear'
    ],
    expoLogPath,
    {
      EXPO_PUBLIC_API_BASE_URL: baseUrl,
      EXPO_PUBLIC_APP_VERSION: '0.1.0-smoke',
      BROWSER: 'none'
    }
  );

  let browser;
  let context;

  try {
    await waitForHttp(`${baseUrl}/healthz`, 30_000);
    await waitForHttp(expoUrl, 90_000);

    const adminLogin = await apiCall(baseUrl, 'POST', '/api/admin/auth/login', {
      idempotent: true,
      body: { email: 'market@example.com', password: 'market-pass' }
    });
    mustStatus(adminLogin.status, 200, 'admin login', adminLogin.body);
    const adminToken = adminLogin.body.access_token;

    const marketTitle = `Expoスモークマーケット-${Date.now()}`;
    const now = Date.now();
    const closeAt = new Date(now + 25_000).toISOString();
    const resolutionDate = new Date(now + 35_000).toISOString();

    const createMarket = await apiCall(baseUrl, 'POST', '/api/admin/markets', {
      token: adminToken,
      idempotent: true,
      body: {
        title: marketTitle,
        description: 'Expo smoke verification market',
        category: 'top',
        options: [
          { label: 'はい', display_order: 1 },
          { label: 'いいえ', display_order: 2 }
        ],
        close_at: closeAt,
        resolution_date: resolutionDate,
        resolution_criteria: 'smoke criteria',
        resolution_source_hint: 'https://example.com/smoke',
        status: 'open',
        featured: true,
        reason: 'expo smoke market'
      }
    });
    mustStatus(createMarket.status, 200, 'create market', createMarket.body);

    const marketId = createMarket.body.market_id;
    const marketDetail = await apiCall(baseUrl, 'GET', `/api/markets/${marketId}`);
    mustStatus(marketDetail.status, 200, 'market detail', marketDetail.body);
    const winningOptionId = marketDetail.body.options[0].option_id;

    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({ viewport: { width: 420, height: 900 } });
    const page = await context.newPage();

    let userAccessToken = null;
    let userId = null;

    page.on('response', async (response) => {
      const url = response.url();
      if (url.includes('/api/auth/social') && response.request().method() === 'POST') {
        const payload = await response.json().catch(() => null);
        if (payload?.access_token) {
          userAccessToken = payload.access_token;
          userId = payload?.user?.id ?? null;
        }
      }
    });

    await page.goto(expoUrl, { waitUntil: 'networkidle' });

    await page.getByTestId('signIn-providerUserId').fill(`expo-smoke-${Date.now()}`);
    await page.getByTestId('signIn-submit').click();

    await page.getByTestId('onboarding-displayName').waitFor({ timeout: 30_000 });
    await page.getByTestId('onboarding-displayName').fill('Expo検証ユーザー');
    await page.getByTestId('onboarding-birthDate').fill('1994-01-01');
    await page.getByTestId('onboarding-submit').click();

    await page.getByTestId('onboarding-go-phone').waitFor({ timeout: 30_000 });
    await page.getByTestId('onboarding-go-phone').click();

    await page.getByTestId('phone-start').waitFor({ timeout: 30_000 });
    await page.getByTestId('phone-start').click();

    await waitForCondition(
      'verification id value',
      async () => {
        const value = await page.getByTestId('phone-verificationId').inputValue();
        return value.length > 0;
      },
      20_000,
      250
    );

    await page.getByTestId('phone-confirm').click();

    await page.getByTestId('tab-home').waitFor({ timeout: 30_000 });
    await page.getByText(marketTitle).first().waitFor({ timeout: 30_000 });
    await page.getByText(marketTitle).first().click();

    await page.getByTestId(`market-option-${winningOptionId}`).waitFor({ timeout: 30_000 });
    await page.getByTestId(`market-option-${winningOptionId}`).click();
    await page.getByTestId('trade-submit').waitFor({ timeout: 15_000 });
    await page.getByTestId('trade-submit').click();

    await page.screenshot({ path: homeScreenshotPath, fullPage: true });

    await waitForCondition(
      'user access token from auth response',
      async () => Boolean(userAccessToken && userId),
      20_000,
      250
    );

    const msUntilResolution = new Date(resolutionDate).getTime() - Date.now();
    if (msUntilResolution > 0) {
      await sleep(msUntilResolution + 1_000);
    }

    const resolve = await apiCall(baseUrl, 'POST', `/api/admin/markets/${marketId}/resolve`, {
      token: adminToken,
      idempotent: true,
      body: {
        winning_option_id: winningOptionId,
        resolution_note: 'expo smoke resolved',
        reason: 'expo smoke resolve',
        evidence: [{ source_url: 'https://example.com/evidence', extracted_fact: 'winner is はい' }]
      }
    });
    mustStatus(resolve.status, 200, 'admin resolve', resolve.body);

    await page.getByTestId('market-back-home').click();
    await page.getByTestId('tab-home').waitFor({ timeout: 15_000 });
    await page.getByTestId('tab-history').click();
    const retryButton = page.getByText('再試行').first();
    if (await retryButton.isVisible().catch(() => false)) {
      await retryButton.click();
    }
    await page.getByTestId('history-segment-results').click();
    await page.getByText(marketTitle).first().waitFor({ timeout: 30_000 });
    await page.screenshot({ path: historyScreenshotPath, fullPage: true });

    await page.getByTestId('tab-my-page').click();
    await page.getByText('My Page').first().waitFor({ timeout: 15_000 });
    await page.screenshot({ path: myPageScreenshotPath, fullPage: true });

    const participating = await apiCall(baseUrl, 'GET', '/api/positions/participating?limit=20', {
      token: userAccessToken
    });
    mustStatus(participating.status, 200, 'positions participating', participating.body);

    const results = await apiCall(baseUrl, 'GET', '/api/positions/results?limit=20', {
      token: userAccessToken
    });
    mustStatus(results.status, 200, 'positions results', results.body);

    const db = new DatabaseSync(databasePath);
    const traces = db
      .prepare('SELECT request_id, method, path, status_code, created_at FROM request_traces ORDER BY id DESC LIMIT 250')
      .all();
    const analyticsEvents = db
      .prepare('SELECT event_id, event_name, screen_id, platform, user_id, timestamp_utc FROM analytics_events ORDER BY rowid DESC LIMIT 250')
      .all();
    db.close();

    writeFileSync(tracesPath, JSON.stringify(traces, null, 2));
    writeFileSync(analyticsPath, JSON.stringify(analyticsEvents, null, 2));
    writeFileSync(requestEvidencePath, JSON.stringify(requestEvidence, null, 2));

    const summary = {
      generated_at: new Date().toISOString(),
      flows: {
        expo_onboarding_phone_gate: 'pass',
        expo_trade_execution: 'pass',
        expo_history_results_render: results.body.items.some((item) => item.market_id === marketId) ? 'pass' : 'fail',
        expo_analytics_ingest: analyticsEvents.length > 0 ? 'pass' : 'fail'
      },
      market_id: marketId,
      user_id: userId,
      artifacts: {
        api_log: apiLogPath,
        worker_log: workerLogPath,
        expo_log: expoLogPath,
        requests: requestEvidencePath,
        traces: tracesPath,
        analytics_events: analyticsPath,
        home_screenshot: homeScreenshotPath,
        history_screenshot: historyScreenshotPath,
        my_page_screenshot: myPageScreenshotPath
      }
    };

    writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

    if (summary.flows.expo_history_results_render !== 'pass') {
      throw new Error('Result flow verification failed: resolved market not found in results response.');
    }

    if (summary.flows.expo_analytics_ingest !== 'pass') {
      throw new Error('Analytics verification failed: no events persisted.');
    }

    // eslint-disable-next-line no-console
    console.log(`mobile expo smoke passed: ${summaryPath}`);
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);

    for (const child of [expo, worker, api]) {
      if (child && !child.killed) {
        child.kill('SIGTERM');
      }
    }

    await sleep(500);

    for (const child of [expo, worker, api]) {
      if (child && child.exitCode === null) {
        child.kill('SIGKILL');
      }
    }
  }
}

run().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error);
  process.exit(1);
});
