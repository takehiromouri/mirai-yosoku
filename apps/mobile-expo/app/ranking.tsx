import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { trackEvent } from '../src/analytics';
import { AppSurface } from '../src/components/AppSurface';
import { WalletHeader } from '../src/components/WalletHeader';
import { useSession } from '../src/session';
import { theme, shadows } from '../src/theme';
import { AnimatedPressable, FadeInView, animateLayout } from '../src/animations';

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
        <AnimatedPressable onPress={() => router.back()} hitSlop={8}>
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
          colors={[theme.colors.blue, '#0D47A1']}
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
    fontSize: 18,
    fontWeight: '700',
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
    backgroundColor: '#fff',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.line
  },
  tabActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.muted
  },
  tabTextActive: {
    color: '#fff'
  },
  myRankCard: {
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    overflow: 'hidden'
  },
  myRankLabel: {
    fontSize: 12,
    color: '#fff',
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
    backgroundColor: '#FFE0B2',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)'
  },
  myRankAvatarText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FF8F00'
  },
  myRankInfo: {
    flex: 1
  },
  myRankName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4
  },
  myRankValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff'
  },
  placeholderCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 40,
    alignItems: 'center',
    ...shadows.card
  },
  placeholderText: {
    fontSize: 15,
    color: theme.colors.muted,
    textAlign: 'center'
  }
});
