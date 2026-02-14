import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { WalletHeader } from '../../src/components/WalletHeader';
import { mapErrorMessage } from '../../src/copy';
import { useSession } from '../../src/session';
import { theme, shadows } from '../../src/theme';

type SettingItem = {
  id: string;
  letter: string;
  color: string;
  label: string;
  status?: string;
  statusRed?: boolean;
};

const settingsItems: SettingItem[] = [
  { id: 'profile', letter: 'P', color: '#2196F3', label: 'プロフィール編集' },
  { id: 'phone', letter: 'S', color: '#4CAF50', label: 'SMS認証', status: '未認証', statusRed: true },
  { id: 'notification', letter: 'N', color: '#FF9800', label: 'プッシュ通知', status: '拒否', statusRed: true },
  { id: 'referral', letter: 'R', color: '#9C27B0', label: '友達招待' },
  { id: 'invite-code', letter: 'I', color: '#00BCD4', label: '招待コードの入力' },
  { id: 'contact', letter: 'C', color: '#607D8B', label: 'お問い合わせ' },
  { id: 'privacy', letter: 'L', color: '#795548', label: 'プライバシーポリシー' },
  { id: 'terms', letter: 'T', color: '#455A64', label: '利用規約' },
  { id: 'account-delete', letter: 'D', color: '#E53935', label: '退会申請' }
];

