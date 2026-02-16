import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { WalletHeader } from '../../src/components/WalletHeader';
import { hapticSelection } from '../../src/haptics';
import { useSession } from '../../src/session';
import { theme, typography } from '../../src/theme';
import { AnimatedPressable, FadeInView } from '../../src/animations';

export default function EarnScreen() {
  const router = useRouter();
  const { api, me, session, sessionId } = useSession();
  const scrollRef = useRef<ScrollView>(null);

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
        'screen_view_earn',
        'earn'
      );
    }, [api, session, sessionId])
  );

  if (!session) {
    return null;
  }

  return (
    <AppSurface scrollRef={scrollRef}>
      <WalletHeader
        points={me?.balances.points ?? null}
        onNotification={() => { hapticSelection(); router.push('/notifications'); }}
        notificationCount={3}
      />

      <View style={styles.tabHeader}>
        <View style={styles.activeTab}>
          <Text style={styles.activeTabText}>ミッション</Text>
        </View>
      </View>

      <View style={styles.content}>
        <FadeInView delay={0}>
        <Text style={styles.sectionTitle}>デイリー</Text>
        </FadeInView>

        <FadeInView delay={80}>
        <View style={styles.missionCard}>
          <View style={styles.missionInfo}>
            <Text style={styles.missionName}>ログインボーナス</Text>
            <Text style={styles.missionDesc}>1日目のボーナスをゲット！</Text>
          </View>
          <View style={styles.missionRight}>
            <View style={styles.missionReward}>
              <LinearGradient
                colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.rewardIcon}
              >
                <Text style={styles.rewardIconText}>P</Text>
              </LinearGradient>
              <Text style={styles.rewardVal}>2</Text>
            </View>
            <AnimatedPressable style={styles.btnGet}>
              <Text style={styles.btnGetText}>ゲット</Text>
            </AnimatedPressable>
          </View>
        </View>
        </FadeInView>

        <FadeInView delay={160}>
        <View style={styles.missionCard}>
          <View style={styles.missionInfo}>
            <Text style={styles.missionName}>初回予想ボーナス</Text>
            <Text style={styles.missionDesc}>初めてクイズに予想しよう</Text>
          </View>
          <View style={styles.missionRight}>
            <View style={styles.missionReward}>
              <LinearGradient
                colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.rewardIcon}
              >
                <Text style={styles.rewardIconText}>P</Text>
              </LinearGradient>
              <Text style={styles.rewardVal}>10</Text>
            </View>
            <AnimatedPressable style={[styles.btnGet, styles.btnGetDisabled]} disabled>
              <Text style={[styles.btnGetText, styles.btnGetTextDisabled]}>未達成</Text>
            </AnimatedPressable>
          </View>
        </View>
        </FadeInView>
      </View>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  tabHeader: {
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.lineFaint,
    marginBottom: theme.spacing.lg
  },
  activeTab: {
    paddingVertical: 14,
    borderBottomWidth: 3,
    borderBottomColor: theme.colors.brand,
    alignSelf: 'flex-start',
    marginBottom: -2
  },
  activeTabText: {
    ...typography.labelMd,
    fontWeight: '700',
    color: theme.colors.brand
  },
  content: {
    flex: 1
  },
  sectionTitle: {
    ...typography.headingSm,
    color: theme.colors.ink,
    marginBottom: 12
  },
  missionCard: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: theme.radius.md,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2
  },
  missionInfo: {
    flex: 1
  },
  missionName: {
    ...typography.labelLg,
    color: theme.colors.ink,
    marginBottom: 4
  },
  missionDesc: {
    ...typography.captionLg,
    color: theme.colors.muted
  },
  missionRight: {
    alignItems: 'flex-end',
    gap: 8
  },
  missionReward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  rewardIcon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center'
  },
  rewardIconText: {
    color: theme.colors.onBrand,
    fontSize: 8,
    fontWeight: '700'
  },
  rewardVal: {
    ...typography.labelLg,
    fontWeight: '700',
    color: theme.colors.ink
  },
  btnGet: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.colors.brand
  },
  btnGetDisabled: {
    backgroundColor: theme.colors.disabled
  },
  btnGetText: {
    color: theme.colors.onBrand,
    ...typography.labelMd
  },
  btnGetTextDisabled: {
    color: theme.colors.onBrand
  }
});
