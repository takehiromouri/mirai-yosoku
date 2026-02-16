import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { WalletHeader } from '../../src/components/WalletHeader';
import { mapErrorMessage } from '../../src/copy';
import { hapticSelection } from '../../src/haptics';
import { useSession } from '../../src/session';
import { theme, shadows, typography } from '../../src/theme';
import { AnimatedPressable, FadeInView } from '../../src/animations';

type SettingItem = {
  id: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  label: string;
  status?: string;
  statusRed?: boolean;
};

const settingsItems: SettingItem[] = [
  { id: 'profile', icon: 'person-outline', color: '#2196F3', label: 'プロフィール編集' },
  { id: 'phone', icon: 'call-outline', color: '#4CAF50', label: 'SMS認証', status: '未認証', statusRed: true },
  { id: 'notification', icon: 'notifications-outline', color: '#FF9800', label: 'プッシュ通知', status: '拒否', statusRed: true },
  { id: 'referral', icon: 'people-outline', color: '#9C27B0', label: '友達招待で400ポイントゲット' },
  { id: 'coupon', icon: 'ticket-outline', color: '#FF5722', label: 'クーポンコードの入力' },
  { id: 'invite-code', icon: 'code-slash-outline', color: '#00BCD4', label: '招待コードの入力' },
  { id: 'app-rating', icon: 'star-outline', color: '#FFC107', label: 'アプリを評価する' },
  { id: 'contact', icon: 'mail-outline', color: '#607D8B', label: 'お問い合わせ' },
  { id: 'privacy', icon: 'shield-checkmark-outline', color: '#795548', label: 'プライバシーポリシー' },
  { id: 'terms', icon: 'document-text-outline', color: '#455A64', label: '利用規約' },
  { id: 'account-delete', icon: 'person-remove-outline', color: '#E53935', label: '退会申請' }
];

