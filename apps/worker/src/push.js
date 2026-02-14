const EXPO_PERMANENT_TOKEN_ERRORS = new Set(['DeviceNotRegistered', 'InvalidPushToken', 'MismatchSenderId']);

function isExpoPermanentTokenError(code) {
  return typeof code === 'string' && EXPO_PERMANENT_TOKEN_ERRORS.has(code);
}

export class PushDeliveryError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'PushDeliveryError';
    this.code = options.code ?? null;
    this.permanentTokenFailure = Boolean(options.permanentTokenFailure);
  }
}

async function sendExpoPush({ token, title, body, payload, expoAccessToken, fetchImpl = fetch }) {
  const response = await fetchImpl('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(expoAccessToken ? { Authorization: `Bearer ${expoAccessToken}` } : {})
    },
    body: JSON.stringify({
      to: token,
      title,
      body,
      data: payload
    })
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new PushDeliveryError(`Expo push failed with HTTP ${response.status}: ${text.slice(0, 300)}`, {
      code: `HTTP_${response.status}`
    });
  }
  const parsed = await response.json().catch(() => ({}));
  const ticket = Array.isArray(parsed?.data) ? parsed.data[0] : parsed?.data;
  if (ticket?.status === 'error') {
    const code = typeof ticket?.details?.error === 'string' ? ticket.details.error : null;
    throw new PushDeliveryError(String(ticket?.message ?? 'Expo push ticket error'), {
      code,
      permanentTokenFailure: isExpoPermanentTokenError(code)
    });
  }
}

export async function deliverPushNotification(input) {
  if (input.pushProvider === 'noop') {
    return { delivered: false, reason: 'provider_noop' };
  }
  if (input.pushProvider !== 'expo') {
    throw new Error(`Unsupported PUSH_PROVIDER: ${input.pushProvider}`);
  }
  await sendExpoPush({
    token: input.token,
    title: input.title,
    body: input.body,
    payload: input.payload,
    expoAccessToken: input.expoAccessToken,
    fetchImpl: input.fetchImpl
  });
  return { delivered: true };
}

export function isPermanentTokenError(error) {
  return error instanceof PushDeliveryError && error.permanentTokenFailure;
}
