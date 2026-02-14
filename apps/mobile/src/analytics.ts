import { FORBIDDEN_ANALYTICS_FIELDS, REQUIRED_ANALYTICS_FIELDS } from '@core/constants';
import { createId } from '@core/utils';

export type MobileAnalyticsEventName =
  | 'screen_view_home'
  | 'screen_view_history'
  | 'screen_view_my_page'
  | 'screen_view_market_detail'
  | 'tap_predict_open'
  | 'submit_trade'
  | 'api_result_trade'
  | 'navigation_tab_change'
  | 'push_open_notification';

export interface MobileAnalyticsEvent {
  event_name: MobileAnalyticsEventName;
  event_id: string;
  session_id: string;
  screen_id: string;
  timestamp_utc: string;
  platform: 'ios' | 'android';
  app_version: string;
  auth_state: 'anonymous' | 'authenticated';
  user_id: string | null;
  payload?: Record<string, unknown>;
}

export function createEvent(
  event: Omit<MobileAnalyticsEvent, 'event_id' | 'timestamp_utc'>
): MobileAnalyticsEvent {
  return {
    ...event,
    event_id: createId(),
    timestamp_utc: new Date().toISOString()
  };
}

export function validateAnalyticsEvent(event: Record<string, unknown>): {
  missing: string[];
  forbidden: string[];
} {
  const missing: string[] = [];
  for (const field of REQUIRED_ANALYTICS_FIELDS) {
    if (!(field in event)) {
      missing.push(field);
    }
  }

  const forbidden = FORBIDDEN_ANALYTICS_FIELDS.filter((field) => field in event);

  return {
    missing,
    forbidden
  };
}

export const mobileEventCatalog: MobileAnalyticsEventName[] = [
  'screen_view_home',
  'screen_view_history',
  'screen_view_my_page',
  'screen_view_market_detail',
  'tap_predict_open',
  'submit_trade',
  'api_result_trade',
  'navigation_tab_change',
  'push_open_notification'
];
