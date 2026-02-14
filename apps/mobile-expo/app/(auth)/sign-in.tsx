import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { StatePanel } from '../../src/components/StatePanel';
import { mapErrorMessage } from '../../src/copy';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';
import type { Provider } from '../../src/types';
import { AnimatedPressable, FadeInView } from '../../src/animations';

export default function SignInScreen() {
  const router = useRouter();
  const { api, session, sessionId, signIn } = useSession();
  const [provider, setProvider] = useState<Provider>('google');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session) {
      if (session.onboardingCompleted) {
        router.replace('/(tabs)/home');
      } else {
        router.replace('/(auth)/onboarding');
      }
      return;
    }

    void trackEvent(
      api,
      {
        sessionId,
        authState: 'anonymous',
        userId: null
      },
      null,
      'screen_view_sign_in',
      'auth_sign_in'
    );
  }, [api, router, session, sessionId]);

  async function handleSignIn(selectedProvider: Provider) {
    setProvider(selectedProvider);
    setSubmitting(true);
    setError(null);

    try {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'anonymous',
          userId: null
        },
        null,
        'submit_auth_social',
        'auth_sign_in',
        { provider: selectedProvider }
      );

      const next = await signIn(selectedProvider, 'mobile-user-001');
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: next.userId
        },
        next.accessToken,
        'api_result_auth_social',
        'auth_sign_in',
        {
          status: 'success',
          provider: selectedProvider
        }
      );

      if (next.onboardingCompleted) {
        router.replace('/(tabs)/home');
      } else {
        router.replace('/(auth)/onboarding');
      }
    } catch (caught) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'anonymous',
          userId: null
        },
        null,
        'api_result_auth_social',
        'auth_sign_in',
        {
          status: 'error',
          error_code: caught instanceof ApiError ? caught.code : 'UNKNOWN',
          provider: selectedProvider
        }
      );

      if (caught instanceof ApiError) {
        setError(mapErrorMessage(caught.code, caught.message));
      } else {
        setError('ログインに失敗しました。');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppSurface scrollable={false}>
      <View style={styles.wrap}>
        <FadeInView delay={0} duration={600} translateY={20} style={styles.logoArea}>
          <LinearGradient
            colors={[theme.colors.blue, theme.colors.blueDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.logoMark}
          >
            <View style={styles.logoInner}>
              <View style={styles.logoBar} />
              <View style={styles.logoBarShort} />
              <View style={styles.logoDot} />
            </View>
          </LinearGradient>
          <Text style={styles.logoText}>ミライ予測</Text>
          <Text style={styles.logoSub}>未来を予想しよう</Text>
        </FadeInView>

        <FadeInView delay={300} duration={500} translateY={16} style={styles.buttonsArea}>
          <AnimatedPressable
            style={styles.btnGoogle}
            onPress={() => void handleSignIn('google')}
            disabled={submitting}
            testID="signIn-submit"
          >
            {submitting && provider === 'google' ? (
              <ActivityIndicator color="#333" />
            ) : (
              <>
                <Text style={styles.googleIcon}>G</Text>
                <Text style={styles.btnGoogleText}>Googleでログイン</Text>
              </>
            )}
          </AnimatedPressable>

          <AnimatedPressable
            style={styles.btnApple}
            onPress={() => void handleSignIn('apple')}
            disabled={submitting}
          >
            {submitting && provider === 'apple' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Text style={styles.appleIcon}></Text>
                <Text style={styles.btnAppleText}>Appleでログイン</Text>
              </>
            )}
          </AnimatedPressable>

          <AnimatedPressable style={styles.registerLink} onPress={() => void handleSignIn('google')}>
            <Text style={styles.registerLinkText}>新規登録はこちら</Text>
          </AnimatedPressable>

          <Text style={styles.terms}>
            ログインすることで、利用規約とプライバシーポリシーに{'\n'}同意したものとみなされます。
          </Text>

          <Text style={styles.company}>マセンティック</Text>

          {error ? (
            <StatePanel
              title="ログインエラー"
              body={error}
              actionLabel="再試行"
              onAction={() => void handleSignIn(provider)}
              tone="error"
            />
          ) : null}
        </FadeInView>
      </View>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 80,
    paddingBottom: 40
  },
  logoArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoMark: {
    width: 100,
    height: 100,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20
  },
  logoInner: {
    alignItems: 'center',
    gap: 5
  },
  logoBar: {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.9)'
  },
  logoBarShort: {
    width: 24,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.6)'
  },
  logoDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.9)'
  },
  logoText: {
    fontSize: 28,
    fontWeight: '800',
    color: theme.colors.ink,
    letterSpacing: 3
  },
  logoSub: {
    fontSize: 13,
    color: '#999',
    marginTop: 4
  },
  buttonsArea: {
    gap: 16,
    alignItems: 'center'
  },
  btnGoogle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    paddingVertical: 16,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    backgroundColor: '#fff'
  },
  googleIcon: {
    fontSize: 18,
    fontWeight: '700',
    color: '#4285F4'
  },
  btnGoogleText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333'
  },
  btnApple: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    width: '100%',
    paddingVertical: 16,
    borderRadius: 28,
    backgroundColor: '#111'
  },
  appleIcon: {
    fontSize: 18,
    color: '#fff'
  },
  btnAppleText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#fff'
  },
  registerLink: {
    marginTop: 4
  },
  registerLinkText: {
    color: theme.colors.blue,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline'
  },
  terms: {
    fontSize: 11,
    color: '#999',
    textAlign: 'center',
    lineHeight: 18
  },
  company: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 16,
    color: '#111'
  }
});
