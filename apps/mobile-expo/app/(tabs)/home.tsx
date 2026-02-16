import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../../src/api';
import { trackEvent } from '../../src/analytics';
import { AppSurface } from '../../src/components/AppSurface';
import { LoadingCards } from '../../src/components/LoadingCards';
import { StatePanel } from '../../src/components/StatePanel';
import { formatJst } from '../../src/format';
import { usePolling } from '../../src/hooks/usePolling';
import { mapErrorMessage } from '../../src/copy';
import { WalletHeader } from '../../src/components/WalletHeader';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';
import { hapticLight, hapticSelection } from '../../src/haptics';
import type { MarketListItem } from '../../src/types';
import { AnimatedPressable, FadeInView, animateLayout } from '../../src/animations';

const sortChoices = [
  { value: 'recommended', label: 'おすすめ順' },
  { value: 'closing_soon', label: '締切順' },
  { value: 'most_participants', label: '参加数' },
  { value: 'newest', label: '新着' }
] as const;

type SortValue = (typeof sortChoices)[number]['value'];

const CATEGORY_LABELS: Record<string, string> = {
  all: 'すべて',
  top: 'トップ',
  sports: 'スポーツ',
  politics: '政治',
  economy: '経済',
  culture: '文化',
  weather: '天気',
  climate: '気候'
};

const OPTION_ACCENTS = [
  { bg: 'rgba(52, 199, 89, 0.1)', accent: theme.colors.green },
  { bg: 'rgba(0, 122, 255, 0.1)', accent: theme.colors.brand },
  { bg: 'rgba(255, 149, 0, 0.1)', accent: theme.colors.orange },
  { bg: 'rgba(175, 82, 222, 0.1)', accent: theme.colors.purpleLight },
];

function categoryLabel(category: string) {
  return CATEGORY_LABELS[category] ?? category;
}

function getOptionAccent(index: number) {
  return OPTION_ACCENTS[index % OPTION_ACCENTS.length];
}