export default function MyPageScreen() {
  const router = useRouter();
  const { api, me, refreshMe, session, sessionId, signOut } = useSession();

  const scrollRef = useRef<ScrollView>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string>('');

  const hasRankData = useMemo(() => {
    if (!me?.rank_summary) {
      return false;
    }
    return [me.rank_summary.daily, me.rank_summary.weekly, me.rank_summary.monthly].every((value) =>
      Number.isFinite(value)
    );
  }, [me?.rank_summary]);

  async function loadMyPage(showLoading = true) {
    if (!session) {
      return;
    }

    try {
      setError(null);
      if (showLoading) {
        setLoading(true);
      }
      const [latestMe, referral] = await Promise.all([refreshMe(), api.referralCode(session.accessToken)]);
      setReferralCode(referral.code);
      if (!latestMe) {
        setError('プロフィール更新に失敗しました。');
      }
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(mapErrorMessage(caught.code, caught.message));
      } else {
        setError('マイページ取得に失敗しました。');
      }
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }

  useFocusEffect(
    useCallback(() => {
      if (!session) {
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
        'screen_view_my_page',
        'my_page'
      );
    }, [api, session, sessionId])
  );

  useEffect(() => {
    if (!session) {
      return;
    }

    void loadMyPage(true);
  }, [session]);

  function fireEvent(eventName: string, extra?: Record<string, unknown>) {
    if (!session) {
      return;
    }
    void trackEvent(
      api,
      { sessionId, authState: 'authenticated', userId: session.userId },
      session.accessToken,
      eventName,
      'my_page',
      extra
    );
  }

  async function handleSettingPress(settingId: string) {
    if (!session) {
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
      'tap_setting_entry',
      'my_page',
      { setting_id: settingId }
    );

    if (settingId === 'phone') {
      router.push('/(auth)/phone');
      return;
    }

    if (settingId === 'contact') {
      await Linking.openURL('mailto:support@example.com?subject=%E3%83%9F%E3%83%A9%E3%82%A4%E4%BA%88%E6%B8%AC%20%E3%82%B5%E3%83%9D%E3%83%BC%E3%83%88');
      return;
    }

    if (settingId === 'app-rating') {
      fireEvent('tap_setting_app_rating');
      // Phase 1: open store URL directly. Native StoreReview dialog will be
      // enabled once the app is published (via expo-store-review).
      const storeUrl = Platform.select({
        ios: 'https://apps.apple.com/app/id0000000000',
        android: 'https://play.google.com/store/apps/details?id=com.miraima.app',
        default: undefined
      });
      if (storeUrl) {
        try {
          await Linking.openURL(storeUrl);
        } catch {
          Alert.alert('評価', 'ストアページを開けませんでした。');
        }
      } else {
        Alert.alert('評価', 'アプリストアから評価をお願いします。');
      }
      return;
    }

    if (settingId === 'coupon') {
      fireEvent('tap_setting_coupon');
    }

    router.push(`/settings/${settingId}`);
  }

  async function handleRefresh() {
    if (!session) {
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
      'tap_refresh_my_page',
      'my_page'
    );

    await loadMyPage(true);
  }

  async function handleRetry() {
    if (!session) {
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
      'tap_retry_my_page',
      'my_page'
    );

    await loadMyPage(true);
  }

  async function handleSignOut() {
    if (session) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'submit_sign_out',
        'my_page'
      );
    }

    await signOut();
    router.replace('/(auth)/sign-in');
  }

  function handleEditProfile() {
    fireEvent('tap_edit_profile_from_rank_card');
    router.push('/settings/profile');
  }

  function handleViewRanking() {
    fireEvent('tap_view_global_ranking');
    router.push('/ranking');
  }

  async function handleShareRank() {
    fireEvent('tap_share_my_rank');
    try {
      await Share.share({
        message: `ミライ予測での私のランク: 週間${me?.rank_summary.weekly ?? '-'}位！一緒に予想しよう！`
      });
    } catch {
      // Share cancelled
    }
  }

  function handleExchangePoints() {
    fireEvent('tap_exchange_points');
    Alert.alert('ポイント交換', 'ポイント交換機能は現在準備中です。今しばらくお待ちください。');
  }

  if (!session) {
    return null;
  }

  return (
    <AppSurface scrollRef={scrollRef} contentContainerStyle={{ backgroundColor: theme.colors.gray50 }} onRefresh={() => loadMyPage(false)}>
      <WalletHeader
        points={me?.balances.points ?? null}
        onNotification={() => { hapticSelection(); router.push('/notifications'); }}
        notificationCount={3}
      />

      {loading ? <LoadingCards count={3} /> : null}

      {!loading && error ? (
        <StatePanel title="マイページ取得エラー" body={error} tone="error" actionLabel="再試行" onAction={() => void handleRetry()} />
      ) : null}

      {!loading && !error && me ? (
        <>
          {/* Rank Card */}
          <FadeInView delay={0}>
          <LinearGradient
            colors={[theme.colors.brand, theme.colors.brandDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.rankCard}
          >
            <View style={styles.rankCardDecoCircle} />
            <View style={styles.rankCardTopRow}>
              <View>
                <Text style={styles.rankCardHeader}>マイランク</Text>
                <Text style={styles.rankCardSub}>※週間の集計</Text>
              </View>
            </View>
            <View style={styles.rankStats}>
              <View style={styles.rankStat}>
                <Text style={styles.rankStatLabel}>週間順位</Text>
                <Text style={styles.rankStatValue}>
                  {hasRankData ? me.rank_summary.weekly.toLocaleString() : '-'}
                  <Text style={styles.rankStatUnit}>位</Text>
                </Text>
              </View>
              <View style={styles.rankAvatar}>
                {me.avatar_url ? (
                  <Image source={{ uri: me.avatar_url }} style={styles.rankAvatarImage} />
                ) : (
                  <Text style={styles.rankAvatarText}>
                    {me.display_name?.charAt(0) ?? '未'}
                  </Text>
                )}
              </View>
              <View style={styles.rankStat}>
                <Text style={styles.rankStatLabel}>日間順位</Text>
                <Text style={styles.rankStatValue}>
                  {hasRankData ? me.rank_summary.daily.toLocaleString() : '-'}
                  <Text style={styles.rankStatUnit}>位</Text>
                </Text>
              </View>
            </View>
            <View style={styles.rankNameRow}>
              <Text style={styles.rankName}>{me.display_name}</Text>
              <AnimatedPressable onPress={handleEditProfile} hitSlop={8}>
                <Ionicons name="pencil-outline" size={16} color="rgba(255,255,255,0.8)" />
              </AnimatedPressable>
            </View>
            <View style={styles.rankCardActions}>
              <AnimatedPressable style={styles.rankCardBtn} onPress={handleViewRanking}>
                <Text style={styles.rankCardBtnText}>全体ランキングを見る</Text>
              </AnimatedPressable>
              <AnimatedPressable style={styles.rankCardBtn} onPress={() => void handleShareRank()}>
                <Text style={styles.rankCardBtnText}>自分のランクをシェアする</Text>
              </AnimatedPressable>
            </View>
          </LinearGradient>
          </FadeInView>

          {/* Holdings Section */}
          <FadeInView delay={80}>
          <View style={styles.itemsSection}>
            <Text style={styles.itemsTitle}>保有アイテム</Text>
            <View style={styles.itemRow}>
              <LinearGradient
                colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.itemIcon}
              >
                <Text style={styles.itemIconText}>P</Text>
              </LinearGradient>
              <Text style={styles.itemLabel}>ポイント</Text>
              <Text style={[styles.itemValue, { color: theme.colors.orange }]}>
                {me.balances.points}
              </Text>
              <AnimatedPressable
                style={[styles.itemActionBtn, styles.itemExchangeBtn]}
                onPress={handleExchangePoints}
              >
                <Text style={styles.itemExchangeBtnText}>交換する</Text>
              </AnimatedPressable>
            </View>
            <View style={[styles.itemRow, { borderBottomWidth: 0 }]}>
              <View style={styles.campaignIcon}>
                <Ionicons name="information-circle-outline" size={16} color={theme.colors.orange} />
              </View>
              <Text style={styles.itemLabel}>キャンペーン反映待ち</Text>
              <Text style={[styles.itemValue, { color: theme.colors.muted }]}>0</Text>
            </View>
          </View>
          </FadeInView>

          {/* Referral Banner */}
          <FadeInView delay={160}>
          <LinearGradient
            colors={[theme.colors.orangeDeep, theme.colors.orangeMid, theme.colors.orangePale]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.referralBanner}
          >
            <Text style={styles.referralTitle}>お互いに特典あり</Text>
            <Text style={styles.referralBig}>友だち招待で 400ポイント</Text>
            <Text style={styles.referralSub}>友達と一緒に予想しよう！</Text>
            <AnimatedPressable style={styles.referralBtn}>
              <Text style={styles.referralBtnText}>ここから誘う！</Text>
            </AnimatedPressable>
          </LinearGradient>
          </FadeInView>

          {/* My Activity Section */}
          <FadeInView delay={240}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionCardHeader}>マイアクティビティ</Text>
            <AnimatedPressable
              style={styles.sectionCardRow}
              onPress={() => {
                fireEvent('tap_my_activity_ranking');
                router.push('/ranking');
              }}
            >
              <View style={[styles.sectionCardIcon, { backgroundColor: '#E8EAF6' }]}>
                <Ionicons name="bar-chart-outline" size={18} color="#3F51B5" />
              </View>
              <Text style={styles.sectionCardLabel}>ランキング</Text>
              <Text style={styles.sectionCardArrow}>›</Text>
            </AnimatedPressable>
          </View>
          </FadeInView>

          {/* Beginners Section */}
          <FadeInView delay={320}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionCardHeader}>初めての方へ</Text>
            {([
              { id: 'about', icon: 'information-circle-outline' as const, label: 'ミライ予測について', event: 'tap_beginners_about' },
              { id: 'how-to-play', icon: 'help-circle-outline' as const, label: '遊び方', event: 'tap_beginners_how_to_play' },
              { id: 'help', icon: 'chatbubble-ellipses-outline' as const, label: 'ヘルプ', event: 'tap_beginners_help' },
              { id: 'safety', icon: 'shield-outline' as const, label: '安心安全の取り組みについて', event: 'tap_beginners_safety' }
            ]).map((item, index, arr) => (
              <AnimatedPressable
                key={item.id}
                style={[styles.sectionCardRow, index === arr.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => {
                  fireEvent(item.event);
                  router.push(`/settings/${item.id}`);
                }}
              >
                <View style={[styles.sectionCardIcon, { backgroundColor: '#E8F5E9' }]}>
                  <Ionicons name={item.icon} size={18} color="#4CAF50" />
                </View>
                <Text style={styles.sectionCardLabel}>{item.label}</Text>
                <Text style={styles.sectionCardArrow}>›</Text>
              </AnimatedPressable>
            ))}
          </View>
          </FadeInView>

          {/* Settings Section */}
          <FadeInView delay={400}>
          <View style={styles.settingsSection}>
            <Text style={styles.settingsHeader}>設定</Text>
            {settingsItems.map((item) => (
              <AnimatedPressable
                key={item.id}
                style={styles.settingsItem}
                onPress={() => void handleSettingPress(item.id)}
              >
                <View style={[styles.settingsItemIcon, { backgroundColor: item.color + '18' }]}>
                  <Ionicons name={item.icon} size={18} color={item.color} />
                </View>
                <Text style={styles.settingsItemLabel}>{item.label}</Text>
                {item.status ? (
                  <Text style={[styles.settingsItemStatus, item.statusRed ? { color: theme.colors.red } : null]}>
                    {me.phone_verified && item.id === 'phone' ? '認証済み' : item.status}
                  </Text>
                ) : null}
                <Text style={styles.settingsItemArrow}>›</Text>
              </AnimatedPressable>
            ))}
          </View>
          </FadeInView>

          <FadeInView delay={480}>
          <AnimatedPressable style={styles.logoutBtn} onPress={() => void handleSignOut()}>
            <Text style={styles.logoutBtnText}>ログアウト</Text>
          </AnimatedPressable>
          </FadeInView>

          <View style={{ height: 20 }} />
        </>
      ) : null}
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  rankCard: {
    marginBottom: 12,
    borderRadius: 20,
    padding: 24,
    paddingBottom: 20,
    overflow: 'hidden',
    position: 'relative'
  },
  rankCardDecoCircle: {
    position: 'absolute',
    top: -20,
    right: -20,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.1)'
  },
  rankCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12
  },
  rankCardHeader: {
    ...typography.headingLg,
    fontWeight: '800',
    fontStyle: 'italic',
    color: theme.colors.onBrand,
    opacity: 0.9,
    marginBottom: 4
  },
  rankCardSub: {
    ...typography.captionMd,
    color: theme.colors.onBrand,
    opacity: 0.7
  },
  rankStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12
  },
  rankStat: {
    alignItems: 'center',
    flex: 1
  },
  rankStatLabel: {
    ...typography.captionSm,
    color: theme.colors.onBrand,
    opacity: 0.8,
    marginBottom: 4
  },
  rankStatValue: {
    ...typography.displayMd,
    fontWeight: '700',
    color: theme.colors.onBrand
  },
  rankStatUnit: {
    ...typography.captionLg,
    opacity: 0.8
  },
  rankAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.orangeLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.5)',
    overflow: 'hidden'
  },
  rankAvatarImage: {
    width: 56,
    height: 56,
    borderRadius: 28
  },
  rankAvatarText: {
    ...typography.displaySm,
    fontWeight: '600',
    color: theme.colors.pointGoldDark
  },
  rankNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 16
  },
  rankName: {
    textAlign: 'center',
    ...typography.labelMd,
    color: theme.colors.onBrand
  },
  rankCardActions: {
    flexDirection: 'row',
    gap: 8
  },
  rankCardBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center'
  },
  rankCardBtnText: {
    color: theme.colors.onBrand,
    ...typography.captionLg,
    fontWeight: '600'
  },
  itemsSection: {
    backgroundColor: theme.colors.bgElevated,
    marginBottom: 0,
    borderRadius: 16,
    padding: 16,
    ...shadows.card
  },
  itemsTitle: {
    ...typography.headingSm,
    color: theme.colors.ink,
    marginBottom: 12
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray100
  },
  itemIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8
  },
  itemIconText: {
    color: theme.colors.onBrand,
    ...typography.captionLg,
    fontWeight: '700'
  },
  itemLabel: {
    flex: 1,
    ...typography.bodyMd,
    fontWeight: '500',
    color: theme.colors.ink
  },
  itemValue: {
    ...typography.headingMd,
    marginRight: 12
  },
  itemActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.brandLight
  },
  itemExchangeBtn: {
    backgroundColor: theme.colors.orangeLight
  },
  itemExchangeBtnText: {
    ...typography.captionLg,
    fontWeight: '600',
    color: theme.colors.orange
  },
  campaignIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: theme.colors.orangeLight
  },
  referralBanner: {
    marginVertical: 16,
    borderRadius: 16,
    padding: 20,
    overflow: 'hidden'
  },
  referralTitle: {
    ...typography.captionLg,
    fontWeight: '600',
    color: theme.colors.onBrand,
    opacity: 0.9,
    marginBottom: 4
  },
  referralBig: {
    ...typography.displayMd,
    color: theme.colors.onBrand,
    marginBottom: 4
  },
  referralSub: {
    ...typography.labelSm,
    fontWeight: '400',
    color: theme.colors.onBrand,
    opacity: 0.9,
    marginBottom: 12
  },
  referralBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.colors.bgElevated
  },
  referralBtnText: {
    color: theme.colors.orange,
    ...typography.labelSm,
    fontWeight: '700'
  },
  sectionCard: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 12,
    ...shadows.card
  },
  sectionCardHeader: {
    ...typography.headingSm,
    color: theme.colors.ink,
    paddingVertical: 14,
    paddingBottom: 8
  },
  sectionCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray100
  },
  sectionCardIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12
  },
  sectionCardLabel: {
    flex: 1,
    ...typography.bodyMd,
    color: theme.colors.ink
  },
  sectionCardArrow: {
    ...typography.bodySm,
    color: theme.colors.gray400
  },
  settingsSection: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    ...shadows.card
  },
  settingsHeader: {
    ...typography.headingSm,
    color: theme.colors.ink,
    paddingVertical: 14,
    paddingBottom: 8
  },
  settingsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.gray100
  },
  settingsItemIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12
  },
  settingsItemLabel: {
    flex: 1,
    ...typography.bodyMd,
    color: theme.colors.ink
  },
  settingsItemStatus: {
    ...typography.labelSm,
    fontWeight: '400',
    marginRight: 4,
    color: theme.colors.muted
  },
  settingsItemArrow: {
    ...typography.bodySm,
    color: theme.colors.gray400
  },
  logoutBtn: {
    marginTop: 16,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.colors.brand,
    alignItems: 'center',
    backgroundColor: theme.colors.bgElevated
  },
  logoutBtnText: {
    color: theme.colors.brand,
    ...typography.labelLg
  }
});
