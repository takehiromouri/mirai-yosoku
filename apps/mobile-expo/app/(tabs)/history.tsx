import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { EmptyState } from '../../src/components/EmptyState';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { WalletHeader } from '../../src/components/WalletHeader';
import { mapErrorMessage } from '../../src/copy';
import { formatJst } from '../../src/format';
import { hapticSelection } from '../../src/haptics';
import { usePolling } from '../../src/hooks/usePolling';
import { useSession } from '../../src/session';
import { theme, shadows } from '../../src/theme';
import type { PositionsResponse } from '../../src/types';
import { AnimatedPressable, FadeInView, animateLayout } from '../../src/animations';

type Segment = 'participating' | 'results';

type SegmentState = {
  items: PositionsResponse['items'];
  loading: boolean;
  loaded: boolean;
  error: string | null;
};

const initialSegmentState: SegmentState = {
  items: [],
  loading: false,
  loaded: false,
  error: null
};

export default function HistoryScreen() {
  const router = useRouter();
  const { api, me, refreshMe, session, sessionId } = useSession();
  const [segment, setSegment] = useState<Segment>('participating');
  const [segmentStates, setSegmentStates] = useState<Record<Segment, SegmentState>>({
    participating: initialSegmentState,
    results: initialSegmentState
  });

  const scrollRef = useRef<ScrollView>(null);

  const activeState = useMemo(() => segmentStates[segment], [segment, segmentStates]);

  const loadSegment = useCallback(async (target: Segment, options?: { showLoading?: boolean }) => {
    if (!session) {
      return;
    }

    const showLoading = options?.showLoading ?? true;

    setSegmentStates((previous) => ({
      ...previous,
      [target]: {
        ...previous[target],
        loading: showLoading,
        error: null
      }
    }));

    try {
      const [response] = await Promise.all([
        target === 'participating'
          ? api.positionsParticipating(session.accessToken)
          : api.positionsResults(session.accessToken),
        refreshMe()
      ]);

      setSegmentStates((previous) => ({
        ...previous,
        [target]: {
          ...previous[target],
          items: response.items,
          loaded: true,
          loading: false,
          error: null
        }
      }));
    } catch (caught) {
      const message =
        caught instanceof ApiError
          ? mapErrorMessage(caught.code, caught.message)
          : '履歴の取得に失敗しました。';

      setSegmentStates((previous) => ({
        ...previous,
        [target]: {
          ...previous[target],
          loading: false,
          error: message
        }
      }));
    }
  }, [api, refreshMe, session]);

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
        'screen_view_history',
        'history',
        { segment }
      );
    }, [api, segment, session, sessionId])
  );

  useEffect(() => {
    if (!session) {
      return;
    }
    void loadSegment('participating', { showLoading: true });
  }, [loadSegment, session]);

  usePolling(() => {
    void loadSegment(segment, { showLoading: false });
  }, 20000, Boolean(session));

  function switchSegment(next: Segment) {
    hapticSelection();
    animateLayout();
    setSegment(next);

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
      'navigation_history_segment',
      'history',
      { segment: next }
    );

    const nextState = segmentStates[next];
    if (!nextState.loaded) {
      void loadSegment(next, { showLoading: true });
      return;
    }

    void loadSegment(next, { showLoading: false });
  }

  function handleRetry() {
    if (session) {
      void trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'tap_retry_history',
        'history',
        { segment }
      );
    }
    void loadSegment(segment, { showLoading: true });
  }

  function handleRefresh() {
    if (session) {
      void trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'tap_refresh_history',
        'history',
        { segment }
      );
    }
    void loadSegment(segment, { showLoading: true });
  }

  function handleNavigateHome() {
    if (session) {
      void trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'navigation_history_empty_to_home',
        'history',
        { segment }
      );
    }
    router.replace('/(tabs)/home');
  }

  if (!session) {
    return null;
  }

  return (
    <AppSurface scrollRef={scrollRef} contentContainerStyle={{ backgroundColor: theme.colors.bgSecondary }} onRefresh={() => loadSegment(segment, { showLoading: false })}>
      <WalletHeader
        points={me?.balances.points ?? null}
        onNotification={() => { hapticSelection(); router.push('/notifications'); }}
        notificationCount={3}
      />

      <View style={styles.segmentRow}>
        <AnimatedPressable
          scaleValue={0.94}
          style={[styles.segment, segment === 'participating' ? styles.segmentActive : styles.segmentInactive]}
          onPress={() => switchSegment('participating')}
          testID="history-segment-participating"
        >
          <View style={[styles.segmentDot, segment === 'participating' ? styles.segmentDotActive : null]} />
          <Text style={[styles.segmentLabel, segment === 'participating' ? styles.segmentLabelActive : null]}>
            参加中
          </Text>
        </AnimatedPressable>
        <AnimatedPressable
          scaleValue={0.94}
          style={[styles.segment, segment === 'results' ? styles.segmentActive : styles.segmentInactive]}
          onPress={() => switchSegment('results')}
          testID="history-segment-results"
        >
          <View style={[styles.segmentCheck, segment === 'results' ? styles.segmentCheckActive : null]} />
          <Text style={[styles.segmentLabel, segment === 'results' ? styles.segmentLabelActive : null]}>
            結果
          </Text>
        </AnimatedPressable>
      </View>

      {activeState.loading && !activeState.loaded ? <LoadingCards count={2} /> : null}

      {!activeState.loading && activeState.error ? (
        <StatePanel title="履歴取得エラー" body={activeState.error} tone="error" actionLabel="再試行" onAction={handleRetry} />
      ) : null}

      {!activeState.loading && !activeState.error && activeState.items.length === 0 ? (
        <EmptyState
          icon={segment === 'participating' ? 'time-outline' : 'checkmark-circle-outline'}
          title={segment === 'participating' ? '参加中のクイズはありません' : '結果はまだありません'}
          body={segment === 'participating' ? 'ホーム画面からクイズに挑戦してみましょう。' : '参加中のクイズの結果が出るとここに表示されます。'}
          actionLabel="未来クイズに挑戦する"
          onAction={handleNavigateHome}
        />
      ) : null}

      {!activeState.loading && !activeState.error
        ? activeState.items.map((item, index) => (
            <FadeInView key={`${segment}-${item.market_id}-${item.option_label}`} delay={index * 50}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.market_title}</Text>
              <View style={styles.cardDetails}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>選択</Text>
                  <Text style={styles.detailValue}>{item.option_label}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>株数</Text>
                  <Text style={styles.detailValue}>{item.shares}</Text>
                </View>
                {segment === 'participating' ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>更新</Text>
                    <Text style={styles.detailValue}>{item.updated_at ? formatJst(item.updated_at) : '-'}</Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>結果</Text>
                      <Text style={styles.detailValue}>{item.result_type}</Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>損益</Text>
                      <Text style={[
                        styles.detailValue,
                        (item.net_points ?? 0) > 0 ? styles.positive : null,
                        (item.net_points ?? 0) < 0 ? styles.negative : null
                      ]}>
                        {(item.net_points ?? 0) > 0 ? '+' : ''}{item.net_points ?? 0} pt
                      </Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>確定</Text>
                      <Text style={styles.detailValue}>{item.settled_at ? formatJst(item.settled_at) : '-'}</Text>
                    </View>
                  </>
                )}
              </View>
            </View>
            </FadeInView>
          ))
        : null}
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: theme.spacing.lg
  },
  segment: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  segmentActive: {
    backgroundColor: theme.colors.blue
  },
  segmentInactive: {
    backgroundColor: theme.colors.lineFaint
  },
  segmentDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.gray400
  },
  segmentDotActive: {
    backgroundColor: theme.colors.onBrand
  },
  segmentCheck: {
    width: 6,
    height: 6,
    borderRadius: 1,
    backgroundColor: theme.colors.gray400
  },
  segmentCheckActive: {
    backgroundColor: theme.colors.onBrand
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.muted
  },
  segmentLabelActive: {
    color: theme.colors.onBrand
  },
  card: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bgElevated,
    marginBottom: theme.spacing.sm,
    overflow: 'hidden',
    ...shadows.card
  },
  cardTitle: {
    color: theme.colors.ink,
    fontWeight: '600',
    fontSize: 14,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.md
  },
  cardDetails: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineFaint
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineFaint
  },
  detailLabel: {
    color: theme.colors.muted,
    fontSize: 12
  },
  detailValue: {
    color: theme.colors.ink,
    fontSize: 12,
    fontWeight: '500',
    fontFamily: theme.fonts.mono
  },
  positive: {
    color: theme.colors.green
  },
  negative: {
    color: theme.colors.red
  }
});
