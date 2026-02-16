import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { Button } from '../../src/components/Button';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { mapErrorMessage } from '../../src/copy';
import { formatJst } from '../../src/format';
import { useSession } from '../../src/session';
import { theme, shadows, typography } from '../../src/theme';
import { hapticLight, hapticMedium, hapticSelection, hapticSuccess, hapticError as hapticErr } from '../../src/haptics';
import type { MarketDetailResponse, MarketHistoryResponse, TradeQuoteResponse } from '../../src/types';
import { AnimatedPressable, FadeInView, ShimmerView, animateLayout } from '../../src/animations';

const ranges = ['1D', '1W', '1M', 'all'] as const;

const optionChipColors = [
  { bg: theme.colors.chipBlue, border: theme.colors.chipBlueBorder, text: theme.colors.chipBlueText },
  { bg: theme.colors.chipPink, border: theme.colors.chipPinkBorder, text: theme.colors.chipPinkText },
  { bg: theme.colors.chipGreen, border: theme.colors.chipGreenBorder, text: theme.colors.chipGreenText },
  { bg: theme.colors.chipOrange, border: theme.colors.chipOrangeBorder, text: theme.colors.chipOrangeText },
  { bg: theme.colors.chipPurple, border: theme.colors.chipPurpleBorder, text: theme.colors.chipPurpleText },
];

const CATEGORY_ICONS: Record<string, { letter: string; bg: string }> = {
  'トップ': { letter: 'ト', bg: '#607D8B' },
  'スポーツ': { letter: 'ス', bg: '#4CAF50' },
  '政治': { letter: '政', bg: '#9C27B0' },
  '経済': { letter: '経', bg: '#2196F3' },
  '文化': { letter: '文', bg: '#FF9800' },
  '天気': { letter: '天', bg: '#00ACC1' },
  '気候': { letter: '気', bg: '#546E7A' },
};

const CATEGORY_LABELS: Record<string, string> = {
  all: 'すべて',
  top: 'トップ',
  sports: 'スポーツ',
  politics: '政治',
  economy: '経済',
  culture: '文化',
  weather: '天気',
  climate: '気候',
};

const CHART_HEIGHT = 200;
const CHART_PAD = { top: 16, bottom: 24, left: 36, right: 16 };

function categoryLabel(category: string) {
  return CATEGORY_LABELS[category] ?? category;
}

function getCategoryIcon(category: string) {
  const normalized = categoryLabel(category);
  return CATEGORY_ICONS[normalized] ?? { letter: normalized.charAt(0), bg: theme.colors.gray600 };
}

type RangeValue = (typeof ranges)[number];

