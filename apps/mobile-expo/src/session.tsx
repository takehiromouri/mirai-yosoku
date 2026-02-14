import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { MOBILE_API_BASE_URL } from './config';
import { MobileApiClient } from './api';
import { createId } from './ids';
import { deviceStorage, sessionStorage } from './storage';
import type { MeResponse, OnboardingResponse, Provider, UserSession } from './types';

const api = new MobileApiClient(MOBILE_API_BASE_URL);

type SessionContextValue = {
  api: MobileApiClient;
  loading: boolean;
  sessionId: string;
  deviceId: string;
  session: UserSession | null;
  me: MeResponse | null;
  signIn: (provider: Provider, providerUserId: string, inviteCode?: string) => Promise<UserSession>;
  completeOnboarding: (input: {
    displayName: string;
    gender: 'male' | 'female' | 'no_answer';
    birthDate: string;
    deviceId: string;
  }) => Promise<OnboardingResponse>;
  refreshMe: () => Promise<MeResponse | null>;
  markPhoneVerified: () => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function toStoredSession(raw: {
  access_token: string;
  refresh_token: string;
  user: { id: string; onboarding_completed: boolean; phone_verified: boolean };
}): UserSession {
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    userId: raw.user.id,
    onboardingCompleted: raw.user.onboarding_completed,
    phoneVerified: raw.user.phone_verified
  };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [sessionId] = useState(() => createId());
  const [session, setSession] = useState<UserSession | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [deviceId, setDeviceId] = useState('');

  useEffect(() => {
    let active = true;

    async function restore() {
      const existingDeviceId = (await deviceStorage.load()) ?? createId();
      await deviceStorage.save(existingDeviceId);
      if (active) {
        setDeviceId(existingDeviceId);
      }

      const raw = await sessionStorage.load();
      if (!raw) {
        if (active) {
          setLoading(false);
        }
        return;
      }

      try {
        const parsed = JSON.parse(raw) as UserSession;
        if (!active) {
          return;
        }
        setSession(parsed);
        const latest = await api.me(parsed.accessToken);
        if (!active) {
          return;
        }
        setMe(latest);
      } catch {
        await sessionStorage.clear();
        if (active) {
          setSession(null);
          setMe(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    restore();

    return () => {
      active = false;
    };
  }, []);

  async function persist(next: UserSession | null) {
    if (!next) {
      await sessionStorage.clear();
      return;
    }
    await sessionStorage.save(JSON.stringify(next));
  }

  async function signIn(provider: Provider, providerUserId: string, inviteCode?: string) {
    const response = await api.authSocial(provider, providerUserId, inviteCode);
    const next = toStoredSession(response);
    setSession(next);
    await persist(next);
    const latest = await api.me(next.accessToken);
    setMe(latest);
    return next;
  }

  async function completeOnboarding(input: {
    displayName: string;
    gender: 'male' | 'female' | 'no_answer';
    birthDate: string;
    deviceId: string;
  }) {
    if (!session) {
      throw new Error('ログイン状態が必要です。');
    }

    const response = await api.onboardingComplete(session.accessToken, {
      display_name: input.displayName,
      gender: input.gender,
      birth_date: input.birthDate,
      device_id: input.deviceId
    });

    const next = {
      ...session,
      onboardingCompleted: response.onboarding_completed
    };

    setSession(next);
    await persist(next);
    const latest = await api.me(next.accessToken);
    setMe(latest);
    return response;
  }

  async function refreshMe() {
    if (!session) {
      return null;
    }

    try {
      const latest = await api.me(session.accessToken);
      setMe(latest);
      if (latest.phone_verified !== session.phoneVerified) {
        const next = {
          ...session,
          phoneVerified: latest.phone_verified
        };
        setSession(next);
        await persist(next);
      }
      return latest;
    } catch {
      return null;
    }
  }

  function markPhoneVerified() {
    if (!session) {
      return;
    }

    const next = {
      ...session,
      phoneVerified: true
    };
    setSession(next);
    persist(next).catch(() => undefined);
  }

  async function signOut() {
    setSession(null);
    setMe(null);
    await sessionStorage.clear();
  }

  const value = useMemo<SessionContextValue>(
    () => ({
      api,
      loading,
      sessionId,
      deviceId,
      session,
      me,
      signIn,
      completeOnboarding,
      refreshMe,
      markPhoneVerified,
      signOut
    }),
    [loading, sessionId, deviceId, session, me]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used inside SessionProvider.');
  }
  return context;
}
