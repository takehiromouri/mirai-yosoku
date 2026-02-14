const state = {
  accessToken: null,
  refreshToken: null,
  userId: null,
  sessionId: crypto.randomUUID(),
  selectedSegment: 'participating',
  latestQuote: null
};

const copyByCode = {
  AGE_GATE_FAILED: '年齢確認に失敗しました。18歳以上のみ利用できます。',
  PHONE_NOT_VERIFIED: '電話番号認証が必要です。',
  INSUFFICIENT_BALANCE: 'ポイントが不足しています。',
  POINTS_DEBT_PRESENT: '未処理のポイント負債があります。',
  POSITION_SIDE_CONFLICT: '同一マーケットでは片側ポジションのみ保有できます。',
  TRADING_CLOSED: 'このマーケットの取引は終了しています。',
  SLIPPAGE_EXCEEDED: '価格変動により約定できませんでした。再見積りしてください。',
  RATE_LIMITED: '操作が多すぎます。少し待ってから再試行してください。',
  INITIAL_GRANT_NOT_ELIGIBLE_DEVICE: 'この端末では初回付与対象外です。',
  INITIAL_GRANT_DEVICE_ID_REQUIRED: '初回付与には端末IDが必要です。'
};

const grantReasonLabels = {
  APPLIED: '初回付与を適用しました',
  INITIAL_GRANT_NOT_ELIGIBLE_DEVICE: '端末条件により初回付与の対象外です',
  INITIAL_GRANT_DEVICE_ID_REQUIRED: '端末IDが未設定のため初回付与は保留です',
  INITIAL_GRANT_ALREADY_APPLIED_USER: 'このアカウントは初回付与済みです'
};

function setStatus(text, isError = false) {
  const el = document.querySelector('#status');
  el.textContent = text;
  el.classList.toggle('error', isError);
}

function authHeaders(withIdempotency = false, extra = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...extra
  };
  if (state.accessToken) {
    headers.Authorization = `Bearer ${state.accessToken}`;
  }
  if (withIdempotency) {
    headers['Idempotency-Key'] = crypto.randomUUID();
  }
  return headers;
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = body?.error?.code;
    const mapped = copyByCode[code] ?? body?.error?.message ?? '通信エラー';
    throw new Error(mapped);
  }
  return body;
}

async function emitAnalytics(eventName, screenId, payload = {}) {
  const event = {
    event_id: crypto.randomUUID(),
    session_id: state.sessionId,
    screen_id: screenId,
    event_name: eventName,
    timestamp_utc: new Date().toISOString(),
    platform: 'ios',
    app_version: '0.1.0',
    auth_state: state.accessToken ? 'authenticated' : 'anonymous',
    user_id: state.userId,
    ...payload
  };

  await fetch('/api/analytics/events', {
    method: 'POST',
    headers: authHeaders(false),
    body: JSON.stringify({ events: [event] })
  }).catch(() => undefined);
}

function selectPanel(panelId) {
  document.querySelectorAll('.panel').forEach((panel) => panel.classList.remove('is-active'));
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.remove('is-active'));
  document.querySelector(`#${panelId}`)?.classList.add('is-active');
  document.querySelector(`.tab[data-panel="${panelId}"]`)?.classList.add('is-active');
  emitAnalytics(`screen_view_${panelId}`, panelId);
}

function updateWallet(points = '-') {
  document.querySelector('#walletChip').textContent = `P: ${points}`;
}

async function refreshMe() {
  if (!state.accessToken) {
    updateWallet('-');
    return;
  }
  const me = await api('/api/users/me', {
    headers: authHeaders(false)
  });
  updateWallet(me.balances.points);
  document.querySelector('#profileView').textContent = JSON.stringify(me, null, 2);
  const homeMessage = document.querySelector('#homeMessage');
  if (me.balances.points === 0) {
    homeMessage.textContent = 'ポイントが0です。予測を行うにはポイントが必要です。';
  } else {
    homeMessage.textContent = 'マーケットを選択して取引できます。';
  }
}

async function signIn() {
  const provider = document.querySelector('#provider').value;
  const providerUserId = document.querySelector('#providerUserId').value.trim();
  const inviteCode = document.querySelector('#inviteCode').value.trim();
  const providerToken = JSON.stringify({ provider_user_id: providerUserId, email: `${providerUserId}@example.com` });

  const result = await api('/api/auth/social', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({
      provider,
      provider_token: providerToken,
      invite_code: inviteCode || undefined
    })
  });

  state.accessToken = result.access_token;
  state.refreshToken = result.refresh_token;
  state.userId = result.user.id;

  await emitAnalytics('submit_auth_social', 'auth');
  await refreshMe();
  setStatus('ログインに成功しました');
}

async function completeOnboarding() {
  const displayName = document.querySelector('#displayName').value.trim();
  const gender = document.querySelector('#gender').value;
  const birthDate = document.querySelector('#birthDate').value;
  const deviceId = document.querySelector('#deviceId').value.trim();

  const result = await api('/api/onboarding/complete', {
    method: 'POST',
    headers: authHeaders(true, { 'X-Device-Id': deviceId }),
    body: JSON.stringify({
      display_name: displayName,
      gender,
      birth_date: birthDate
    })
  });

  await emitAnalytics('submit_onboarding_complete', 'auth', {
    initial_grant_reason_code: result.initial_grant.reason_code
  });

  await refreshMe();
  setStatus(`オンボーディング完了（${grantReasonLabels[result.initial_grant.reason_code] ?? '初回付与を処理しました'}）`);
}

