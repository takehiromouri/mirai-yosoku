import { describe, expect, test } from 'vitest';
import { mobileEventCatalog, validateAnalyticsEvent } from '../../apps/mobile/src/analytics.js';
import { canonicalTabs, mobileScreenContracts } from '../../apps/mobile/src/screenContracts.js';
import { ExpoSecureStoreAdapter } from '../../apps/mobile/src/sessionStorage.js';

describe('Phase 1 mobile contracts', () => {
  test('canonical tabs are Home / History / My Page', () => {
    expect(canonicalTabs).toEqual(['Home', 'History', 'My Page']);
  });

  test('all screen contracts use polling and secure storage adapter', () => {
    for (const screen of mobileScreenContracts) {
      expect(screen.pollingEnabled).toBe(true);
      expect(screen.secureTokenStorage).toBe('expo_secure_store');
    }
  });

  test('analytics events contain required context fields', () => {
    const screen = mobileScreenContracts[0];
    const event = screen.trackScreenView('session-1', 'user-1');
    const validation = validateAnalyticsEvent(event as unknown as Record<string, unknown>);

    expect(validation.missing).toEqual([]);
    expect(validation.forbidden).toEqual([]);
  });

  test('event catalog includes required minimum event families', () => {
    expect(mobileEventCatalog).toContain('screen_view_home');
    expect(mobileEventCatalog).toContain('submit_trade');
    expect(mobileEventCatalog).toContain('navigation_tab_change');
    expect(mobileEventCatalog).toContain('push_open_notification');
  });

  test('secure store adapter persists refresh token lifecycle', async () => {
    const storage = new ExpoSecureStoreAdapter();
    await storage.setRefreshToken('token-1');
    expect(await storage.getRefreshToken()).toBe('token-1');
    await storage.clearRefreshToken();
    expect(await storage.getRefreshToken()).toBeNull();
  });
});
