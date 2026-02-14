const state = {
  accessToken: null,
  refreshToken: null,
  lastMarketId: null
};

function byId(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element: ${id}`);
  }
  return element;
}

function setStatus(text, isError = false) {
  const status = byId('status');
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function writeOutput(payload) {
  byId('output').textContent = JSON.stringify(payload, null, 2);
}

function authHeaders(withIdempotency = false) {
  const headers = { 'Content-Type': 'application/json' };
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
    const message = body?.error?.message ?? `HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

function defaultSchedule() {
  const now = new Date();
  const closeAt = new Date(now.getTime() + 60 * 60 * 1000);
  const resolutionAt = new Date(closeAt.getTime() + 60 * 60 * 1000);
  byId('marketCloseAt').value = closeAt.toISOString();
  byId('marketResolutionAt').value = resolutionAt.toISOString();
}

async function login() {
  const email = byId('adminEmail').value.trim();
  const password = byId('adminPassword').value;
  const result = await api('/api/admin/auth/login', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ email, password })
  });
  state.accessToken = result.access_token;
  state.refreshToken = result.refresh_token;
  byId('sessionInfo').textContent = `Signed in: ${email}`;
  writeOutput(result);
  setStatus('Admin login succeeded');
}

function parsedOptions() {
  const lines = byId('marketOptions').value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((label, index) => ({ label, display_order: index + 1 }));
}

async function createMarket(status = 'draft') {
  const payload = {
    title: byId('marketTitle').value.trim(),
    description: byId('marketDescription').value.trim(),
    category: byId('marketCategory').value.trim(),
    options: parsedOptions(),
    close_at: byId('marketCloseAt').value,
    resolution_date: byId('marketResolutionAt').value,
    resolution_criteria: '公式結果に基づく',
    resolution_source_hint: byId('marketSource').value.trim(),
    status
  };
  const result = await api('/api/admin/markets', {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(payload)
  });
  state.lastMarketId = result.market_id;
  byId('marketResult').textContent = `Last market: ${result.market_id} (${result.status})`;
  byId('actionMarketId').value = result.market_id;
  writeOutput(result);
  setStatus(`Market created (${result.status})`);
}

async function publishLastDraft() {
  if (!state.lastMarketId) {
    throw new Error('No draft market to publish.');
  }
  const result = await api(`/api/admin/markets/${state.lastMarketId}`, {
    method: 'PUT',
    headers: authHeaders(true),
    body: JSON.stringify({
      status: 'open',
      reason: 'publish via admin surface'
    })
  });
  writeOutput(result);
  setStatus(`Market published: ${result.market_id}`);
}

async function refreshCandidates() {
  const result = await api('/api/admin/candidates?limit=20', {
    headers: authHeaders(false)
  });
  const list = byId('candidateList');
  list.innerHTML = '';
  if (result.items.length === 0) {
    list.innerHTML = '<li>No candidates</li>';
  } else {
    for (const item of result.items) {
      const li = document.createElement('li');
      li.textContent = `${item.id} [${item.status}] ${item.title}`;
      li.addEventListener('click', () => {
        byId('candidateIdInput').value = item.id;
      });
      list.append(li);
    }
  }
  writeOutput(result);
  setStatus('Candidate queue refreshed');
}

async function candidateAction(action) {
  const candidateId = byId('candidateIdInput').value.trim();
  if (!candidateId) {
    throw new Error('Candidate ID is required.');
  }
  const payload = action === 'reject'
    ? { reason: byId('candidateReasonInput').value.trim() || 'rejected' }
    : action === 'convert'
      ? { status: 'draft' }
      : {};
  const result = await api(`/api/admin/candidates/${candidateId}/${action}`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify(payload)
  });
  writeOutput(result);
  setStatus(`Candidate action: ${action}`);
}

