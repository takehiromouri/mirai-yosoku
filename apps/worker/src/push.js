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
    throw new Error(`Expo push failed with HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  const parsed = await response.json().catch(() => ({}));
  const ticket = Array.isArray(parsed?.data) ? parsed.data[0] : parsed?.data;
  if (ticket?.status === 'error') {
    throw new Error(String(ticket?.message ?? 'Expo push ticket error'));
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
