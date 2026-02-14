import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { StatePanel } from '../../src/components/StatePanel';
import { grantCopyByCode, mapErrorMessage } from '../../src/copy';
import { ageFromBirthDate } from '../../src/format';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';
import { AnimatedPressable, animateLayout } from '../../src/animations';

const TOTAL_STEPS = 4;

export default function OnboardingScreen() {
  const router = useRouter();
  const { api, completeOnboarding, deviceId, session, sessionId } = useSession();

  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'no_answer'>('no_answer');
  const [birthDate, setBirthDate] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grantMessage, setGrantMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [suppressAutoRedirect, setSuppressAutoRedirect] = useState(false);
  const [ageGateBlocked, setAgeGateBlocked] = useState(false);
  const [retryableError, setRetryableError] = useState(false);

  const localAge = useMemo(() => ageFromBirthDate(birthDate), [birthDate]);

  function handleBirthDateChange(text: string) {
    const digits = text.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = digits.slice(0, 4) + '/' + digits.slice(4);
    }
    if (digits.length > 6) {
      formatted = digits.slice(0, 4) + '/' + digits.slice(4, 6) + '/' + digits.slice(6);
    }
    setBirthDate(formatted);
  }

  useEffect(() => {
    if (!session) {
      router.replace('/(auth)/sign-in');
      return;
    }

    if (session.onboardingCompleted && !suppressAutoRedirect && !completed) {
      router.replace('/(tabs)/home');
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
      'screen_view_onboarding',
      'onboarding_profile'
    );
  }, [api, completed, router, session, sessionId, suppressAutoRedirect]);

  async function handleSubmit() {
    if (!session) {
      return;
    }

    if (!displayName.trim()) {
      setError('ニックネームを入力してください。');
      setRetryableError(false);
      return;
    }

    if (displayName.trim().length > 20) {
      setError('ニックネームは20文字以内で入力してください。');
      setRetryableError(false);
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) && !/^\d{4}\/\d{2}\/\d{2}$/.test(birthDate)) {
      setError('生年月日はYYYY-MM-DDまたはYYYY/MM/DD形式で入力してください。');
      setRetryableError(false);
      return;
    }

    const normalizedDate = birthDate.replace(/\//g, '-');

    if (localAge !== null && localAge < 18) {
      setAgeGateBlocked(true);
      setRetryableError(false);
      return;
    }

    setSubmitting(true);
    setError(null);
    setRetryableError(false);
    setSuppressAutoRedirect(true);

    try {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'submit_onboarding_complete',
        'onboarding_profile'
      );

      const response = await completeOnboarding({
        displayName: displayName.trim(),
        gender,
        birthDate: normalizedDate,
        deviceId
      });

      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_onboarding_complete',
        'onboarding_profile',
        {
          status: 'success',
          initial_grant_reason_code: response.initial_grant.reason_code
        }
      );

      setCompleted(true);
      setGrantMessage(
        grantCopyByCode[response.initial_grant.reason_code] ??
          `初回付与結果: ${response.initial_grant.reason_code}`
      );
    } catch (caught) {
      if (caught instanceof ApiError) {
        await trackEvent(
          api,
          {
            sessionId,
            authState: 'authenticated',
            userId: session.userId
          },
          session.accessToken,
          'api_result_onboarding_complete',
          'onboarding_profile',
          {
            status: 'error',
            error_code: caught.code
          }
        );

        if (caught.code === 'AGE_GATE_FAILED') {
          setAgeGateBlocked(true);
          setError(null);
          return;
        }

        setError(mapErrorMessage(caught.code, caught.message));
        setRetryableError(true);
      } else {
        setError('オンボーディング完了に失敗しました。');
        setRetryableError(true);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleNext() {
    if (step === 1 && !displayName.trim()) {
      setError('ニックネームを入力してください。');
      return;
    }
    setError(null);
    if (step < TOTAL_STEPS) {
      animateLayout();
      setStep(step + 1);
    } else {
      void handleSubmit();
    }
  }

  function handleBack() {
    setError(null);
    if (step > 1) {
      animateLayout();
      setStep(step - 1);
    }
  }

  if (!session) {
    return null;
  }

  function renderStepDots() {
    return (
      <View style={styles.stepDots}>
        {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
          <View
            key={`dot-${i}`}
            style={[
              styles.dot,
              i + 1 < step ? styles.dotDone : null,
              i + 1 === step ? styles.dotCurrent : null
            ]}
          />
        ))}
      </View>
    );
  }

  if (completed) {
    return (
      <AppSurface scrollable={false}>
        <View style={styles.bonusScreen}>
          <View style={styles.completionIcon}>
            <LinearGradient
              colors={[theme.colors.green, '#2E7D32']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.completionIconGradient}
            >
              <View style={styles.checkmark}>
                <View style={styles.checkmarkShort} />
                <View style={styles.checkmarkLong} />
              </View>
            </LinearGradient>
          </View>
          <Text style={styles.bonusTitle}>登録完了おめでとう！</Text>
          <Text style={styles.bonusSub}>{grantMessage ?? '登録ボーナスをプレゼント！'}</Text>

          <View style={styles.bonusPointDisplay}>
            <LinearGradient
              colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.bonusPointIcon}
            >
              <Text style={styles.bonusPointIconText}>P</Text>
            </LinearGradient>
            <Text style={styles.bonusPointAmount}>500</Text>
          </View>

          <View style={styles.bonusActions}>
            <AnimatedPressable
              onPress={() => {
                void trackEvent(
                  api,
                  {
                    sessionId,
                    authState: 'authenticated',
                    userId: session.userId
                  },
                  session.accessToken,
                  'navigation_onboarding_skip_phone',
                  'onboarding_profile'
                );
                router.replace('/(tabs)/home');
              }}
              testID="onboarding-skip-phone"
            >
              <LinearGradient
                colors={[theme.colors.orange, '#FF6D00']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.btnBonusClaim}
              >
                <Text style={styles.btnBonusClaimText}>受け取る</Text>
              </LinearGradient>
            </AnimatedPressable>
            <AnimatedPressable
              style={styles.doneButtonSecondary}
              onPress={() => {
                void trackEvent(
                  api,
                  {
                    sessionId,
                    authState: 'authenticated',
                    userId: session.userId
                  },
                  session.accessToken,
                  'navigation_onboarding_to_phone',
                  'onboarding_profile'
                );
                router.replace('/(auth)/phone');
              }}
              testID="onboarding-go-phone"
            >
              <Text style={styles.doneButtonSecondaryLabel}>電話認証へ</Text>
            </AnimatedPressable>
          </View>
        </View>
      </AppSurface>
    );
  }

  return (
    <AppSurface scrollable={false}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <View style={styles.wrap}>
        {step > 1 ? (
          <AnimatedPressable style={styles.backBtn} onPress={handleBack}>
            <Text style={styles.backBtnText}>‹</Text>
          </AnimatedPressable>
        ) : (
          <View style={styles.backBtnSpacer} />
        )}

        {renderStepDots()}

        <View style={styles.spacer} />

        {step === 1 ? (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>あなたのニックネームは？</Text>
            <TextInput
              style={styles.onboardInput}
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="ニックネーム"
              placeholderTextColor={theme.colors.muted}
              maxLength={20}
              testID="onboarding-displayName"
            />
            <View style={styles.avatarArea}>
              <View style={styles.avatarCircle}>
                <View style={styles.avatarHead} />
                <View style={styles.avatarBody} />
              </View>
              <AnimatedPressable style={styles.avatarChangeBtn}>
                <Text style={styles.avatarChangeBtnText}>写真を登録/変更</Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>あなたの性別は？</Text>
            <View style={styles.genderOptions}>
              {[
                { value: 'male' as const, label: '男性' },
                { value: 'female' as const, label: '女性' },
                { value: 'no_answer' as const, label: '無回答' }
              ].map((choice) => (
                <AnimatedPressable
                  key={choice.value}
                  scaleValue={0.94}
                  style={[styles.genderBtn, gender === choice.value ? styles.genderBtnSelected : null]}
                  onPress={() => setGender(choice.value)}
                >
                  <Text style={[styles.genderBtnText, gender === choice.value ? styles.genderBtnTextSelected : null]}>
                    {choice.label}
                  </Text>
                </AnimatedPressable>
              ))}
            </View>
            <Text style={styles.note}>性別は公開されることはありません</Text>
          </View>
        ) : null}

        {step === 3 ? (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>生年月日は？</Text>
            <Text style={styles.stepSubtitle}>
              あなたの興味に合わせたコンテンツを{'\n'}用意するために教えてください
            </Text>
            <TextInput
              style={styles.onboardInput}
              value={birthDate}
              onChangeText={handleBirthDateChange}
              placeholder="2001/02/12"
              placeholderTextColor={theme.colors.muted}
              keyboardType="number-pad"
              maxLength={10}
              testID="onboarding-birthDate"
            />
            <Text style={styles.note}>生年月日は公開されることはありません</Text>
          </View>
        ) : null}

        {step === 4 ? (
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>招待コードをお持ちですか？</Text>
            <Text style={styles.stepSubtitle}>招待コードを入力するとボーナスがもらえます</Text>
            <TextInput
              style={styles.onboardInput}
              value={inviteCode}
              onChangeText={setInviteCode}
              placeholder="招待コードを入力"
              placeholderTextColor={theme.colors.muted}
              autoCapitalize="characters"
            />
          </View>
        ) : null}

        {error ? (
          <StatePanel
            title="入力エラー"
            body={error}
            tone="error"
            actionLabel={retryableError ? '再試行' : undefined}
            onAction={retryableError ? () => void handleSubmit() : undefined}
          />
        ) : null}

        <View style={styles.spacer} />

        <AnimatedPressable
          onPress={handleNext}
          disabled={submitting}
          testID="onboarding-submit"
        >
          <LinearGradient
            colors={[theme.colors.blue, theme.colors.blueDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.btnNext, submitting ? styles.btnNextDisabled : null]}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnNextText}>
                {step === TOTAL_STEPS ? 'オンボーディングを完了' : '次へ'}
              </Text>
            )}
          </LinearGradient>
        </AnimatedPressable>

        {step > 1 && step < TOTAL_STEPS ? (
          <AnimatedPressable style={styles.btnSkip} onPress={handleNext}>
            <Text style={styles.btnSkipText}>スキップ</Text>
          </AnimatedPressable>
        ) : null}
      </View>

      </KeyboardAvoidingView>

      <Modal visible={ageGateBlocked} transparent animationType="fade" onRequestClose={() => setAgeGateBlocked(false)}>
        <View style={styles.blockOverlay}>
          <View style={styles.blockCard}>
            <Text style={styles.blockTitle}>年齢確認エラー</Text>
            <Text style={styles.blockBody}>18歳未満は利用できません。生年月日を確認してください。</Text>
            <AnimatedPressable style={styles.blockAction} onPress={() => setAgeGateBlocked(false)} testID="onboarding-age-block-close">
              <Text style={styles.blockActionLabel}>閉じる</Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    paddingHorizontal: 8,
    paddingTop: 4
  },
  backBtn: {
    alignSelf: 'flex-start',
    padding: 4
  },
  backBtnText: {
    fontSize: 28,
    color: '#333'
  },
  backBtnSpacer: {
    height: 36
  },
  stepDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    marginBottom: 32
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E0E0E0'
  },
  dotDone: {
    backgroundColor: theme.colors.blue,
    width: 8
  },
  dotCurrent: {
    backgroundColor: theme.colors.blue,
    width: 20
  },
  spacer: {
    flex: 1
  },
  stepContent: {
    alignItems: 'center'
  },
  stepTitle: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 16,
    color: theme.colors.ink
  },
  stepSubtitle: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 22
  },
  onboardInput: {
    width: '100%',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: theme.colors.gray100,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 16,
    color: theme.colors.ink
  },
  avatarArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 24
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E8EDF3',
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarHead: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#C5CDD8',
    marginBottom: 2
  },
  avatarBody: {
    width: 32,
    height: 14,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: '#C5CDD8'
  },
  avatarChangeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: theme.colors.blue
  },
  avatarChangeBtnText: {
    color: theme.colors.blue,
    fontSize: 13
  },
  genderOptions: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8
  },
  genderBtn: {
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#E0E0E0'
  },
  genderBtnSelected: {
    borderColor: theme.colors.blue,
    backgroundColor: theme.colors.blueLight
  },
  genderBtnText: {
    fontSize: 16,
    color: '#555'
  },
  genderBtnTextSelected: {
    color: theme.colors.blue
  },
  note: {
    fontSize: 12,
    color: '#bbb',
    textAlign: 'center',
    marginTop: 8
  },
  btnNext: {
    width: '100%',
    paddingVertical: 18,
    borderRadius: 30,
    alignItems: 'center',
    marginBottom: 8
  },
  btnNextDisabled: {
    opacity: 0.6
  },
  btnNextText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600'
  },
  btnSkip: {
    width: '100%',
    paddingVertical: 14,
    alignItems: 'center'
  },
  btnSkipText: {
    color: '#aaa',
    fontSize: 14
  },
  bonusScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40
  },
  completionIcon: {
    marginBottom: 24
  },
  completionIconGradient: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  checkmark: {
    width: 28,
    height: 22,
    position: 'relative'
  },
  checkmarkShort: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    width: 10,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#fff',
    transform: [{ rotate: '45deg' }]
  },
  checkmarkLong: {
    position: 'absolute',
    bottom: 4,
    left: 8,
    width: 18,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#fff',
    transform: [{ rotate: '-45deg' }]
  },
  bonusTitle: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
    color: theme.colors.ink
  },
  bonusSub: {
    fontSize: 14,
    color: '#999',
    marginBottom: 32
  },
  bonusPointDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 32
  },
  bonusPointIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bonusPointIconText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700'
  },
  bonusPointAmount: {
    fontSize: 48,
    fontWeight: '700',
    color: theme.colors.orange
  },
  bonusActions: {
    width: '100%',
    gap: 12
  },
  btnBonusClaim: {
    width: '100%',
    paddingVertical: 18,
    borderRadius: 30,
    alignItems: 'center'
  },
  btnBonusClaimText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600'
  },
  doneButtonSecondary: {
    borderRadius: 30,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: '#fff',
    paddingVertical: 14,
    alignItems: 'center'
  },
  doneButtonSecondaryLabel: {
    color: theme.colors.inkSecondary,
    fontWeight: '500',
    fontSize: 14
  },
  blockOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl
  },
  blockCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.bgElevated,
    width: '100%',
    padding: theme.spacing.xl,
    gap: theme.spacing.md
  },
  blockTitle: {
    color: theme.colors.red,
    fontWeight: '700',
    fontSize: 16
  },
  blockBody: {
    color: theme.colors.inkSecondary,
    lineHeight: 20,
    fontSize: 13
  },
  blockAction: {
    borderRadius: 12,
    backgroundColor: theme.colors.ink,
    alignItems: 'center',
    paddingVertical: 11
  },
  blockActionLabel: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 13
  }
});
