import { FORBIDDEN_ANALYTICS_FIELDS, REQUIRED_ANALYTICS_FIELDS } from '../../../packages/core/src/constants.js';
import { createId } from '../../../packages/core/src/utils.js';
export function createEvent(event) {
    return {
        ...event,
        event_id: createId(),
        timestamp_utc: new Date().toISOString()
    };
}
export function validateAnalyticsEvent(event) {
    const missing = [];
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
export const mobileEventCatalog = [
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