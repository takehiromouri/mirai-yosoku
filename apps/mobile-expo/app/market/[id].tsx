import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { mapErrorMessage } from '../../src/copy';
import { formatJst } from '../../src/format';
import { useSession } from '../../src/session';
import { theme, shadows } from '../../src/theme';
import type { MarketDetailResponse, MarketHistoryResponse, TradeQuoteResponse } from '../../src/types';
import { AnimatedPressable } from '../../src/animations';

const ranges = ['1D', '1W', '1M', 'all'] as const;

type RangeValue = (typeof ranges)[number];

function RefreshIconSmall() {
  return (
    <View style={iconStyles.refreshWrap}>
      <View style={iconStyles.refreshArc} />
    </View>
  );
}

export default function MarketDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const { api, me, refreshMe, session, sessionId } = useSession();

  const marketId = params.id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [market, setMarket] = useState<MarketDetailResponse | null>(null);
  const [history, setHistory] = useState<MarketHistoryResponse | null>(null);
  const [range, setRange] = useState<RangeValue>('1W');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [shares, setShares] = useState(5);
  const [quote, setQuote] = useState<TradeQuoteResponse['quote'] | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [tradeSubmitting, setTradeSubmitting] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);

  const maxSharesPerTrade = 20;

  useEffect(() => {
    if (!session) {
      router.replace('/(auth)/sign-in');
    }
  }, [router, session]);

  async function loadDetail(activeRange = range) {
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
  }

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
  }, [api, marketId, session, sessionId]);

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

  const selectedOption = useMemo(
    () => market?.options.find((option) => option.option_id === selectedOptionId) ?? null,
    [market, selectedOptionId]
  );

  const chartRows = useMemo(() => {
    if (!history || !selectedOptionId) {
      return [];
    }

    return history.points
      .slice(-14)
      .map((point) => point.options.find((option) => option.option_id === selectedOptionId)?.price_points_per_share ?? 0);
  }, [history, selectedOptionId]);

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

  async function openSheet(optionId: string) {
    if (!session) {
      return;
    }

    setSelectedOptionId(optionId);
    setQuote(null);
    setQuoteError(null);
    setTradeError(null);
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

    for (let candidate = maxSharesPerTrade; candidate >= 1; candidate -= 1) {
      try {
        const response = await api.quoteTrade(session.accessToken, selectedOptionId, 'buy', candidate);
        const cost = response.quote.cost_points ?? Number.MAX_SAFE_INTEGER;
        if (cost <= balance) {
          setShares(candidate);
          setQuote(response.quote);
          return;
        }
      } catch {
        continue;
      }
    }

    setShares(1);
  }

  async function submitTrade() {
    if (!session || !quote || !selectedOptionId || submitBlockedReason) {
      return;
    }

    setTradeError(null);
    setTradeSubmitting(true);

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
    } catch (caught) {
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

  return (
    <AppSurface>
      <View style={styles.detailHeader}>
        <AnimatedPressable style={styles.backBtn} onPress={() => void handleBack()} testID="market-back-home" scaleValue={0.88}>
          <Text style={styles.backBtnText}>‹</Text>
        </AnimatedPressable>
        <View style={styles.detailTitleArea}>
          <Text style={styles.detailTitle} numberOfLines={1}>{market?.title ?? ''}</Text>
          <Text style={styles.detailPublisher}>{market?.source_label ?? ''}</Text>
        </View>
        <AnimatedPressable style={styles.refreshBtn} onPress={() => void handleRefresh()} scaleValue={0.88}>
          <RefreshIconSmall />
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
          <View style={styles.optionsSection}>
            {market.options.map((option) => (
              <AnimatedPressable
                key={option.option_id}
                style={styles.optionRow}
                testID={`market-option-${option.option_id}`}
                onPress={() => openSheet(option.option_id)}
              >
                <View style={[styles.optionDot, selectedOptionId === option.option_id ? styles.optionDotActive : null]} />
                <Text style={styles.optionLabel}>{option.label}</Text>
                <Text style={[styles.optionPct, selectedOptionId === option.option_id ? styles.optionPctActive : null]}>
                  {option.price_points_per_share}%
                </Text>
              </AnimatedPressable>
            ))}
          </View>

          <View style={styles.chartArea}>
            <View style={styles.chartPlaceholder}>
              {chartRows.length === 0 ? (
                <Text style={styles.chartEmpty}>履歴データはまだありません。</Text>
              ) : (
                <View style={styles.chartBars}>
                  {chartRows.map((value, index) => (
                    <View key={`bar-${index}`} style={styles.barRail}>
                      <View style={[styles.barFill, { height: `${Math.max(8, value)}%` }]} />
                    </View>
                  ))}
                </View>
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
          </View>

          <AnimatedPressable style={styles.rulesRow}>
            <Text style={styles.rulesText}>ルール・解決基準</Text>
            <Text style={styles.rulesArrow}>›</Text>
          </AnimatedPressable>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>締切</Text>
              <Text style={styles.metaValue}>{formatJst(market.close_at)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>判定</Text>
              <Text style={styles.metaValue}>{formatJst(market.resolution_date)}</Text>
            </View>
          </View>
        </>
      ) : null}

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
            }}
          />

          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />

            <View style={styles.predictSelected}>
              <View style={styles.predictSelectedDot} />
              <Text style={styles.predictSelectedLabel}>
                {selectedOption?.label ?? ''} を選択中
              </Text>
            </View>

            <Text style={styles.amountLabel}>コイン数を設定</Text>
            <View style={styles.amountControls}>
              <AnimatedPressable
                scaleValue={0.88}
                style={[styles.amountBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                onPress={() => setShares((v) => Math.max(1, v - 1))}
                disabled={tradeControlsDisabled}
                testID="trade-share-minus"
              >
                <Text style={styles.amountBtnText}>-</Text>
              </AnimatedPressable>
              <Text style={styles.amountValue}>{shares}</Text>
              <AnimatedPressable
                scaleValue={0.88}
                style={[styles.amountBtn, tradeControlsDisabled ? styles.controlDisabled : null]}
                onPress={() => setShares((v) => Math.min(maxSharesPerTrade, v + 1))}
                disabled={tradeControlsDisabled}
                testID="trade-share-plus"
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
              {quoteLoading ? <ActivityIndicator color={theme.colors.blue} /> : null}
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

            <AnimatedPressable
              onPress={() => void submitTrade()}
              disabled={Boolean(submitBlockedReason) || tradeSubmitting}
              testID="trade-submit"
            >
              <LinearGradient
                colors={submitBlockedReason ? ['#ccc', '#bbb'] : [theme.colors.blue, theme.colors.blueDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.submitBtn}
              >
                {tradeSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitBtnText}>予想する</Text>
                )}
              </LinearGradient>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
    </AppSurface>
  );
}

