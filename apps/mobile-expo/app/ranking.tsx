import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { trackEvent } from '../src/analytics';
import { AppSurface } from '../src/components/AppSurface';
import { WalletHeader } from '../src/components/WalletHeader';
import { useSession } from '../src/session';
import { theme, shadows, typography } from '../src/theme';
import { AnimatedPressable, FadeInView, animateLayout } from '../src/animations';
import { hapticSelection } from '../src/haptics';

type Timeframe = 'daily' | 'weekly' | 'monthly';

const timeframeTabs: { key: Timeframe; label: string }[] = [
  { key: 'daily', label: '日間' },
  { key: 'weekly', label: '週間' },
  { key: 'monthly', label: '月間' }
];

export default function RankingScreen() {
  const router = useRouter();
  const { api, me, refreshMe, session, sessionId } = useSession();
  const [timeframe, setTimeframe] = useState<Timeframe>('weekly');

  useFocusEffect(
    useCallback(() => {
      if (!session) {
        return;
      }
      void trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'screen_view_ranking',
        'ranking'
      );
    }, [api, session, sessionId])
  );

  function handleTimeframeChange(tf: Timeframe) {
    hapticSelection();
    animateLayout();
    setTimeframe(tf);
    if (!session) {
      return;
    }
    void trackEvent(
      api,
      { sessionId, authState: 'authenticated', userId: session.userId },
      session.accessToken,
      'tap_ranking_timeframe',
      'ranking',
      { timeframe: tf }
    );
  }

  const rankValue = me?.rank_summary
    ? me.rank_summary[timeframe]
    : null;

  return (
    <AppSurface contentContainerStyle={{ backgroundColor: theme.colors.gray50 }} onRefresh={async () => { await refreshMe(); }}>
      <WalletHeader points={me?.balances.points ?? null} />

      <View style={styles.topBar}>
        <AnimatedPressable onPress={() => router.back()} hitSlop={8} accessibilityLabel="戻る" accessibilityRole="button">
          <Ionicons name="arrow-back" size={24} color={theme.colors.ink} />
        </AnimatedPressable>
        <Text style={styles.topBarTitle}>全体ランキング</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.tabRow}>
        {timeframeTabs.map((tab) => (
          <AnimatedPressable
            key={tab.key}
            scaleValue={0.94}
            style={[styles.tab, timeframe === tab.key && styles.tabActive]}
            onPress={() => handleTimeframeChange(tab.key)}
          >
            <Text style={[styles.tabText, timeframe === tab.key && styles.tabTextActive]}>
              {tab.label}
            </Text>
          </AnimatedPressable>
        ))}
      </View>

      {me ? (
        <FadeInView delay={0}>
        <LinearGradient
          colors={[theme.colors.brand, theme.colors.brandDeep]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.myRankCard}
        >
          <Text style={styles.myRankLabel}>あなたの順位</Text>
          <View style={styles.myRankRow}>
            <View style={styles.myRankAvatar}>
              <Text style={styles.myRankAvatarText}>
                {me.display_name?.charAt(0) ?? 'U'}
              </Text>
            </View>
            <View style={styles.myRankInfo}>
              <Text style={styles.myRankName}>{me.display_name}</Text>
              <Text style={styles.myRankValue}>
                {rankValue != null && Number.isFinite(rankValue) ? `${rankValue.toLocaleString()}位` : '-'}
              </Text>
            </View>
          </View>
        </LinearGradient>
        </FadeInView>
      ) : null}

      <FadeInView delay={100}>
      <View style={styles.placeholderCard}>
        <Ionicons name="trophy-outline" size={40} color={theme.colors.muted} style={{ marginBottom: 12 }} />
        <Text style={styles.placeholderText}>ランキング一覧は準備中です。</Text>
      </View>
      </FadeInView>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12
  },
  topBarTitle: {
    ...typography.headingMd,
    color: theme.colors.ink
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.colors.bgElevated,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line
  },
  tabActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink
  },
  tabText: {
    ...typography.labelMd,
    color: theme.colors.muted
  },
  tabTextActive: {
    color: theme.colors.onBrand
  },
  myRankCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    overflow: 'hidden'
  },
  myRankLabel: {
    ...typography.captionLg,
    color: theme.colors.onBrand,
    opacity: 0.8,
    marginBottom: 12
  },
  myRankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16
  },
  myRankAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.orangeLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)'
  },
  myRankAvatarText: {
    ...typography.headingLg,
    fontWeight: '600',
    color: theme.colors.pointGoldDark
  },
  myRankInfo: {
    flex: 1
  },
  myRankName: {
    ...typography.headingSm,
    fontWeight: '600',
    color: theme.colors.onBrand,
    marginBottom: 4
  },
  myRankValue: {
    ...typography.displaySm,
    color: theme.colors.onBrand
  },
  placeholderCard: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    ...shadows.card
  },
  placeholderText: {
    ...typography.bodyMd,
    color: theme.colors.muted,
    textAlign: 'center'
  }
});