async function resolveMarket() {
  const marketId = byId('actionMarketId').value.trim();
  const winningOptionId = byId('actionWinningOptionId').value.trim();
  const reason = byId('actionReason').value.trim();
  const evidence = [
    {
      source_url: byId('actionEvidenceUrl').value.trim(),
      extracted_fact: byId('actionEvidenceFact').value.trim()
    }
  ];
  const result = await api(`/api/admin/markets/${marketId}/resolve`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({
      winning_option_id: winningOptionId,
      resolution_note: reason,
      reason,
      evidence
    })
  });
  writeOutput(result);
  setStatus(`Market resolved: ${marketId}`);
}

async function voidMarket() {
  const marketId = byId('actionMarketId').value.trim();
  const reason = byId('actionReason').value.trim();
  const result = await api(`/api/admin/markets/${marketId}/void`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ reason })
  });
  writeOutput(result);
  setStatus(`Market voided: ${marketId}`);
}

async function correctMarket() {
  const marketId = byId('actionMarketId').value.trim();
  const winningOptionId = byId('actionWinningOptionId').value.trim();
  const reason = byId('actionReason').value.trim();
  const evidence = [
    {
      source_url: byId('actionEvidenceUrl').value.trim(),
      extracted_fact: byId('actionEvidenceFact').value.trim()
    }
  ];
  const result = await api(`/api/admin/markets/${marketId}/correct`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({
      winning_option_id: winningOptionId,
      reason,
      evidence
    })
  });
  writeOutput(result);
  setStatus(`Market corrected: ${marketId}`);
}

async function lookupUsers() {
  const query = byId('userQueryInput').value.trim();
  const result = await api(`/api/admin/users${query ? `?q=${encodeURIComponent(query)}` : ''}`, {
    headers: authHeaders(false)
  });
  const list = byId('userList');
  list.innerHTML = '';
  for (const user of result.items) {
    const li = document.createElement('li');
    li.textContent = `${user.id} / ${user.displayName}`;
    li.addEventListener('click', () => {
      byId('targetUserIdInput').value = user.id;
    });
    list.append(li);
  }
  writeOutput(result);
  setStatus('User lookup completed');
}

async function adjustBalance() {
  const userId = byId('targetUserIdInput').value.trim();
  const amount = Number(byId('adjustAmountInput').value);
  const reason = byId('actionReason').value.trim();
  const incident = byId('incidentRefInput').value.trim();
  const result = await api(`/api/admin/users/${userId}/adjust-balance`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({
      amount_points: amount,
      reason,
      incident_reference_id: incident
    })
  });
  writeOutput(result);
  setStatus(`Adjusted balance: ${userId}`);
}

function bind() {
  byId('adminLoginButton').addEventListener('click', () => login().catch(onError));
  byId('createMarketButton').addEventListener('click', () => createMarket('draft').catch(onError));
  byId('publishMarketButton').addEventListener('click', () => publishLastDraft().catch(onError));
  byId('refreshCandidatesButton').addEventListener('click', () => refreshCandidates().catch(onError));
  byId('candidateStartButton').addEventListener('click', () => candidateAction('start-review').catch(onError));
  byId('candidateApproveButton').addEventListener('click', () => candidateAction('approve').catch(onError));
  byId('candidateRejectButton').addEventListener('click', () => candidateAction('reject').catch(onError));
  byId('candidateConvertButton').addEventListener('click', () => candidateAction('convert').catch(onError));
  byId('resolveButton').addEventListener('click', () => resolveMarket().catch(onError));
  byId('voidButton').addEventListener('click', () => voidMarket().catch(onError));
  byId('correctButton').addEventListener('click', () => correctMarket().catch(onError));
  byId('lookupUsersButton').addEventListener('click', () => lookupUsers().catch(onError));
  byId('adjustBalanceButton').addEventListener('click', () => adjustBalance().catch(onError));
}

function onError(error) {
  setStatus(error.message ?? 'Request failed', true);
}

defaultSchedule();
bind();