const iconStyles = StyleSheet.create({
  refreshWrap: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  refreshArc: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#757575',
    borderRightColor: 'transparent'
  }
});

const styles = StyleSheet.create({
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0'
  },
  backBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4
  },
  backBtnText: {
    fontSize: 28,
    color: '#333'
  },
  detailTitleArea: {
    flex: 1,
    paddingHorizontal: 12
  },
  detailTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.ink
  },
  detailPublisher: {
    fontSize: 12,
    color: '#999'
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.gray100,
    alignItems: 'center',
    justifyContent: 'center'
  },
  errorHomeAction: {
    marginTop: -4,
    marginBottom: theme.spacing.sm,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: '#fff'
  },
  errorHomeActionLabel: {
    color: theme.colors.blue,
    fontWeight: '500',
    fontSize: 13
  },
  optionsSection: {
    paddingVertical: 16
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0'
  },
  optionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E0E0E0',
    marginRight: 12
  },
  optionDotActive: {
    backgroundColor: theme.colors.blue
  },
  optionLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.ink
  },
  optionPct: {
    fontSize: 18,
    fontWeight: '700',
    color: '#999'
  },
  optionPctActive: {
    color: theme.colors.blue
  },
  chartArea: {
    padding: 16,
    backgroundColor: theme.colors.gray50,
    borderRadius: 12,
    marginBottom: 12
  },
  chartPlaceholder: {
    width: '100%',
    height: 160,
    borderRadius: 8,
    backgroundColor: 'rgba(0,122,255,0.03)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  chartEmpty: {
    color: theme.colors.muted,
    fontSize: 12
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 120,
    width: '100%',
    paddingHorizontal: 8
  },
  barRail: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end'
  },
  barFill: {
    width: '100%',
    backgroundColor: theme.colors.blue,
    borderRadius: 3,
    minHeight: 6
  },
  chartFilters: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    justifyContent: 'flex-end'
  },
  chartFilter: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#eee'
  },
  chartFilterActive: {
    backgroundColor: theme.colors.blue,
    borderColor: theme.colors.blue
  },
  chartFilterText: {
    fontSize: 12,
    color: '#999'
  },
  chartFilterTextActive: {
    color: '#fff'
  },
  rulesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 12,
    backgroundColor: theme.colors.gray100,
    borderRadius: 12
  },
  rulesText: {
    fontSize: 14,
    color: '#555',
    fontWeight: '500'
  },
  rulesArrow: {
    fontSize: 14,
    color: '#ccc'
  },
  metaGrid: {
    flexDirection: 'row',
    gap: theme.spacing.lg,
    marginBottom: theme.spacing.lg
  },
  metaItem: {},
  metaLabel: {
    color: theme.colors.muted,
    fontSize: 11,
    marginBottom: 2
  },
  metaValue: {
    color: theme.colors.ink,
    fontSize: 12,
    fontWeight: '500',
    fontFamily: theme.fonts.mono
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end'
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.15)'
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: '#fff',
    padding: 20,
    paddingBottom: 32,
    gap: 16,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E0E0E0'
  },
  predictSelected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    backgroundColor: theme.colors.blueLight,
    borderRadius: 12
  },
  predictSelectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.blue
  },
  predictSelectedLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.blue
  },
  amountLabel: {
    fontSize: 13,
    color: '#999'
  },
  amountControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  amountBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.gray100,
    alignItems: 'center',
    justifyContent: 'center'
  },
  amountBtnText: {
    fontSize: 24,
    color: '#666'
  },
  amountValue: {
    fontSize: 32,
    fontWeight: '700',
    minWidth: 80,
    textAlign: 'center',
    color: theme.colors.ink
  },
  quickBtns: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8
  },
  quickBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.gray100
  },
  quickBtnText: {
    fontSize: 13,
    color: '#666'
  },
  quoteBox: {
    borderRadius: 12,
    backgroundColor: theme.colors.gray50,
    padding: theme.spacing.md,
    gap: 6
  },
  quoteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  quoteLabel: {
    color: theme.colors.muted,
    fontSize: 12
  },
  quoteValue: {
    color: theme.colors.ink,
    fontWeight: '600',
    fontSize: 12,
    fontFamily: theme.fonts.mono
  },
  quoteTextMuted: {
    color: theme.colors.muted,
    fontSize: 12
  },
  reasonText: {
    color: theme.colors.muted,
    fontSize: 12
  },
  errorText: {
    color: theme.colors.red,
    fontWeight: '500',
    fontSize: 12
  },
  controlDisabled: {
    opacity: 0.4
  },
  submitBtn: {
    width: '100%',
    paddingVertical: 18,
    borderRadius: 30,
    alignItems: 'center'
  },
  submitBtnText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600'
  }
});
