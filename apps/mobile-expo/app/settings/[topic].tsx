import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { StatePanel } from '../../src/components/StatePanel';
import { WalletHeader } from '../../src/components/WalletHeader';
import { mapErrorMessage } from '../../src/copy';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';
import { AnimatedPressable, FadeInView } from '../../src/animations';

type SettingTopic =
  | 'profile'
  | 'notification'
  | 'referral'
  | 'coupon'
  | 'invite-code'
  | 'privacy'
  | 'terms'
  | 'account-delete'
  | 'about'
  | 'how-to-play'
  | 'help'
  | 'safety';

type TopicConfig = {
  title: string;
  body: string;
  mode: 'profile' | 'invite-code' | 'referral' | 'info';
  ctaLabel?: string;
  ctaUrl?: string;
  ctaRoute?: string;
};

const topicConfig: Record<SettingTopic, TopicConfig> = {
  profile: {
    title: 'プロフィール編集',
    body: '表示名と性別を更新できます。生年月日はフェーズ1では変更できません。',
    mode: 'profile'
  },
  notification: {
    title: '通知設定',
    body: '通知受信設定は端末側の通知設定から変更できます。',
    mode: 'info',
    ctaLabel: '端末設定を開く',
    ctaUrl: 'app-settings:'
  },
  referral: {
    title: '友達招待',
    body: '紹介コードを共有して友達招待を行えます。',
    mode: 'referral'
  },
  coupon: {
    title: 'クーポンコード入力',
    body: 'クーポン適用は運営配布コード対象時のみ有効です。サポートへお問い合わせください。',
    mode: 'info',
    ctaLabel: 'お問い合わせ',
    ctaUrl: 'mailto:support@example.com?subject=%E3%82%AF%E3%83%BC%E3%83%9D%E3%83%B3%E3%82%B3%E3%83%BC%E3%83%89'
  },
  'invite-code': {
    title: '招待コード入力',
    body: '友達から受け取った招待コードを適用します。',
    mode: 'invite-code'
  },
  privacy: {
    title: 'プライバシーポリシー',
    body: '最新のプライバシーポリシーを確認してください。',
    mode: 'info',
    ctaLabel: 'ポリシーを開く',
    ctaUrl: 'https://example.com/mirai-yosoku/privacy'
  },
  terms: {
    title: '利用規約',
    body: '最新の利用規約を確認してください。',
    mode: 'info',
    ctaLabel: '規約を開く',
    ctaUrl: 'https://example.com/mirai-yosoku/terms'
  },
  'account-delete': {
    title: 'アカウント削除',
    body: 'アカウント削除は本人確認のためサポート窓口で受け付けています。',
    mode: 'info',
    ctaLabel: '削除申請を送る',
    ctaUrl: 'mailto:support@example.com?subject=%E3%82%A2%E3%82%AB%E3%82%A6%E3%83%B3%E3%83%88%E5%89%8A%E9%99%A4%E7%94%B3%E8%AB%8B'
  },
  about: {
    title: 'ミライ予測について',
    body: 'ミライ予測は、未来の出来事を予測して楽しむソーシャル予測プラットフォームです。ニュースや社会のトレンドに対して自分の考えを投票し、結果を競い合うことができます。',
    mode: 'info',
    ctaLabel: '公式サイトを開く',
    ctaUrl: 'https://example.com/mirai-yosoku/about'
  },
  'how-to-play': {
    title: '遊び方',
    body: '1. ホーム画面からマーケットを選択します。\n2. 予測したい選択肢を選び、投票チケットを使って投票します。\n3. 結果が確定すると、正解者にポイントが分配されます。\n4. 獲得したポイントでランキング上位を目指しましょう！',
    mode: 'info',
    ctaLabel: 'ホームへ戻る',
    ctaRoute: '/(tabs)'
  },
  help: {
    title: 'ヘルプ',
    body: 'ご不明な点やお困りのことがありましたら、サポートチームまでお気軽にお問い合わせください。通常1〜2営業日以内にご返信いたします。',
    mode: 'info',
    ctaLabel: 'サポートに連絡する',
    ctaUrl: 'mailto:support@example.com?subject=%E3%83%9F%E3%83%A9%E3%82%A4%E4%BA%88%E6%B8%AC%20%E3%83%98%E3%83%AB%E3%83%97'
  },
  safety: {
    title: '安心安全の取り組みについて',
    body: 'MIRAIMAでは、ユーザーの皆さまに安心してご利用いただけるよう、以下の取り組みを行っています。\n\n・不正行為の監視と防止\n・個人情報の厳格な管理\n・健全なコミュニティガイドラインの運用\n・未成年者保護のための年齢確認',
    mode: 'info',
    ctaLabel: '詳しく見る',
    ctaUrl: 'https://example.com/mirai-yosoku/safety'
  }
};

function isTopic(value: string): value is SettingTopic {
  return value in topicConfig;
}