function LiveBadge() {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.3, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, []);

  return (
    <View style={styles.liveBadge}>
      <Animated.View style={[styles.liveDot, { opacity: pulse }]} />
      <Text style={styles.liveText}>LIVE</Text>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { api, me, refreshMe, session, sessionId } = useSession();
  const [sort, setSort] = useState<SortValue>('recommended');
  const [category, setCategory] = useState('all');
  const [markets, setMarkets] = useState<MarketListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortModalOpen, setSortModalOpen] = useState(false);
  const [allCategories, setAllCategories] = useState<string[]>(['all']);

  const fade = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);

  const loadHome = useCallback(async () => {
    if (!session) {
      return;
    }

    try {
      setError(null);
      const [marketResponse] = await Promise.all([
        api.listMarkets(session.accessToken, category, sort),
        refreshMe()
      ]);
      setMarkets(marketResponse.items);
      if (category === 'all') {
        setAllCategories(['all', ...new Set(marketResponse.items.map((m: MarketListItem) => m.category))]);
      }
      Animated.timing(fade, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true
      }).start();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(mapErrorMessage(caught.code, caught.message));
      } else {
        setError('フィードの取得に失敗しました。');
      }
    } finally {
      setLoading(false);
    }
  }, [api, category, fade, refreshMe, session, sort]);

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
        'screen_view_home',
        'home'
      );
    }, [api, session, sessionId])
  );

  useEffect(() => {
    setLoading(true);
    fade.setValue(0);
    void loadHome();
  }, [fade, loadHome]);

  usePolling(() => {
    void loadHome();
  }, 15000, Boolean(session));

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
        'tap_retry_home_feed',
        'home'
      );
    }
    void loadHome();
  }

  function openSortPicker() {
    hapticLight();
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [...sortChoices.map((c) => c.label), 'キャンセル'],
          cancelButtonIndex: sortChoices.length,
        },
        (buttonIndex) => {
          if (buttonIndex < sortChoices.length) {
            const choice = sortChoices[buttonIndex];
            animateLayout();
            setSort(choice.value);
          }
        }
      );
    } else {
      setSortModalOpen(true);
    }
  }

  function selectSort(value: SortValue) {
    animateLayout();
    setSort(value);
    setSortModalOpen(false);
  }

  if (!session) {
    return null;
  }

  return (
    <AppSurface onRefresh={loadHome} scrollRef={scrollRef}>
      <WalletHeader
        points={me?.balances.points ?? null}
        onNotification={() => { hapticSelection(); router.push('/notifications'); }}
        notificationCount={3}
      />

      {/* Category pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRowContent}
        style={styles.categoryRow}
      >
        {allCategories.map((item) => (
          <AnimatedPressable
            key={item}
            scaleValue={0.94}
            style={[styles.categoryPill, category === item && styles.categoryPillActive]}
            accessibilityRole="tab"
            accessibilityLabel={categoryLabel(item)}
            onPress={() => {
              hapticSelection();
              animateLayout();
              setCategory(item);
              trackEvent(
                api,
                { sessionId, authState: 'authenticated', userId: session.userId },
                session.accessToken,
                'navigation_filter_change',
                'home',
                { category: item }
              );
            }}
          >
            <Text style={[styles.categoryPillText, category === item && styles.categoryPillTextActive]}>
              {categoryLabel(item)}
            </Text>
          </AnimatedPressable>
        ))}
      </ScrollView>

      <View style={styles.divider} />

      {loading ? <LoadingCards count={3} /> : null}

      {!loading && error ? (
        <StatePanel title="読み込み失敗" body={error} tone="error" actionLabel="再試行" onAction={handleRetry} />
      ) : null}

      {!loading && !error && markets.length === 0 ? (
        <StatePanel title="マーケットがありません" body="公開中マーケットはありません。カテゴリか並び順を変更して再読み込みしてください。" />
      ) : null}

      {!loading && !error && markets.length > 0 ? (
        <Animated.View style={{ opacity: fade }}>
          {/* Feed header */}
          <View style={styles.feedHeader}>
            <Text style={styles.feedCount}>{markets.length}件のマーケット</Text>
            <AnimatedPressable
              style={styles.sortBtn}
              onPress={openSortPicker}
              accessibilityLabel="並び順を変更"
              accessibilityRole="button"
            >
              <Text style={styles.sortBtnText}>
                {sortChoices.find((c) => c.value === sort)?.label ?? 'おすすめ順'}
              </Text>
              <Ionicons name="chevron-down" size={14} color={theme.colors.muted} />
            </AnimatedPressable>
          </View>

          {/* Market cards */}
          {markets.map((market, index) => {
            return (
              <FadeInView key={`fade-${market.id}`} delay={index * 50}>
                <AnimatedPressable
                  scaleValue={0.985}
                  style={styles.marketCard}
                  testID={`home-market-${index}`}
                  onPress={() => {
                    trackEvent(
                      api,
                      { sessionId, authState: 'authenticated', userId: session.userId },
                      session.accessToken,
                      'tap_market_card',
                      'home',
                      { market_id: market.id }
                    );
                    router.push(`/market/${market.id}`);
                  }}
                >
                  {/* Card header */}
                  <View style={styles.cardHeader}>
                    {market.status === 'trading' && <LiveBadge />}
                    <Text style={styles.cardTitle} numberOfLines={2}>{market.title}</Text>
                  </View>

                  {/* Option probability buttons */}
                  <View style={styles.optionGrid}>
                    {market.options.slice(0, 4).map((option, optIdx) => {
                      const accent = getOptionAccent(optIdx);
                      return (
                        <View
                          key={option.option_id}
                          style={[styles.optionBtn, { backgroundColor: accent.bg }]}
                        >
                          <Text style={styles.optionBtnLabel} numberOfLines={1}>
                            {option.label}
                          </Text>
                          <Text style={[styles.optionBtnPercent, { color: accent.accent }]}>
                            {option.price_points_per_share}%
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {/* Card metadata */}
                  <View style={styles.cardMeta}>
                    <Text style={styles.metaVolume}>{market.participants.toLocaleString()}人参加</Text>
                    <View style={styles.metaSpacer} />
                    <Text style={styles.metaDeadline}>{formatJst(market.close_at)}</Text>
                  </View>
                </AnimatedPressable>
              </FadeInView>
            );
          })}
        </Animated.View>
      ) : null}

      {/* Android sort picker modal */}
      <Modal visible={sortModalOpen} transparent animationType="fade" onRequestClose={() => setSortModalOpen(false)}>
        <Pressable style={styles.sortModalBackdrop} onPress={() => setSortModalOpen(false)}>
          <View style={styles.sortModalSheet}>
            <Text style={styles.sortModalTitle}>並び順</Text>
            {sortChoices.map((choice) => (
              <AnimatedPressable
                key={choice.value}
                style={[styles.sortModalItem, sort === choice.value && styles.sortModalItemActive]}
                onPress={() => selectSort(choice.value)}
              >
                <Text style={[styles.sortModalItemText, sort === choice.value && styles.sortModalItemTextActive]}>
                  {choice.label}
                </Text>
              </AnimatedPressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  /* ─── Category Pills ─── */
  categoryRow: {
    marginBottom: 12,
  },
  categoryRowContent: {
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.bgSecondary,
  },
  categoryPillActive: {
    backgroundColor: theme.colors.brand,
  },
  categoryPillText: {
    ...theme.typography.labelMd,
    color: theme.colors.inkSecondary,
  },
  categoryPillTextActive: {
    color: theme.colors.onBrand,
  },

  /* ─── Divider ─── */
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.lineFaint,
    marginBottom: 12,
  },

  /* ─── Feed Header ─── */
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingTop: 4,
  },
  feedCount: {
    ...theme.typography.captionLg,
    color: theme.colors.muted,
  },

  /* ─── Sort Button ─── */
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.bgSecondary,
  },
  sortBtnText: {
    ...theme.typography.captionLg,
    color: theme.colors.inkSecondary,
  },

  /* ─── Market Card ─── */
  marketCard: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.line,
  },

  /* ─── Card Header ─── */
  cardHeader: {
    gap: 4,
    marginBottom: 14,
  },
  cardTitle: {
    ...theme.typography.labelLg,
    color: theme.colors.ink,
  },

  /* ─── LIVE Badge ─── */
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.green,
  },
  liveText: {
    ...theme.typography.overline,
    color: theme.colors.green,
  },

  /* ─── Option Grid ─── */
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  optionBtn: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
  },
  optionBtnLabel: {
    ...theme.typography.labelSm,
    color: theme.colors.ink,
    flex: 1,
    marginRight: 8,
  },
  optionBtnPercent: {
    ...theme.typography.labelMd,
  },

  /* ─── Card Metadata ─── */
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaVolume: {
    ...theme.typography.captionLg,
    color: theme.colors.inkSecondary,
    fontWeight: '600',
  },
  metaSpacer: {
    flex: 1,
  },
  metaDeadline: {
    ...theme.typography.captionLg,
    color: theme.colors.muted,
  },

  /* ─── Sort Modal (Android) ─── */
  sortModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'flex-end',
  },
  sortModalSheet: {
    backgroundColor: theme.colors.bgElevated,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    padding: 20,
    paddingBottom: 40,
  },
  sortModalTitle: {
    ...theme.typography.headingSm,
    color: theme.colors.ink,
    marginBottom: 16,
    textAlign: 'center',
  },
  sortModalItem: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: theme.radius.sm,
  },
  sortModalItemActive: {
    backgroundColor: theme.colors.brandLight,
  },
  sortModalItemText: {
    ...theme.typography.bodyMd,
    color: theme.colors.ink,
  },
  sortModalItemTextActive: {
    color: theme.colors.brand,
    fontWeight: '600',
  },
});