export default function MyPageScreen() {
  const router = useRouter();
  const { api, me, refreshMe, session, sessionId, signOut } = useSession();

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
      await Linking.openURL('mailto:support@example.com?subject=MIRAI%20YOSOKU%20Support');
      return;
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

  if (!session) {
    return null;
  }

  return (
    <AppSurface contentContainerStyle={{ backgroundColor: theme.colors.gray50 }}>
      <WalletHeader
        points={me?.balances.points ?? null}
        coins={null}
        onRefresh={() => void handleRefresh()}
        onHelp={() => {}}
        onNotification={() => {}}
      />

      {loading ? <LoadingCards count={3} /> : null}

      {!loading && error ? (
        <StatePanel title="マイページ取得エラー" body={error} tone="error" actionLabel="再試行" onAction={() => void handleRetry()} />
      ) : null}

      {!loading && !error && me ? (
        <>
          <LinearGradient
            colors={[theme.colors.coinBlue, '#0D47A1']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.rankCard}
          >
            <View style={styles.rankCardDecoCircle} />
            <Text style={styles.rankCardHeader}>My Rank</Text>
            <Text style={styles.rankCardSub}>※週間の集計</Text>
            <View style={styles.rankStats}>
              <View style={styles.rankStat}>
                <Text style={styles.rankStatLabel}>使用投票チケット</Text>
                <Text style={styles.rankStatValue}>
                  {hasRankData ? me.rank_summary.weekly.toLocaleString() : '-'}
                  <Text style={styles.rankStatUnit}>位</Text>
                </Text>
              </View>
              <View style={styles.rankAvatar}>
                <Text style={styles.rankAvatarText}>
                  {me.display_name?.charAt(0) ?? 'U'}
                </Text>
              </View>
              <View style={styles.rankStat}>
                <Text style={styles.rankStatLabel}>獲得投票チケット</Text>
                <Text style={styles.rankStatValue}>
                  {hasRankData ? me.rank_summary.daily.toLocaleString() : '-'}
                  <Text style={styles.rankStatUnit}>位</Text>
                </Text>
              </View>
            </View>
            <Text style={styles.rankName}>{me.display_name}</Text>
          </LinearGradient>

          <View style={styles.itemsSection}>
            <Text style={styles.itemsTitle}>保有アイテム</Text>
            <View style={styles.itemRow}>
              <LinearGradient
                colors={[theme.colors.coinBlue, theme.colors.coinBlueDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.itemIcon}
              >
                <Text style={styles.itemIconText}>C</Text>
              </LinearGradient>
              <Text style={styles.itemLabel}>コイン</Text>
              <Text style={[styles.itemValue, { color: theme.colors.blue }]}>500</Text>
              <Pressable style={styles.itemActionBtn}>
                <Text style={styles.itemActionBtnText}>+ 獲得する</Text>
              </Pressable>
            </View>
            <View style={[styles.itemRow, { borderBottomWidth: 0 }]}>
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
            </View>
          </View>

          <LinearGradient
            colors={['#FF6F00', '#FF9800', '#FFB74D']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.referralBanner}
          >
            <Text style={styles.referralTitle}>お互いに特典あり</Text>
            <Text style={styles.referralBig}>友だち招待で 400pt</Text>
            <Text style={styles.referralSub}>友達と一緒に予想しよう！</Text>
            <Pressable style={styles.referralBtn}>
              <Text style={styles.referralBtnText}>ここから誘う！</Text>
            </Pressable>
          </LinearGradient>

          <View style={styles.settingsSection}>
            <Text style={styles.settingsHeader}>設定</Text>
            {settingsItems.map((item) => (
              <Pressable
                key={item.id}
                style={styles.settingsItem}
                onPress={() => void handleSettingPress(item.id)}
              >
                <View style={[styles.settingsItemIcon, { backgroundColor: item.color + '18' }]}>
                  <Text style={[styles.settingsItemIconText, { color: item.color }]}>{item.letter}</Text>
                </View>
                <Text style={styles.settingsItemLabel}>{item.label}</Text>
                {item.status ? (
                  <Text style={[styles.settingsItemStatus, item.statusRed ? { color: theme.colors.red } : null]}>
                    {me.phone_verified && item.id === 'phone' ? '認証済み' : item.status}
                  </Text>
                ) : null}
                <Text style={styles.settingsItemArrow}>›</Text>
              </Pressable>
            ))}
          </View>

          <Pressable style={styles.logoutBtn} onPress={() => void handleSignOut()}>
            <Text style={styles.logoutBtnText}>ログアウト</Text>
          </Pressable>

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
  rankCardHeader: {
    fontSize: 20,
    fontWeight: '800',
    fontStyle: 'italic',
    color: '#fff',
    opacity: 0.9,
    marginBottom: 4
  },
  rankCardSub: {
    fontSize: 11,
    color: '#fff',
    opacity: 0.7,
    textAlign: 'right',
    marginBottom: 12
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
    fontSize: 10,
    color: '#fff',
    opacity: 0.8,
    marginBottom: 4
  },
  rankStatValue: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff'
  },
  rankStatUnit: {
    fontSize: 12,
    opacity: 0.8
  },
  rankAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFE0B2',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.5)'
  },
  rankAvatarText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FF8F00'
  },
  rankName: {
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
    color: '#fff'
  },
  itemsSection: {
    backgroundColor: '#fff',
    marginBottom: 0,
    borderRadius: 16,
    padding: 16,
    ...shadows.card
  },
  itemsTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.ink,
    marginBottom: 12
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5'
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
    color: '#fff',
    fontSize: 12,
    fontWeight: '700'
  },
  itemLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.ink
  },
  itemValue: {
    fontSize: 18,
    fontWeight: '700',
    marginRight: 12
  },
  itemActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#E8EAF6'
  },
  itemActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#3F51B5'
  },
  referralBanner: {
    marginVertical: 16,
    borderRadius: 16,
    padding: 20,
    overflow: 'hidden'
  },
  referralTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
    opacity: 0.9,
    marginBottom: 4
  },
  referralBig: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 4
  },
  referralSub: {
    fontSize: 13,
    color: '#fff',
    opacity: 0.9,
    marginBottom: 12
  },
  referralBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#fff'
  },
  referralBtnText: {
    color: theme.colors.orange,
    fontSize: 13,
    fontWeight: '700'
  },
  settingsSection: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    ...shadows.card
  },
  settingsHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.ink,
    paddingVertical: 14,
    paddingBottom: 8
  },
  settingsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5'
  },
  settingsItemIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12
  },
  settingsItemIconText: {
    fontSize: 14,
    fontWeight: '700'
  },
  settingsItemLabel: {
    flex: 1,
    fontSize: 15,
    color: theme.colors.ink
  },
  settingsItemStatus: {
    fontSize: 13,
    marginRight: 4,
    color: theme.colors.muted
  },
  settingsItemArrow: {
    fontSize: 14,
    color: '#ccc'
  },
  logoutBtn: {
    marginTop: 16,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.colors.blue,
    alignItems: 'center',
    backgroundColor: '#fff'
  },
  logoutBtnText: {
    color: theme.colors.blue,
    fontSize: 15,
    fontWeight: '600'
  }
});
