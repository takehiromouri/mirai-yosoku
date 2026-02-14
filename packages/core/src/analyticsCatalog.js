export const analyticsEventCatalog = [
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

const analyticsEventSet = new Set(analyticsEventCatalog);

export function isRegisteredAnalyticsEvent(eventName) {
  if (typeof eventName !== 'string') {
    return false;
  }
  return analyticsEventSet.has(eventName);
}
