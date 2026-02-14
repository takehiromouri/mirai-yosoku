import { createEvent, type MobileAnalyticsEvent } from './analytics.js';

export type MobileRoute = '/home' | '/history' | '/my' | '/markets/[id]';

export interface MobileScreenContract {
  route: MobileRoute;
  tab: 'Home' | 'History' | 'My Page';
  requiresAuth: boolean;
  pollingEnabled: boolean;
  secureTokenStorage: 'expo_secure_store';
  trackScreenView(sessionId: string, userId: string | null): MobileAnalyticsEvent;
}

const baseEvent = {
  platform: 'ios' as const,
  app_version: '0.1.0',
  auth_state: 'authenticated' as const
};

export const mobileScreenContracts: MobileScreenContract[] = [
  {
    route: '/home',
    tab: 'Home',
    requiresAuth: true,
    pollingEnabled: true,
    secureTokenStorage: 'expo_secure_store',
    trackScreenView(sessionId, userId) {
      return createEvent({
        event_name: 'screen_view_home',
        session_id: sessionId,
        screen_id: 'home',
        user_id: userId,
        ...baseEvent
      });
    }
  },
  {
    route: '/history',
    tab: 'History',
    requiresAuth: true,
    pollingEnabled: true,
    secureTokenStorage: 'expo_secure_store',
    trackScreenView(sessionId, userId) {
      return createEvent({
        event_name: 'screen_view_history',
        session_id: sessionId,
        screen_id: 'history',
        user_id: userId,
        ...baseEvent
      });
    }
  },
  {
    route: '/my',
    tab: 'My Page',
    requiresAuth: true,
    pollingEnabled: true,
    secureTokenStorage: 'expo_secure_store',
    trackScreenView(sessionId, userId) {
      return createEvent({
        event_name: 'screen_view_my_page',
        session_id: sessionId,
        screen_id: 'my_page',
        user_id: userId,
        ...baseEvent
      });
    }
  },
  {
    route: '/markets/[id]',
    tab: 'Home',
    requiresAuth: true,
    pollingEnabled: true,
    secureTokenStorage: 'expo_secure_store',
    trackScreenView(sessionId, userId) {
      return createEvent({
        event_name: 'screen_view_market_detail',
        session_id: sessionId,
        screen_id: 'market_detail',
        user_id: userId,
        ...baseEvent
      });
    }
  }
];

export const canonicalTabs = ['Home', 'History', 'My Page'] as const;