export default function MarketDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const { api, me, refreshMe, session, sessionId } = useSession();
  const insets = useSafeAreaInsets();

  const marketId = params.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [market, setMarket] = useState<MarketDetailResponse | null>(null);
  const [history, setHistory] = useState<MarketHistoryResponse | null>(null);
  const [range, setRange] = useState<RangeValue>('1W');
  const [chartWidth, setChartWidth] = useState(0);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [shares, setShares] = useState(5);
  const [quote, setQuote] = useState<TradeQuoteResponse['quote'] | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [tradeSubmitting, setTradeSubmitting] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const [confirmStep, setConfirmStep] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const rulesChevronRotation = useRef(new Animated.Value(0)).current;

  const maxSharesPerTrade = 20;

  /* ─── Data Loading ─── */

  const loadDetail = useCallback(async (activeRange = range) => {
    if (!session || !marketId) {
      return;
    }

    try {
      setError(null);
      setNotFound(false);
      setLoading(true);
      const [detail, series] = await Promise.all([
        api.marketDetail(marketId, session.accessToken),
        api.marketHistory(marketId, activeRange),
        refreshMe()
      ]);
      setMarket(detail);
      setHistory(series);
      if (!selectedOptionId && detail.options[0]) {
        setSelectedOptionId(detail.options[0].option_id);
      }
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.code === 'MARKET_NOT_FOUND') {
          setNotFound(true);
          setMarket(null);
          setHistory(null);
          return;
        }
        setError(mapErrorMessage(caught.code, caught.message));
      } else {
        setError('マーケット詳細の取得に失敗しました。');
      }
    } finally {
      setLoading(false);
    }
  }, [api, marketId, range, refreshMe, selectedOptionId, session]);

  async function loadHistory(nextRange: RangeValue) {
    if (!session || !marketId) {
      return;
    }

    try {
      setRange(nextRange);
      const next = await api.marketHistory(marketId, nextRange);
      setHistory(next);
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'navigation_chart_range_change',
        'market_detail',
        {
          range: nextRange,
          market_id: marketId
        }
      );
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(mapErrorMessage(caught.code, caught.message));
      }
    }
  }

  useEffect(() => {
    if (!session || !marketId) {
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
      'screen_view_market_detail',
      'market_detail',
      {
        market_id: marketId
      }
    );

    void loadDetail();
  }, [api, loadDetail, marketId, session, sessionId]);

  useEffect(() => {
    if (!sheetOpen || !session || !selectedOptionId) {
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setQuoteLoading(true);
        setQuoteError(null);
        const response = await api.quoteTrade(session.accessToken, selectedOptionId, side, shares);
        setQuote(response.quote);
      } catch (caught) {
        if (caught instanceof ApiError) {
          setQuoteError(mapErrorMessage(caught.code, caught.message));
        } else {
          setQuoteError('見積り取得に失敗しました。');
        }
        setQuote(null);
      } finally {
        setQuoteLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timeout);
    };
  }, [api, selectedOptionId, session, shares, sheetOpen, side]);

  /* ─── Computed Values ─── */

  const selectedOption = useMemo(
    () => market?.options.find((option) => option.option_id === selectedOptionId) ?? null,
    [market, selectedOptionId]
  );

  const selectedOptionIndex = useMemo(
    () => Math.max(0, market?.options.findIndex((o) => o.option_id === selectedOptionId) ?? 0),
    [market, selectedOptionId]
  );

  const leadingOption = useMemo(() => {
    if (!market?.options.length) return null;
    return market.options.reduce((best, opt) =>
      opt.price_points_per_share > best.price_points_per_share ? opt : best
    );
  }, [market]);

  const chartData = useMemo(() => {
    if (!history || !market) return [];
    const pts = history.points.slice(-14);
    if (pts.length === 0) return [];

    return market.options.map((option) => ({
      optionId: option.option_id,
      prices: pts.map((p) =>
        p.options.find((o) => o.option_id === option.option_id)?.price_points_per_share ?? 0
      ),
    }));
  }, [history, market]);

  const priceRange = useMemo(() => {
    if (!chartData.length) return { min: 0, max: 100, mid: 50 };
    const all = chartData.flatMap((d) => d.prices);
    const min = Math.min(...all);
    const max = Math.max(...all);
    const mid = Math.round((min + max) / 2);
    return { min, max, mid };
  }, [chartData]);

  const lineCoords = useMemo(() => {
    if (!chartData.length || chartWidth === 0) return [];

    const drawWidth = chartWidth - CHART_PAD.left - CHART_PAD.right;
    const drawHeight = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;
    const rangeSpan = priceRange.max - priceRange.min || 1;

    return chartData.map(({ optionId, prices }) => {
      const coords = prices.map((price, i) => ({
        x: CHART_PAD.left + (i / Math.max(1, prices.length - 1)) * drawWidth,
        y: CHART_PAD.top + drawHeight - ((price - priceRange.min) / rangeSpan) * drawHeight,
      }));
      return { optionId, coords, lastPrice: prices[prices.length - 1] ?? 0 };
    });
  }, [chartData, chartWidth, priceRange]);

  const optionTrends = useMemo(() => {
    if (!history || !market) return {} as Record<string, { direction: 'up' | 'down' | 'flat'; diff: number }>;
    const points = history.points;
    if (points.length < 2) return {} as Record<string, { direction: 'up' | 'down' | 'flat'; diff: number }>;

    const result: Record<string, { direction: 'up' | 'down' | 'flat'; diff: number }> = {};
    for (const option of market.options) {
      const lastIdx = points.length - 1;
      const compareIdx = Math.max(0, points.length - 5);
      const lastPrice = points[lastIdx]?.options.find((o) => o.option_id === option.option_id)?.price_points_per_share ?? 0;
      const comparePrice = points[compareIdx]?.options.find((o) => o.option_id === option.option_id)?.price_points_per_share ?? 0;
      const diff = lastPrice - comparePrice;
      result[option.option_id] = {
        direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
        diff: Math.abs(diff),
      };
    }
    return result;
  }, [history, market]);

  const submitBlockedReason = useMemo(() => {
    if (!session?.phoneVerified) {
      return '電話番号認証が必要です。';
    }
    if (quoteLoading) {
      return '見積りを更新しています。';
    }
    if (side === 'buy' && (me?.balances.points ?? 0) <= 0) {
      return 'ポイントが不足しています。';
    }
    if (!quote) {
      return '見積りを取得してください。';
    }
    return '';
  }, [me?.balances.points, quote, quoteLoading, session?.phoneVerified, side]);

  const tradeControlsDisabled = !session?.phoneVerified || quoteLoading || tradeSubmitting;

  const rulesChevronDeg = rulesChevronRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });

  /* ─── Handlers ─── */

  function selectOption(optionId: string) {
    hapticSelection();
    animateLayout();
    setSelectedOptionId(optionId);
  }

  function toggleRules() {
    hapticLight();
    animateLayout();
    const next = !rulesExpanded;
    setRulesExpanded(next);
    Animated.spring(rulesChevronRotation, {
      toValue: next ? 1 : 0,
      useNativeDriver: true,
      tension: 300,
      friction: 20,
    }).start();
    if (session) {
      void trackEvent(api, { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken, next ? 'tap_rules_expand' : 'tap_rules_collapse',
        'market_detail', { market_id: marketId });
    }
  }

  async function openSheet(optionId: string, tradeSide: 'buy' | 'sell' = 'buy') {
    if (!session) {
      return;
    }

    setSelectedOptionId(optionId);
    setSide(tradeSide);
    setQuote(null);
    setQuoteError(null);
    setTradeError(null);
    setConfirmStep(false);
    setSheetOpen(true);

    await trackEvent(
      api,
      {
        sessionId,
        authState: 'authenticated',
        userId: session.userId
      },
      session.accessToken,
      'tap_predict_open',
      'market_detail',
      {
        market_id: marketId,
        option_id: optionId
      }
    );
  }

  async function handleMaxBuyShares() {
    if (!session || side !== 'buy' || !selectedOptionId) {
      return;
    }

    const balance = me?.balances.points ?? 0;
    if (balance <= 0) {
      setShares(1);
      return;
    }

    let lo = 1;
    let hi = maxSharesPerTrade;
    let bestCandidate = 1;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      try {
        const response = await api.quoteTrade(session.accessToken, selectedOptionId, 'buy', mid);
        const cost = response.quote.cost_points ?? Number.MAX_SAFE_INTEGER;
        if (cost <= balance) {
          bestCandidate = mid;
          setQuote(response.quote);
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      } catch {
        hi = mid - 1;
      }
    }

    setShares(bestCandidate);
  }

  function handleConfirmStep() {
    if (submitBlockedReason) return;
    hapticMedium();
    setConfirmStep(true);
  }

  async function submitTrade() {
    if (!session || !quote || !selectedOptionId || submitBlockedReason) {
      return;
    }

    setTradeError(null);
    setTradeSubmitting(true);
    hapticMedium();

    try {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'submit_trade',
        'market_detail',
        {
          market_id: marketId,
          option_id: selectedOptionId,
          side,
          shares
        }
      );

      const slippageBuffer =
        side === 'buy'
          ? Math.max(5, Math.ceil(((quote.cost_points ?? 0) * 2) / 100))
          : Math.max(5, Math.ceil(((quote.proceeds_points ?? 0) * 2) / 100));

      const response = await api.executeTrade(session.accessToken, {
        optionId: selectedOptionId,
        side,
        shares,
        maxCostPoints: side === 'buy' ? (quote.cost_points ?? 0) + slippageBuffer : undefined,
        minProceedsPoints:
          side === 'sell' ? Math.max(0, (quote.proceeds_points ?? 0) - slippageBuffer) : undefined
      });

      hapticSuccess();

      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'api_result_trade',
        'market_detail',
        {
          status: 'success',
          trade_id: response.trade.id
        }
      );

      await loadDetail();
      setSheetOpen(false);
      setQuote(null);
      setConfirmStep(false);
    } catch (caught) {
      hapticErr();

      if (caught instanceof ApiError) {
        const message = mapErrorMessage(caught.code, caught.message);
        setTradeError(message);

        await trackEvent(
          api,
          {
            sessionId,
            authState: 'authenticated',
            userId: session.userId
          },
          session.accessToken,
          'api_result_trade',
          'market_detail',
          {
            status: 'error',
            error_code: caught.code
          }
        );

        if (caught.code === 'PHONE_NOT_VERIFIED') {
          router.push('/(auth)/phone');
        }
      } else {
        setTradeError('取引に失敗しました。');
      }
      setConfirmStep(false);
    } finally {
      setTradeSubmitting(false);
    }
  }

  async function handleBack() {
    if (session) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'navigation_market_back_home',
        'market_detail',
        { market_id: marketId }
      );
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/home');
  }

  async function handleRetryDetail() {
    if (session) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'tap_retry_market_detail',
        'market_detail',
        { market_id: marketId }
      );
    }
    await loadDetail();
  }

  async function handleRefresh() {
    if (session) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'tap_refresh_market_detail',
        'market_detail',
        { market_id: marketId }
      );
    }
    await loadDetail();
  }

  async function navigateHome(source: 'not_found' | 'error') {
    if (session) {
      await trackEvent(
        api,
        {
          sessionId,
          authState: 'authenticated',
          userId: session.userId
        },
        session.accessToken,
        'navigation_market_to_home',
        'market_detail',
        {
          market_id: marketId,
          source
        }
      );
    }
    router.replace('/(tabs)/home');
  }

  if (!session) {
    return null;
  }

  /* ─── Derived Display Values ─── */

  const catIcon = market ? getCategoryIcon(market.category) : { letter: '', bg: theme.colors.gray600 };
  const isClosed = market?.status === 'closed' || market?.status === 'resolved';
  const statusLabel = isClosed ? '終了' : '取引中';
  const statusColor = isClosed ? theme.colors.red : theme.colors.green;
  const drawHeight = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;

  const positionOption = market?.user_position
    ? market.options.find((o) => o.option_id === market.user_position?.option_id)
    : null;

  const selectedChipColor = optionChipColors[selectedOptionIndex % optionChipColors.length];

  /* ─── Chart Render Helpers ─── */

  function renderGridLines() {
    const positions = [
      { y: CHART_PAD.top, label: `${priceRange.max}%` },
      { y: CHART_PAD.top + drawHeight / 2, label: `${priceRange.mid}%` },
      { y: CHART_PAD.top + drawHeight, label: `${priceRange.min}%` },
    ];

    return positions.map((pos, i) => (
      <React.Fragment key={`grid-${i}`}>
        <View
          style={{
            position: 'absolute',
            left: CHART_PAD.left,
            right: CHART_PAD.right,
            top: pos.y,
            height: 1,
            backgroundColor: theme.colors.lineFaint,
          }}
        />
        <Text
          style={{
            position: 'absolute',
            left: 0,
            top: pos.y - 7,
            ...typography.captionSm,
            color: theme.colors.muted,
          }}
        >
          {pos.label}
        </Text>
      </React.Fragment>
    ));
  }

  function renderChartLines() {
    return lineCoords.map(({ optionId, coords, lastPrice }, optIdx) => {
      const isSelected = optionId === selectedOptionId;
      const chipColor = optionChipColors[optIdx % optionChipColors.length];
      const lineWidth = isSelected ? 2.5 : 1.5;
      const lineOpacity = isSelected ? 1 : 0.4;

      return (
        <React.Fragment key={`chartline-${optionId}`}>
          {coords.map((point, i) => {
            if (i === 0) return null;
            const prev = coords[i - 1];
            const dx = point.x - prev.x;
            const dy = point.y - prev.y;
            const length = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx) * (180 / Math.PI);
            const cx = (prev.x + point.x) / 2;
            const cy = (prev.y + point.y) / 2;

            return (
              <View
                key={`seg-${optionId}-${i}`}
                style={{
                  position: 'absolute',
                  width: length,
                  height: lineWidth,
                  backgroundColor: chipColor.text,
                  opacity: lineOpacity,
                  borderRadius: lineWidth / 2,
                  left: cx - length / 2,
                  top: cy - lineWidth / 2,
                  transform: [{ rotate: `${angle}deg` }],
                }}
              />
            );
          })}
          {isSelected && coords.length > 0 ? (
            <View
              style={{
                position: 'absolute',
                left: (coords[coords.length - 1]?.x ?? 0) - 20,
                top: (coords[coords.length - 1]?.y ?? 0) - 26,
                backgroundColor: theme.colors.brand,
                borderRadius: theme.radius.pill,
                paddingHorizontal: 8,
                paddingVertical: 3,
              }}
            >
              <Text style={{ ...typography.captionSm, color: theme.colors.onBrand, fontFamily: theme.fonts.mono }}>
                {lastPrice}%
              </Text>
            </View>
          ) : null}
        </React.Fragment>
      );
    });
  }

  /* ─── Render ─── */

  return (
    <View style={styles.outerContainer}>
      <AppSurface
        onRefresh={() => loadDetail()}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* ── 1. Compact Navigation Header ── */}
        <View style={styles.detailHeader}>
          <AnimatedPressable
            style={styles.backBtn}
            onPress={() => void handleBack()}
            testID="market-back-home"
            scaleValue={0.88}
            accessibilityLabel="戻る"
            accessibilityRole="button"
          >
            <Ionicons name="chevron-back" size={24} color={theme.colors.ink} />
          </AnimatedPressable>
          <View style={{ flex: 1 }} />
          <AnimatedPressable
            style={styles.headerIconBtn}
            onPress={() => Alert.alert('準備中', 'この機能は近日公開予定です。')}
            scaleValue={0.88}
            accessibilityLabel="共有"
            accessibilityRole="button"
          >
            <Ionicons name="share-outline" size={18} color={theme.colors.gray600} />
          </AnimatedPressable>
          <AnimatedPressable
            style={styles.headerIconBtn}
            onPress={() => void handleRefresh()}
            scaleValue={0.88}
            accessibilityLabel="更新"
            accessibilityRole="button"
          >
            <Ionicons name="refresh-outline" size={18} color={theme.colors.gray600} />
          </AnimatedPressable>
        </View>

        {loading ? <LoadingCards count={2} /> : null}

        {!loading && !error && notFound ? (
          <StatePanel
            title="マーケットが見つかりません"
            body="公開が終了したか、URLが無効です。ホームから別のマーケットを選んでください。"
            actionLabel="ホームへ"
            onAction={() => void navigateHome('not_found')}
            tone="error"
          />
        ) : null}

        {!loading && error ? (
          <>
            <StatePanel
              title="マーケット取得エラー"
              body={error}
              tone="error"
              actionLabel="再試行"
              onAction={() => void handleRetryDetail()}
            />
            <AnimatedPressable style={styles.errorHomeAction} onPress={() => void navigateHome('error')}>
              <Text style={styles.errorHomeActionLabel}>ホームへ戻る</Text>
            </AnimatedPressable>
          </>
        ) : null}

        {!loading && !error && !notFound && market ? (
          <>
            {/* ── 2. Hero Section ── */}
            <FadeInView>
              <View style={styles.heroSection}>
                <View style={styles.categoryPill}>
                  <View style={[styles.categoryDot, { backgroundColor: catIcon.bg }]}>
                    <Text style={styles.categoryDotLetter}>{catIcon.letter}</Text>
                  </View>
                  <Text style={styles.categoryLabelText}>{categoryLabel(market.category)}</Text>
                </View>

                <Text style={styles.heroTitle} numberOfLines={3}>{market.title}</Text>
                <Text style={styles.heroSource}>{market.source_label}</Text>

                <View style={styles.probabilityRow}>
                  <View>
                    <Text style={styles.probabilityValue}>
                      {leadingOption?.price_points_per_share ?? 0}
                      <Text style={styles.probabilitySuffix}>%</Text>
                    </Text>
                    <Text style={styles.probabilityLabel}>{leadingOption?.label ?? ''}</Text>
                  </View>
                  <View style={styles.statusIndicator}>
                    <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                    <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
                  </View>
                </View>
              </View>
            </FadeInView>

            {/* ── 3. Market Stats Bar ── */}
            <FadeInView delay={50}>
              <View style={styles.statsBar}>
                <View style={styles.statChip}>
                  <Ionicons name="time-outline" size={12} color={theme.colors.muted} />
                  <Text style={styles.statChipText}>締切: {formatJst(market.close_at)}</Text>
                </View>
                <View style={styles.statChip}>
                  <Ionicons name="calendar-outline" size={12} color={theme.colors.muted} />
                  <Text style={styles.statChipText}>判定: {formatJst(market.resolution_date)}</Text>
                </View>
                <View style={styles.statChip}>
                  <Ionicons name="pulse-outline" size={12} color={theme.colors.muted} />
                  <Text style={styles.statChipText}>{statusLabel}</Text>
                </View>
                {market.participants != null ? (
                  <View style={styles.statChip}>
                    <Ionicons name="people-outline" size={12} color={theme.colors.muted} />
                    <Text style={styles.statChipText}>{market.participants}人参加</Text>
                  </View>
                ) : null}
              </View>
            </FadeInView>

            {/* ── 4. User Position Banner ── */}
            {market.user_position && positionOption ? (
              <FadeInView delay={100}>
                <View style={styles.positionBanner}>
                  <Text style={styles.positionOverline}>あなたのポジション</Text>
                  <View style={styles.positionRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.positionLabel}>{positionOption.label}</Text>
                      <Text style={styles.positionShares}>{market.user_position.shares} 口保有</Text>
                    </View>
                    <Button
                      label="売却"
                      variant="outline"
                      size="sm"
                      onPress={() => void openSheet(market.user_position?.option_id ?? '', 'sell')}
                    />
                  </View>
                </View>
              </FadeInView>
            ) : null}

            {/* ── 5. Line Chart ── */}
            <FadeInView delay={150}>
              <View style={styles.chartContainer}>
                <View
                  style={styles.chartBox}
                  onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
                  accessibilityLabel="価格チャート"
                >
                  <Text style={styles.chartWatermark}>ミライヨソク</Text>
                  {chartData.length === 0 ? (
                    <View style={styles.chartEmptyWrap}>
                      <Text style={styles.chartEmpty}>履歴データはまだありません。</Text>
                    </View>
                  ) : (
                    <>
                      {renderGridLines()}
                      {chartWidth > 0 ? renderChartLines() : null}
                    </>
                  )}
                </View>

                <View style={styles.chartFilters}>
                  {ranges.map((key) => (
                    <AnimatedPressable
                      key={key}
                      scaleValue={0.92}
                      style={[styles.chartFilter, range === key ? styles.chartFilterActive : null]}
                      onPress={() => void loadHistory(key)}
                    >
                      <Text style={[styles.chartFilterText, range === key ? styles.chartFilterTextActive : null]}>
                        {key}
                      </Text>
                    </AnimatedPressable>
                  ))}
                </View>

                {market.options.length > 1 ? (
                  <View style={styles.legendRow}>
                    {market.options.map((option, idx) => {
                      const chipColor = optionChipColors[idx % optionChipColors.length];
                      return (
                        <View key={option.option_id} style={styles.legendItem}>
                          <View style={[styles.legendDot, { backgroundColor: chipColor.text }]} />
                          <Text style={styles.legendText}>{option.label}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </FadeInView>

            {/* ── 6. Option Cards ── */}
            <View style={styles.optionsSection}>
              {market.options.map((option, index) => {
                const isSelected = selectedOptionId === option.option_id;
                const chipColors = optionChipColors[index % optionChipColors.length];
                const trend = optionTrends[option.option_id];
                const hasPosition = market.user_position?.option_id === option.option_id;

                return (
                  <FadeInView key={option.option_id} delay={200 + index * 60}>
                    <AnimatedPressable
                      style={[
                        styles.optionCard,
                        isSelected ? styles.optionCardSelected : null,
                      ]}
                      scaleValue={0.985}
                      testID={`market-option-${option.option_id}`}
                      onPress={() => selectOption(option.option_id)}
                      accessibilityLabel={`${option.label}、${option.price_points_per_share}パーセント`}
                      accessibilityRole="button"
                    >
                      {/* Header: dot + label + percentage */}
                      <View style={styles.optionCardTop}>
                        <View style={[styles.optionDot, { backgroundColor: chipColors.text }]} />
                        <Text style={[styles.optionLabel, isSelected ? styles.optionLabelSelected : null]}>
                          {option.label}
                        </Text>
                        <Text style={[styles.optionPrice, { color: chipColors.text }]}>
                          {option.price_points_per_share}%
                        </Text>
                      </View>

                      {/* Probability bar */}
                      <View style={styles.optionBarTrack}>
                        <View
                          style={[
                            styles.optionBarFill,
                            {
                              width: `${option.price_points_per_share}%`,
                              backgroundColor: chipColors.text,
                              opacity: isSelected ? 1 : 0.4,
                            },
                          ]}
                        />
                      </View>

                      {trend && trend.direction !== 'flat' ? (
                        <View style={styles.optionTrendRow}>
                          <Ionicons
                            name={trend.direction === 'up' ? 'arrow-up' : 'arrow-down'}
                            size={13}
                            color={trend.direction === 'up' ? theme.colors.green : theme.colors.red}
                          />
                          <Text
                            style={[
                              styles.optionTrendText,
                              { color: trend.direction === 'up' ? theme.colors.green : theme.colors.red },
                            ]}
                          >
                            {trend.direction === 'up' ? '上昇' : '下落'} {trend.diff}pt
                          </Text>
                        </View>
                      ) : null}

                      {/* Actions */}
                      <View style={styles.optionActions}>
                        <View style={styles.optionActionBtn}>
                          <Button
                            label="予測する"
                            variant={isSelected ? 'primary' : 'secondary'}
                            size="sm"
                            fullWidth
                            onPress={() => void openSheet(option.option_id, 'buy')}
                            testID={`market-option-buy-${option.option_id}`}
                          />
                        </View>
                        {hasPosition ? (
                          <View style={styles.optionActionBtn}>
                            <Button
                              label="売却"
                              variant="outline"
                              size="sm"
                              fullWidth
                              onPress={() => void openSheet(option.option_id, 'sell')}
                            />
                          </View>
                        ) : null}
                      </View>
                    </AnimatedPressable>
                  </FadeInView>
                );
              })}
            </View>

            {/* ── 7. Rules / About Accordion ── */}
            <FadeInView delay={300}>
              <View style={styles.rulesContainer}>
                <AnimatedPressable
                  style={[styles.rulesRow, rulesExpanded ? styles.rulesRowExpanded : null]}
                  onPress={toggleRules}
                  scaleValue={0.985}
                  accessibilityLabel={`マーケットについてを${rulesExpanded ? '閉じる' : '開く'}`}
                  accessibilityRole="button"
                >
                  <View style={styles.rulesRowLeft}>
                    <Ionicons name="information-circle-outline" size={18} color={theme.colors.muted} />
                    <Text style={styles.rulesText}>マーケットについて</Text>
                  </View>
                  <Animated.View style={{ transform: [{ rotate: rulesChevronDeg }] }}>
                    <Ionicons name="chevron-forward" size={16} color={theme.colors.gray400} />
                  </Animated.View>
                </AnimatedPressable>
                {rulesExpanded ? (
                  <View style={styles.rulesContent}>
                    {market.description || market.resolution_criteria || market.resolution_source ? (
                      <>
                        {market.description ? (
                          <View style={styles.rulesSection}>
                            <Text style={styles.rulesSectionLabel}>概要</Text>
                            <Text style={styles.rulesSectionBody}>{market.description}</Text>
                          </View>
                        ) : null}
                        {market.resolution_criteria ? (
                          <View style={styles.rulesSection}>
                            <Text style={styles.rulesSectionLabel}>解決基準</Text>
                            <Text style={styles.rulesSectionBody}>{market.resolution_criteria}</Text>
                          </View>
                        ) : null}
                        {market.resolution_source ? (
                          <View style={styles.rulesSection}>
                            <Text style={styles.rulesSectionLabel}>データソース</Text>
                            <Text style={styles.rulesSectionBody}>{market.resolution_source}</Text>
                          </View>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.rulesEmptyText}>詳細情報はまだ登録されていません。</Text>
                    )}
                  </View>
                ) : null}
              </View>
            </FadeInView>
          </>
        ) : null}
      </AppSurface>

      {/* ── 8. Sticky Bottom Trade Bar ── */}
      {market && !loading ? (
        <View style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.stickyBarContent}>
            <View>
              <Text style={styles.stickyBarLabel}>{selectedOption?.label ?? ''}</Text>
              <Text style={styles.stickyBarPrice}>{selectedOption?.price_points_per_share ?? 0}%</Text>
            </View>
            <Button
              label="予測する"
              variant="primary"
              size="lg"
              onPress={() => void openSheet(selectedOptionId, 'buy')}
            />
          </View>
        </View>
      ) : null}

      {/* ── 9. Trade Modal ── */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.sheetOverlay}>
          <Pressable
            style={styles.sheetBackdrop}
            onPress={() => {
              void trackEvent(
                api,
                {
                  sessionId,
                  authState: 'authenticated',
                  userId: session.userId
                },
                session.accessToken,
                'tap_predict_close',
                'market_detail',
                { market_id: marketId }
              );
              setSheetOpen(false);
              setConfirmStep(false);
            }}
          />

          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />

            <View style={[styles.predictSelected, { backgroundColor: selectedChipColor.bg }]}>
              <View style={[styles.predictSelectedDot, { backgroundColor: selectedChipColor.text }]} />
              <Text style={[styles.predictSelectedLabel, { color: selectedChipColor.text }]}>
                {selectedOption?.label ?? ''} を選択中
              </Text>
            </View>

            {/* Buy/Sell toggle */}
            <View style={styles.sideToggle}>
              <AnimatedPressable
                scaleValue={0.94}
                style={[styles.sideBtn, side === 'buy' && styles.sideBtnBuyActive]}
                onPress={() => { hapticSelection(); animateLayout(); setSide('buy'); setConfirmStep(false); }}
                accessibilityRole="tab"
              >
                <Text style={[styles.sideBtnText, side === 'buy' && styles.sideBtnTextActive]}>購入</Text>
              </AnimatedPressable>
              <AnimatedPressable
                scaleValue={0.94}
                style={[styles.sideBtn, side === 'sell' && styles.sideBtnSellActive]}
                onPress={() => { hapticSelection(); animateLayout(); setSide('sell'); setConfirmStep(false); }}
                accessibilityRole="tab"
              >
                <Text style={[styles.sideBtnText, side === 'sell' && styles.sideBtnTextActive]}>売却</Text>
              </AnimatedPressable>
            </View>

            {!confirmStep ? (
              <>
                <Text style={styles.amountLabel}>コイン数を設定</Text>
                <View style={styles.amountControls}>
                  <AnimatedPressable
                    scaleValue={0.88}
                    style={[styles.amountBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                    onPress={() => { hapticSelection(); setShares((v) => Math.max(1, v - 1)); }}
                    disabled={tradeControlsDisabled}
                    testID="trade-share-minus"
                    accessibilityLabel="数量を減らす"
                    accessibilityRole="button"
                  >
                    <Text style={styles.amountBtnText}>-</Text>
                  </AnimatedPressable>
                  <Text style={styles.amountValue} accessibilityRole="adjustable">{shares}</Text>
                  <AnimatedPressable
                    scaleValue={0.88}
                    style={[styles.amountBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                    onPress={() => { hapticSelection(); setShares((v) => Math.min(maxSharesPerTrade, v + 1)); }}
                    disabled={tradeControlsDisabled}
                    testID="trade-share-plus"
                    accessibilityLabel="数量を増やす"
                    accessibilityRole="button"
                  >
                    <Text style={styles.amountBtnText}>+</Text>
                  </AnimatedPressable>
                </View>

                <View style={styles.quickBtns}>
                  <AnimatedPressable
                    scaleValue={0.93}
                    style={[styles.quickBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                    onPress={() => setShares((v) => Math.min(maxSharesPerTrade, v + 1))}
                    disabled={tradeControlsDisabled}
                    testID="trade-share-quick-1"
                  >
                    <Text style={styles.quickBtnText}>+1</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    scaleValue={0.93}
                    style={[styles.quickBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                    onPress={() => setShares((v) => Math.min(maxSharesPerTrade, v + 5))}
                    disabled={tradeControlsDisabled}
                    testID="trade-share-quick-5"
                  >
                    <Text style={styles.quickBtnText}>+5</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    scaleValue={0.93}
                    style={[styles.quickBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                    onPress={() => void handleMaxBuyShares()}
                    disabled={tradeControlsDisabled}
                    testID="trade-share-max"
                  >
                    <Text style={styles.quickBtnText}>最大</Text>
                  </AnimatedPressable>
                </View>

                <View style={styles.quoteBox}>
                  {quoteLoading ? (
                    <ShimmerView>
                      <View style={styles.shimmerBlock} />
                      <View style={[styles.shimmerBlock, { width: '60%' }]} />
                    </ShimmerView>
                  ) : null}
                  {!quoteLoading && quote ? (
                    <>
                      <View style={styles.quoteRow}>
                        <Text style={styles.quoteLabel}>見積り単価</Text>
                        <Text style={styles.quoteValue}>{quote.price_points_per_share} ポイント/口</Text>
                      </View>
                      {side === 'buy' ? (
                        <View style={styles.quoteRow}>
                          <Text style={styles.quoteLabel}>概算コスト</Text>
                          <Text style={styles.quoteValue}>{quote.cost_points ?? 0} ポイント</Text>
                        </View>
                      ) : (
                        <View style={styles.quoteRow}>
                          <Text style={styles.quoteLabel}>概算受取</Text>
                          <Text style={styles.quoteValue}>{quote.proceeds_points ?? 0} ポイント</Text>
                        </View>
                      )}
                    </>
                  ) : null}
                  {!quoteLoading && !quote ? <Text style={styles.quoteTextMuted}>見積り取得待ち</Text> : null}
                  {quoteError ? <Text style={styles.errorText}>{quoteError}</Text> : null}
                </View>

                {submitBlockedReason ? <Text style={styles.reasonText}>{submitBlockedReason}</Text> : null}
                {tradeError ? <Text style={styles.errorText}>{tradeError}</Text> : null}

                <Button
                  label="確認へ進む"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={Boolean(submitBlockedReason) || tradeSubmitting}
                  onPress={handleConfirmStep}
                  testID="trade-confirm-step"
                />
              </>
            ) : (
              <>
                <View style={styles.confirmBox}>
                  <View style={styles.confirmHeader}>
                    <Ionicons name="checkmark-circle-outline" size={24} color={theme.colors.brand} />
                    <Text style={styles.confirmTitle}>取引内容の確認</Text>
                  </View>
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabel}>選択肢</Text>
                    <Text style={styles.confirmValue}>{selectedOption?.label ?? ''}</Text>
                  </View>
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabel}>取引種別</Text>
                    <Text style={styles.confirmValue}>{side === 'buy' ? '購入' : '売却'}</Text>
                  </View>
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmLabel}>数量</Text>
                    <Text style={styles.confirmValue}>{shares} 口</Text>
                  </View>
                  {quote ? (
                    <View style={styles.confirmRow}>
                      <Text style={styles.confirmLabel}>{side === 'buy' ? '概算コスト' : '概算受取'}</Text>
                      <Text style={styles.confirmValue}>
                        {side === 'buy' ? (quote.cost_points ?? 0) : (quote.proceeds_points ?? 0)} ポイント
                      </Text>
                    </View>
                  ) : null}
                </View>

                {tradeError ? <Text style={styles.errorText}>{tradeError}</Text> : null}

                <Button
                  label={side === 'buy' ? '予測する' : '売却する'}
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={tradeSubmitting}
                  disabled={tradeSubmitting}
                  onPress={() => void submitTrade()}
                  testID="trade-submit"
                />

                <Button
                  label="戻って修正する"
                  variant="ghost"
                  size="md"
                  onPress={() => { animateLayout(); setConfirmStep(false); }}
                />
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  /* ─── Layout ─── */
  outerContainer: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },

  /* ─── Header ─── */
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  backBtn: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ─── Hero ─── */
  heroSection: {
    paddingVertical: 16,
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: theme.colors.gray100,
    borderRadius: theme.radius.pill,
  },
  categoryDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryDotLetter: {
    ...typography.captionSm,
    color: theme.colors.onBrand,
    fontWeight: '700',
  },
  categoryLabelText: {
    ...typography.captionLg,
    color: theme.colors.inkSecondary,
  },
  heroTitle: {
    ...typography.displaySm,
    color: theme.colors.ink,
  },
  heroSource: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  probabilityRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  probabilityValue: {
    ...typography.displayLg,
    color: theme.colors.brand,
    fontFamily: theme.fonts.mono,
  },
  probabilitySuffix: {
    ...typography.headingLg,
    color: theme.colors.brand,
  },
  probabilityLabel: {
    ...typography.bodySm,
    color: theme.colors.muted,
    marginTop: 2,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    ...typography.labelSm,
  },

  /* ─── Stats Bar ─── */
  statsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: theme.colors.gray100,
    borderRadius: theme.radius.sm,
  },
  statChipText: {
    ...typography.captionLg,
    color: theme.colors.inkSecondary,
  },

  /* ─── Position Banner ─── */
  positionBanner: {
    backgroundColor: theme.colors.brandLight,
    borderWidth: 1,
    borderColor: 'rgba(0, 122, 255, 0.2)',
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 16,
    gap: 8,
  },
  positionOverline: {
    ...typography.overline,
    color: theme.colors.brand,
    textTransform: 'uppercase',
  },
  positionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  positionLabel: {
    ...typography.labelLg,
    color: theme.colors.ink,
  },
  positionShares: {
    ...typography.captionLg,
    color: theme.colors.muted,
    marginTop: 2,
  },

  /* ─── Chart ─── */
  chartContainer: {
    backgroundColor: theme.colors.gray50,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 16,
  },
  chartBox: {
    width: '100%',
    height: CHART_HEIGHT,
    position: 'relative',
  },
  chartWatermark: {
    position: 'absolute',
    right: CHART_PAD.right,
    top: CHART_PAD.top + 8,
    ...typography.headingLg,
    color: theme.colors.gray300,
    opacity: 0.6,
  },
  chartEmptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chartEmpty: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  chartFilters: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    justifyContent: 'flex-end',
  },
  chartFilter: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: 'transparent',
  },
  chartFilterActive: {
    backgroundColor: theme.colors.brand,
  },
  chartFilterText: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  chartFilterTextActive: {
    color: theme.colors.onBrand,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    ...typography.captionLg,
    color: theme.colors.inkSecondary,
  },

  /* ─── Option Cards ─── */
  optionsSection: {
    paddingVertical: 8,
    gap: 10,
  },
  optionCard: {
    padding: 14,
    backgroundColor: theme.colors.bgElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.lineFaint,
    gap: 10,
    ...shadows.card,
  },
  optionCardSelected: {
    borderColor: theme.colors.brand,
    backgroundColor: theme.colors.brandLight,
  },
  optionCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  optionLabel: {
    ...typography.headingSm,
    color: theme.colors.ink,
    flex: 1,
  },
  optionLabelSelected: {
    color: theme.colors.brand,
  },
  optionPrice: {
    ...typography.headingLg,
    fontFamily: theme.fonts.mono,
  },
  optionBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.gray200,
    overflow: 'hidden',
  },
  optionBarFill: {
    height: 4,
    borderRadius: 2,
  },
  optionTrendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  optionTrendText: {
    ...typography.captionLg,
  },
  optionActions: {
    flexDirection: 'row',
    gap: 8,
  },
  optionActionBtn: {
    flex: 1,
  },

  /* ─── Rules Accordion ─── */
  rulesContainer: {
    backgroundColor: theme.colors.gray100,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    marginBottom: theme.spacing.md,
  },
  rulesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  rulesRowExpanded: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineFaint,
  },
  rulesRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  rulesText: {
    ...typography.labelMd,
    color: theme.colors.inkSecondary,
  },
  rulesContent: {
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
  },
  rulesSection: {
    gap: theme.spacing.xs,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.brand,
    paddingLeft: theme.spacing.md,
  },
  rulesSectionLabel: {
    ...typography.overline,
    color: theme.colors.muted,
  },
  rulesSectionBody: {
    ...typography.bodySm,
    color: theme.colors.ink,
  },
  rulesEmptyText: {
    ...typography.bodySm,
    color: theme.colors.muted,
    textAlign: 'center',
  },

  /* ─── Sticky Bar ─── */
  stickyBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.bgElevated,
    borderTopWidth: 1,
    borderTopColor: theme.colors.lineFaint,
    paddingTop: 12,
    paddingHorizontal: theme.spacing.lg,
    ...shadows.elevated,
  },
  stickyBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stickyBarLabel: {
    ...typography.labelMd,
    color: theme.colors.ink,
  },
  stickyBarPrice: {
    ...typography.headingMd,
    color: theme.colors.brand,
    fontFamily: theme.fonts.mono,
  },

  /* ─── Error ─── */
  errorHomeAction: {
    marginTop: -4,
    marginBottom: theme.spacing.sm,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: theme.colors.bgElevated,
  },
  errorHomeActionLabel: {
    color: theme.colors.brand,
    fontWeight: '500',
    fontSize: 13,
  },

  /* ─── Trade Sheet ─── */
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
  },
  sheet: {
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    backgroundColor: theme.colors.bgElevated,
    padding: 20,
    paddingBottom: 32,
    gap: 16,
    ...shadows.elevated,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.line,
  },
  predictSelected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: theme.radius.md,
  },
  predictSelectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  predictSelectedLabel: {
    ...typography.labelLg,
  },
  sideToggle: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: theme.colors.gray100,
    borderRadius: theme.radius.pill,
    padding: 4,
  },
  sideBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
  },
  sideBtnBuyActive: {
    backgroundColor: theme.colors.green,
  },
  sideBtnSellActive: {
    backgroundColor: theme.colors.red,
  },
  sideBtnText: {
    ...typography.labelMd,
    color: theme.colors.muted,
  },
  sideBtnTextActive: {
    color: theme.colors.onBrand,
  },
  amountLabel: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  amountControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  amountBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountBtnText: {
    fontSize: 24,
    color: theme.colors.gray600,
  },
  amountValue: {
    ...typography.displayLg,
    minWidth: 80,
    textAlign: 'center',
    color: theme.colors.ink,
  },
  quickBtns: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  quickBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.gray100,
  },
  quickBtnText: {
    ...typography.labelSm,
    color: theme.colors.gray600,
  },
  quoteBox: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.gray50,
    padding: theme.spacing.md,
    gap: 6,
  },
  quoteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  quoteLabel: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  quoteValue: {
    ...typography.captionLg,
    color: theme.colors.ink,
    fontWeight: '600',
    fontFamily: theme.fonts.mono,
  },
  quoteTextMuted: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  shimmerBlock: {
    height: 16,
    backgroundColor: theme.colors.gray200,
    borderRadius: 4,
    marginBottom: 8,
  },
  reasonText: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  errorText: {
    ...typography.captionLg,
    color: theme.colors.red,
    fontWeight: '500',
  },
  controlDisabled: {
    opacity: 0.4,
  },
  confirmBox: {
    backgroundColor: theme.colors.gray50,
    borderRadius: theme.radius.md,
    padding: 16,
    gap: 10,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  confirmTitle: {
    ...typography.labelLg,
    color: theme.colors.ink,
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  confirmLabel: {
    ...typography.captionLg,
    color: theme.colors.muted,
  },
  confirmValue: {
    ...typography.captionLg,
    color: theme.colors.ink,
    fontWeight: '600',
  },
});