export default function SettingTopicScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ topic?: string }>();
  const { api, me, refreshMe, session, sessionId } = useSession();

  const topicValue = typeof params.topic === 'string' ? params.topic : '';
  const topic = isTopic(topicValue) ? topicValue : null;
  const config = topic ? topicConfig[topic] : null;

  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'no_answer'>('no_answer');
  const [inviteCode, setInviteCode] = useState('');
  const [referralCode, setReferralCode] = useState('');

  useEffect(() => {
    if (!me) {
      return;
    }
    setDisplayName(me.display_name);
    setGender(me.gender);
  }, [me]);

  useEffect(() => {
    if (!session || topic !== 'referral') {
      return;
    }

    const currentSession = session;
    let active = true;

    async function loadReferral() {
      try {
        const response = await api.referralCode(currentSession.accessToken);
        if (active) {
          setReferralCode(response.code);
        }
      } catch {
        if (active) {
          setReferralCode('');
        }
      }
    }

    void loadReferral();

    return () => {
      active = false;
    };
  }, [api, session, topic]);

  useFocusEffect(
    useCallback(() => {
      if (!session || !topic) {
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
        'screen_view_setting_topic',
        'my_page_setting',
        { topic }
      );
    }, [api, session, sessionId, topic])
  );

  const canSubmitProfile = useMemo(() => {
    return displayName.trim().length > 0 && displayName.trim().length <= 20;
  }, [displayName]);

  async function handleProfileSave() {
    if (!session) {
      return;
    }
    if (!canSubmitProfile) {
      setError('表示名は1〜20文字で入力してください。');
      return;
    }

    setSubmitting(true);
    setError(null);
    setStatus(null);

    try {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'submit_setting_profile',
        'my_page_setting',
        { topic: 'profile' }
      );

      await api.updateProfile(session.accessToken, {
        displayName: displayName.trim(),
        gender
      });
      await refreshMe();
      setStatus('プロフィールを更新しました。');

      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_setting_profile',
        'my_page_setting',
        { status: 'success' }
      );
    } catch (caught) {
      const message =
        caught instanceof ApiError ? mapErrorMessage(caught.code, caught.message) : 'プロフィール更新に失敗しました。';
      setError(message);
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_setting_profile',
        'my_page_setting',
        {
          status: 'error',
          error_code: caught instanceof ApiError ? caught.code : 'UNKNOWN'
        }
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInviteCodeApply() {
    if (!session) {
      return;
    }

    const normalizedCode = inviteCode.trim().toUpperCase();
    if (!normalizedCode) {
      setError('招待コードを入力してください。');
      return;
    }

    setSubmitting(true);
    setError(null);
    setStatus(null);

    try {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'submit_setting_invite_code',
        'my_page_setting',
        { topic: 'invite-code' }
      );

      const response = await api.applyReferralCode(session.accessToken, normalizedCode);
      setStatus(response.applied ? '招待コードを適用しました。' : '招待コードは適用済み、または無効です。');
      setInviteCode('');

      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_setting_invite_code',
        'my_page_setting',
        { status: 'success', applied: response.applied }
      );
    } catch (caught) {
      const message =
        caught instanceof ApiError ? mapErrorMessage(caught.code, caught.message) : '招待コード適用に失敗しました。';
      setError(message);
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_setting_invite_code',
        'my_page_setting',
        {
          status: 'error',
          error_code: caught instanceof ApiError ? caught.code : 'UNKNOWN'
        }
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInfoAction() {
    if (!session || !topic || !config) {
      return;
    }

    if (config.ctaRoute) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'tap_setting_navigate',
        'my_page_setting',
        { topic, route: config.ctaRoute }
      );
      router.replace(config.ctaRoute as `/${string}`);
      return;
    }

    if (!config.ctaUrl) {
      return;
    }

    await trackEvent(
      api,
      {
        sessionId,
        authState: 'authenticated',
        userId: session.userId
      },
      session.accessToken,
      'tap_setting_external',
      'my_page_setting',
      { topic, url: config.ctaUrl }
    );

    await Linking.openURL(config.ctaUrl);
  }

  if (!session) {
    return null;
  }

  if (!config || !topic) {
    return (
      <AppSurface>
        <WalletHeader points={me?.balances.points ?? null} />
        <StatePanel
          title="設定ページが見つかりません"
          body="設定一覧に戻って選択し直してください。"
          actionLabel="マイページへ"
          onAction={() => router.replace('/(tabs)/my-page')}
          tone="error"
        />
      </AppSurface>
    );
  }

  return (
    <AppSurface>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <WalletHeader points={me?.balances.points ?? null} />

      <AnimatedPressable style={styles.back} onPress={() => router.back()}>
        <Text style={styles.backLabel}>← マイページ</Text>
      </AnimatedPressable>

      <View style={styles.card}>
        <Text style={styles.title}>{config.title}</Text>
        <Text style={styles.body}>{config.body}</Text>

        {topic === 'profile' ? (
          <View style={styles.form}>
            <Text style={styles.label}>表示名</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              style={styles.input}
              maxLength={20}
              placeholderTextColor={theme.colors.muted}
              testID="settings-profile-display-name"
            />

            <Text style={styles.label}>性別</Text>
            <View style={styles.genderRow}>
              {[
                { value: 'male' as const, label: '男性' },
                { value: 'female' as const, label: '女性' },
                { value: 'no_answer' as const, label: '回答しない' }
              ].map((choice) => (
                <AnimatedPressable
                  key={choice.value}
                  style={[styles.genderButton, gender === choice.value ? styles.genderButtonActive : null]}
                  onPress={() => setGender(choice.value)}
                >
                  <Text style={[styles.genderLabel, gender === choice.value ? styles.genderLabelActive : null]}>
                    {choice.label}
                  </Text>
                </AnimatedPressable>
              ))}
            </View>

            <AnimatedPressable
              style={[styles.primaryAction, (!canSubmitProfile || submitting) ? styles.primaryDisabled : null]}
              onPress={() => void handleProfileSave()}
              disabled={!canSubmitProfile || submitting}
              testID="settings-profile-submit"
            >
              {submitting ? <ActivityIndicator color={theme.colors.onBrand} /> : <Text style={styles.primaryLabel}>保存する</Text>}
            </AnimatedPressable>
          </View>
        ) : null}

        {topic === 'invite-code' ? (
          <View style={styles.form}>
            <Text style={styles.label}>招待コード</Text>
            <TextInput
              value={inviteCode}
              onChangeText={setInviteCode}
              autoCapitalize="characters"
              style={styles.input}
              placeholderTextColor={theme.colors.muted}
              testID="settings-invite-code-input"
            />
            <AnimatedPressable
              style={[styles.primaryAction, submitting ? styles.primaryDisabled : null]}
              onPress={() => void handleInviteCodeApply()}
              disabled={submitting}
              testID="settings-invite-code-submit"
            >
              {submitting ? <ActivityIndicator color={theme.colors.onBrand} /> : <Text style={styles.primaryLabel}>適用する</Text>}
            </AnimatedPressable>
          </View>
        ) : null}

        {topic === 'referral' ? (
          <View style={styles.form}>
            <Text style={styles.label}>あなたの紹介コード</Text>
            <Text style={styles.referralCode}>{referralCode || '生成中...'}</Text>
          </View>
        ) : null}

        {config.mode === 'info' && config.ctaLabel && (config.ctaUrl || config.ctaRoute) ? (
          <AnimatedPressable style={styles.primaryAction} onPress={() => void handleInfoAction()} testID="settings-info-action">
            <Text style={styles.primaryLabel}>{config.ctaLabel}</Text>
          </AnimatedPressable>
        ) : null}
      </View>

      {status ? <StatePanel title="完了" body={status} /> : null}
      {error ? <StatePanel title="エラー" body={error} tone="error" /> : null}
      </KeyboardAvoidingView>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  back: {
    marginBottom: theme.spacing.md
  },
  backLabel: {
    color: theme.colors.brand,
    fontWeight: '500',
    fontSize: 13
  },
  card: {
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.line,
    backgroundColor: theme.colors.bgElevated,
    padding: theme.spacing.lg,
    gap: theme.spacing.md
  },
  title: {
    color: theme.colors.ink,
    fontWeight: '700',
    fontSize: 16
  },
  body: {
    color: theme.colors.inkSecondary,
    lineHeight: 20,
    fontSize: 13
  },
  form: {
    gap: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineFaint,
    paddingTop: theme.spacing.md
  },
  label: {
    color: theme.colors.inkSecondary,
    fontSize: 12,
    fontWeight: '500'
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.colors.ink,
    fontSize: 14,
    backgroundColor: theme.colors.bg
  },
  genderRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    flexWrap: 'wrap'
  },
  genderButton: {
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: theme.colors.bgElevated
  },
  genderButtonActive: {
    borderColor: theme.colors.ink,
    backgroundColor: theme.colors.ink
  },
  genderLabel: {
    color: theme.colors.muted,
    fontWeight: '500',
    fontSize: 12
  },
  genderLabelActive: {
    color: theme.colors.onBrand,
    fontWeight: '600'
  },
  primaryAction: {
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.ink,
    paddingVertical: 11,
    alignItems: 'center'
  },
  primaryDisabled: {
    opacity: 0.5
  },
  primaryLabel: {
    color: theme.colors.onBrand,
    fontWeight: '600',
    fontSize: 13
  },
  referralCode: {
    color: theme.colors.brand,
    fontWeight: '700',
    fontSize: 20,
    fontFamily: theme.fonts.mono,
    letterSpacing: 1
  }
});
