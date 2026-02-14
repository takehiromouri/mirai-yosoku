import { Platform } from 'react-native';
import { MOBILE_APP_VERSION } from './config';
import { createId } from './ids';
import type { MobileApiClient } from './api';

function analyticsPlatform() {
  if (Platform.OS === 'android') {
    return 'android';
  }
  return 'ios';
}

export type AnalyticsContext = {
  sessionId: string;
  userId: string | null;
  authState: 'anonymous' | 'authenticated';
};

export function createAnalyticsEvent(
  context: AnalyticsContext,
  eventName: string,
  screenId: string,
  payload: Record<string, unknown> = {}
) {
  return {
    event_id: createId(),
    session_id: context.sessionId,
    screen_id: screenId,
    event_name: eventName,
    timestamp_utc: new Date().toISOString(),
    platform: analyticsPlatform(),
    app_version: MOBILE_APP_VERSION,
    auth_state: context.authState,
    user_id: context.userId,
    ...payload
  };
}

export async function trackEvent(
  api: MobileApiClient,
  context: AnalyticsContext,
  token: string | null,
  eventName: string,
  screenId: string,
  payload: Record<string, unknown> = {}
) {
  const event = createAnalyticsEvent(context, eventName, screenId, payload);
  try {
    await api.analyticsEvents(token, [event]);
  } catch {
    // Non-blocking analytics delivery.
  }
}
