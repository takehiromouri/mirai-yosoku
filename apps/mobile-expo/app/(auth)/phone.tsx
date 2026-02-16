import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { StatePanel } from '../../src/components/StatePanel';
import { mapErrorMessage } from '../../src/copy';
import { useSession } from '../../src/session';
import { theme, typography } from '../../src/theme';
import { AnimatedPressable } from '../../src/animations';

function isJapaneseE164(value: string) {
  return /^\+81\d{9,10}$/.test(value.trim());
}

export default function PhoneScreen() {
  const router = useRouter();
  const { api, markPhoneVerified, refreshMe, session, sessionId } = useSession();

  const [phone, setPhone] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [otp, setOtp] = useState('');
  const [starting, setStarting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) {
      router.replace('/(auth)/sign-in');
      return;
    }

    void trackEvent(
      api,
      {
        sessionId,
        authState: 'authenticated',
        userId: session.userId
      },
      session.accessToken,
      'screen_view_phone',
      'phone_verify'
    );
  }, [api, router, session, sessionId]);

  async function handleStart() {
    if (!session) {
      return;
    }

    if (!isJapaneseE164(phone)) {
      setError('電話番号は+81から始まる10-11桁の形式で入力してください。');
      return;
    }

    setStarting(true);
    setError(null);
    setStatus(null);

    try {
      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'submit_phone_start',
        'phone_verify'
      );

      const response = await api.phoneStart(session.accessToken, phone.trim());
      setVerificationId(response.verification_id);
      setStatus('確認コードを送信しました。');

      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'api_result_phone_start',
        'phone_verify',
        {
          status: 'success'
        }
      );
    } catch (caught) {
      const message =
        caught instanceof ApiError ? mapErrorMessage(caught.code, caught.message) : '認証コード送信に失敗しました。';
      setError(message);

      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'api_result_phone_start',
        'phone_verify',
        {
          status: 'error',
          error_code: caught instanceof ApiError ? caught.code : 'UNKNOWN'
        }
      );
    } finally {
      setStarting(false);
    }
  }

  async function handleConfirm() {
    if (!session) {
      return;
    }

    if (!verificationId.trim()) {
      setError('認証IDを入力してください。');
      return;
    }

    if (!/^\d{6}$/.test(otp.trim())) {
      setError('認証コードは6桁で入力してください。');
      return;
    }

    setConfirming(true);
    setError(null);
    setStatus(null);

    try {
      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'submit_phone_confirm',
        'phone_verify'
      );

      await api.phoneConfirm(session.accessToken, verificationId.trim(), otp.trim());
      markPhoneVerified();
      await refreshMe();
      setStatus('電話番号を認証しました。');

      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'api_result_phone_confirm',
        'phone_verify',
        {
          status: 'success'
        }
      );
      router.replace('/(tabs)/home');
    } catch (caught) {
      const message =
        caught instanceof ApiError ? mapErrorMessage(caught.code, caught.message) : '電話認証に失敗しました。';
      setError(message);

      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'api_result_phone_confirm',
        'phone_verify',
        {
          status: 'error',
          error_code: caught instanceof ApiError ? caught.code : 'UNKNOWN'
        }
      );
    } finally {
      setConfirming(false);
    }
  }

  async function handleSkip() {
    if (session) {
      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'navigation_phone_skip',
        'phone_verify'
      );
    }
    router.replace('/(tabs)/home');
  }

  async function handleBack() {
    if (session) {
      await trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'navigation_phone_back',
        'phone_verify'
      );
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/home');
  }

  if (!session) {
    return null;
  }

  return (
    <AppSurface scrollable={false}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <View style={styles.wrap}>
        <View>
          <AnimatedPressable style={styles.back} onPress={() => void handleBack()} testID="phone-back">
            <Text style={styles.backLabel}>‹ 戻る</Text>
          </AnimatedPressable>
          <Text style={styles.heading}>電話番号認証</Text>
          <Text style={styles.subheading}>取引実行にはSMS認証が必要です（閲覧のみはスキップ可能）。</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>電話番号（+81形式）</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            autoCapitalize="none"
            testID="phone-number"
          />
          <AnimatedPressable
            style={[styles.action, starting ? styles.actionDisabled : null]}
            onPress={() => void handleStart()}
            disabled={starting}
            testID="phone-start"
          >
            {starting ? <ActivityIndicator color={theme.colors.onBrand} /> : <Text style={styles.actionLabel}>認証コードを送信</Text>}
          </AnimatedPressable>

          <Text style={styles.label}>認証ID</Text>
          <TextInput
            style={styles.input}
            value={verificationId}
            onChangeText={setVerificationId}
            autoCapitalize="none"
            testID="phone-verificationId"
          />

          <Text style={styles.label}>認証コード（6桁）</Text>
          <TextInput style={styles.input} value={otp} onChangeText={setOtp} keyboardType="number-pad" testID="phone-otp" />

          <AnimatedPressable
            style={[styles.actionSecondary, confirming ? styles.actionDisabled : null]}
            onPress={() => void handleConfirm()}
            disabled={confirming}
            testID="phone-confirm"
          >
            {confirming ? <ActivityIndicator color={theme.colors.onBrand} /> : <Text style={styles.actionLabel}>認証する</Text>}
          </AnimatedPressable>

          <AnimatedPressable style={styles.skip} onPress={() => void handleSkip()} testID="phone-skip">
            <Text style={styles.skipLabel}>あとで認証する</Text>
          </AnimatedPressable>
        </View>

        {status ? <StatePanel title="完了" body={status} /> : null}
        {error ? <StatePanel title="認証エラー" body={error} tone="error" /> : null}
      </View>
      </KeyboardAvoidingView>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'space-between',
    gap: theme.spacing.md
  },
  back: {
    marginBottom: theme.spacing.sm
  },
  backLabel: {
    color: theme.colors.brand,
    fontWeight: '700'
  },
  heading: {
    ...typography.displayMd,
    fontSize: 26,
    color: theme.colors.ink,
    marginTop: 8
  },
  subheading: {
    color: theme.colors.muted,
    marginTop: theme.spacing.xs,
    lineHeight: 20
  },
  card: {
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.bgElevated,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm
  },
  label: {
    color: theme.colors.muted,
    ...typography.captionLg,
    fontWeight: '700'
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.colors.ink
  },
  action: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brand,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: theme.spacing.sm
  },
  actionSecondary: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.brandDark,
    paddingVertical: 12,
    alignItems: 'center'
  },
  actionDisabled: {
    opacity: 0.7
  },
  actionLabel: {
    color: theme.colors.onBrand,
    fontWeight: '800'
  },
  skip: {
    marginTop: theme.spacing.sm,
    alignItems: 'center'
  },
  skipLabel: {
    color: theme.colors.muted,
    textDecorationLine: 'underline'
  }
});