async function phoneStart() {
  const phone = document.querySelector('#phoneNumber').value.trim();
  const result = await api('/api/phone/start', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ phone_e164: phone })
  });
  document.querySelector('#verificationId').value = result.verification_id;
  await emitAnalytics('tap_phone_start', 'auth');
  setStatus('認証コードを送信しました');
}

async function phoneConfirm() {
  const verificationId = document.querySelector('#verificationId').value.trim();
  const otp = document.querySelector('#otp').value.trim();
  await api('/api/phone/confirm', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ verification_id: verificationId, otp })
  });
  await emitAnalytics('submit_phone_confirm', 'auth');
  await refreshMe();
  setStatus('電話番号認証が完了しました');
}

function renderMarkets(items) {
  const list = document.querySelector('#marketList');
  list.innerHTML = '';

  if (items.length === 0) {
    list.innerHTML = '<li>マーケットがありません。</li>';
    return;
  }

  for (const market of items) {
    const item = document.createElement('li');
    const options = market.options.map((option) => `${option.label}: ${option.price_points_per_share}`).join(' / ');
    item.innerHTML = `<strong>${market.title}</strong><br/>${market.id}<br/>${options}`;
    item.addEventListener('click', () => {
      document.querySelector('#marketIdInput').value = market.id;
      if (market.options[0]) {
        document.querySelector('#optionIdInput').value = market.options[0].option_id;
      }
      emitAnalytics('tap_market_card', 'home', { market_id: market.id });
    });
    list.append(item);
  }
}

async function refreshHome() {
  const result = await api('/api/markets?sort=recommended');
  renderMarkets(result.items);
  await refreshMe();
  await emitAnalytics('screen_refresh_home', 'home');
}

async function requestQuote() {
  const optionId = document.querySelector('#optionIdInput').value.trim();
  const side = document.querySelector('#tradeSide').value;
  const shares = Number(document.querySelector('#tradeShares').value);

  const result = await api('/api/trades/quote', {
    method: 'POST',
    headers: authHeaders(false),
    body: JSON.stringify({ option_id: optionId, side, shares })
  });

  state.latestQuote = result.quote;
  document.querySelector('#quoteView').textContent = `見積り: ${JSON.stringify(result.quote)}`;
  await emitAnalytics('tap_predict_open', 'home', { side, shares });
}

async function executeTrade() {
  if (!state.latestQuote) {
    throw new Error('先に見積りを取得してください。');
  }

  const optionId = document.querySelector('#optionIdInput').value.trim();
  const side = document.querySelector('#tradeSide').value;
  const shares = Number(document.querySelector('#tradeShares').value);

  const body = {
    option_id: optionId,
    side,
    shares
  };

  if (side === 'buy') {
    body.max_cost_points = state.latestQuote.cost_points + Math.max(5, Math.ceil(state.latestQuote.cost_points * 0.02));
  } else {
    body.min_proceeds_points = state.latestQuote.proceeds_points - Math.max(5, Math.ceil(state.latestQuote.proceeds_points * 0.02));
  }

  const result = await api('/api/trades', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(body)
  });

  await emitAnalytics('submit_trade', 'home', {
    side,
    shares,
    market_id: result.trade.market_id,
    option_id: result.trade.option_id
  });

  await refreshMe();
  await refreshHome();
  setStatus(`注文を実行しました: ${result.trade.id}`);
}

async function loadHistory(segment) {
  state.selectedSegment = segment;
  document.querySelectorAll('.segment').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.segment === segment);
  });

  const endpoint =
    segment === 'participating' ? '/api/positions/participating?limit=20' : '/api/positions/results?limit=20';
  const result = await api(endpoint, { headers: authHeaders(false) });
  const list = document.querySelector('#historyList');
  list.innerHTML = '';

  if (result.items.length === 0) {
    list.innerHTML = '<li>履歴がありません。</li>';
  } else {
    for (const item of result.items) {
      const row = document.createElement('li');
      row.textContent = JSON.stringify(item);
      list.append(row);
    }
  }

  await emitAnalytics('navigation_history_segment', 'history', { segment });
}

async function loadReferralCode() {
  const result = await api('/api/referral/code', { headers: authHeaders(false) });
  document.querySelector('#referralView').textContent = `紹介コード: ${result.code}`;
  await emitAnalytics('tap_referral_code', 'my');
}

function bindEvents() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => selectPanel(tab.dataset.panel));
  });

  document.querySelectorAll('.segment').forEach((button) => {
    button.addEventListener('click', () => {
      loadHistory(button.dataset.segment).catch(handleError);
    });
  });

  document.querySelector('#signInButton').addEventListener('click', () => signIn().catch(handleError));
  document.querySelector('#onboardingButton').addEventListener('click', () => completeOnboarding().catch(handleError));
  document.querySelector('#phoneStartButton').addEventListener('click', () => phoneStart().catch(handleError));
  document.querySelector('#phoneConfirmButton').addEventListener('click', () => phoneConfirm().catch(handleError));
  document.querySelector('#refreshHomeButton').addEventListener('click', () => refreshHome().catch(handleError));
  document.querySelector('#quoteButton').addEventListener('click', () => requestQuote().catch(handleError));
  document.querySelector('#tradeButton').addEventListener('click', () => executeTrade().catch(handleError));
  document.querySelector('#refreshMyButton').addEventListener('click', () => refreshMe().catch(handleError));
  document.querySelector('#referralButton').addEventListener('click', () => loadReferralCode().catch(handleError));
}

function handleError(error) {
  setStatus(error.message, true);
  emitAnalytics('api_result_error', 'unknown', { message: error.message });
}

bindEvents();
refreshMe().catch(() => undefined);
refreshHome().catch(() => undefined);
loadHistory('participating').catch(() => undefined);
