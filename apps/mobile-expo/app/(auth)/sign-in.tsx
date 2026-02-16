import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { theme, typography } from '../../src/theme';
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

      // TODO: replace stub ID with real OAuth provider user ID once social auth SDK is integrated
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
            colors={[theme.colors.brand, theme.colors.brandDark]}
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
            accessibilityLabel="Googleでログイン"
            accessibilityRole="button"
            testID="signIn-submit"
          >
            {submitting && provider === 'google' ? (
              <ActivityIndicator color={theme.colors.ink} />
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
            accessibilityLabel="Appleでログイン"
            accessibilityRole="button"
          >
            {submitting && provider === 'apple' ? (
              <ActivityIndicator color={theme.colors.onBrand} />
            ) : (
              <>
                <Text style={styles.appleIcon}></Text>
                <Text style={styles.btnAppleText}>Appleでログイン</Text>
              </>
            )}
          </AnimatedPressable>

          <AnimatedPressable
            style={styles.registerLink}
            onPress={() => void handleSignIn('google')}
            accessibilityLabel="新規登録"
            accessibilityRole="button"
          >
            <Text style={styles.registerLinkText}>新規登録はこちら</Text>
          </AnimatedPressable>

          {error ? (
            <StatePanel
              title="ログインエラー"
              body={error}
              actionLabel="再試行"
              onAction={() => void handleSignIn(provider)}
              tone="error"
            />
          ) : null}

          <Text style={styles.terms}>
            ログインすることで、利用規約とプライバシーポリシーに{'\n'}同意したものとみなされます。
          </Text>
        </FadeInView>
      </View>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    paddingTop: 80,
    paddingBottom: 48
  },
  logoArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  logoMark: {
    width: 88,
    height: 88,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20
  },
  logoInner: {
    alignItems: 'center',
    gap: 5
  },
  logoBar: {
    width: 32,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.9)'
  },
  logoBarShort: {
    width: 22,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.6)'
  },
  logoDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.9)'
  },
  logoText: {
    ...typography.displayMd,
    color: theme.colors.ink,
    letterSpacing: 3
  },
  logoSub: {
    ...typography.labelSm,
    color: theme.colors.muted,
    fontWeight: '400',
    marginTop: 6
  },
  buttonsArea: {
    gap: 12,
    alignItems: 'stretch'
  },
  btnGoogle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
    height: 52,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.bgElevated
  },
  googleIcon: {
    ...typography.headingMd,
    color: '#4285F4'
  },
  btnGoogleText: {
    ...typography.labelLg,
    color: theme.colors.ink
  },
  btnApple: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
    height: 52,
    borderRadius: theme.radius.pill,
    backgroundColor: '#111'
  },
  appleIcon: {
    fontSize: 18,
    color: theme.colors.onBrand
  },
  btnAppleText: {
    ...typography.labelLg,
    color: theme.colors.onBrand
  },
  registerLink: {
    marginTop: 4,
    paddingVertical: 8,
    alignSelf: 'center'
  },
  registerLinkText: {
    ...typography.labelMd,
    color: theme.colors.brand
  },
  terms: {
    ...typography.captionMd,
    color: theme.colors.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 8
  }
});
