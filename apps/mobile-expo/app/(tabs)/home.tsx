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
import { LinearGradient } from 'expo-linear-gradient';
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
import { theme, shadows } from '../../src/theme';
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

const CHIP_COLORS = [
  { bg: theme.colors.chipBlue, border: theme.colors.chipBlueBorder, text: theme.colors.chipBlueText },
  { bg: theme.colors.chipPink, border: theme.colors.chipPinkBorder, text: theme.colors.chipPinkText },
  { bg: theme.colors.chipGreen, border: theme.colors.chipGreenBorder, text: theme.colors.chipGreenText },
  { bg: theme.colors.chipOrange, border: theme.colors.chipOrangeBorder, text: theme.colors.chipOrangeText },
  { bg: theme.colors.chipPurple, border: theme.colors.chipPurpleBorder, text: theme.colors.chipPurpleText }
];

const CATEGORY_ICONS: Record<string, { letter: string; bg: string }> = {
  'トップ': { letter: 'ト', bg: '#607D8B' },
  'スポーツ': { letter: 'ス', bg: '#4CAF50' },
  '政治': { letter: '政', bg: '#9C27B0' },
  '経済': { letter: '経', bg: '#2196F3' },
  '文化': { letter: '文', bg: '#FF9800' },
  '天気': { letter: '天', bg: '#00ACC1' },
  '気候': { letter: '気', bg: '#546E7A' }
};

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

function categoryLabel(category: string) {
  return CATEGORY_LABELS[category] ?? category;
}

function getCategoryIcon(category: string) {
  const normalized = categoryLabel(category);
  return CATEGORY_ICONS[normalized] ?? { letter: normalized.charAt(0), bg: theme.colors.gray600 };
}

function getChipColor(index: number) {
  return CHIP_COLORS[index % CHIP_COLORS.length];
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

  const fade = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);

  const categories = useMemo(() => {
    const values = ['all', ...new Set(markets.map((market) => market.category))];
    return values;
  }, [markets]);

  async function loadHome() {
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
        'screen_view_home',
        'home'
      );
    }, [api, session, sessionId])
  );

  useEffect(() => {
    setLoading(true);
    fade.setValue(0);
    void loadHome();
  }, [category, sort]);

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
        'tap_refresh_home',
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

  const heroMarket = markets[0] ?? null;

  return (
    <AppSurface onRefresh={loadHome} scrollRef={scrollRef}>
      <WalletHeader
        points={me?.balances.points ?? null}
        onRefresh={handleRefresh}
        onNotification={() => {}}
        onSearch={() => {}}
        onHelp={() => {}}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryTabs}>
        {categories.map((item) => (
          <AnimatedPressable
            key={item}
            scaleValue={0.94}
            style={[styles.catTab, category === item ? styles.catTabActive : null]}
            accessibilityRole="tab"
            accessibilityLabel={categoryLabel(item)}
            onPress={() => {
              hapticSelection();
              animateLayout();
              setCategory(item);
              trackEvent(
                api,
                {
                  sessionId,
                  authState: 'authenticated',
                  userId: session.userId
                },
                session.accessToken,
                'navigation_filter_change',
                'home',
                { category: item }
              );
            }}
          >
            <Text style={[styles.catTabText, category === item ? styles.catTabTextActive : null]}>
              {categoryLabel(item)}
            </Text>
            {category === item ? <View style={styles.catTabIndicator} /> : null}
          </AnimatedPressable>
        ))}
      </ScrollView>

      {loading ? <LoadingCards count={3} /> : null}

      {!loading && error ? <StatePanel title="読み込み失敗" body={error} tone="error" actionLabel="再試行" onAction={handleRetry} /> : null}

      {!loading && !error && markets.length === 0 ? (
        <StatePanel title="マーケットがありません" body="公開中マーケットはありません。カテゴリか並び順を変更して再読み込みしてください。" />
      ) : null}

      {!loading && !error ? (
        <Animated.View style={{ opacity: fade }}>
          {heroMarket ? (
            <AnimatedPressable
              onPress={() => {
                trackEvent(api, { sessionId, authState: 'authenticated', userId: session.userId }, session.accessToken, 'tap_market_card', 'home', { market_id: heroMarket.id });
                router.push(`/market/${heroMarket.id}`);
              }}
            >
              <LinearGradient
                colors={['rgba(20,20,40,0.85)', 'rgba(30,30,60,0.9)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroCarousel}
              >
                <Text style={styles.heroTitle}>{heroMarket.title}</Text>
                <View style={styles.heroBar}>
                  <View style={styles.heroBarLabel}>
                    <Text style={styles.heroBarLabelText}>
                      {heroMarket.options[0]?.label} {heroMarket.options[0]?.price_points_per_share}%
                    </Text>
                  </View>
                  <View style={styles.heroBarFill}>
                    <View style={[styles.heroBarFillInner, { width: `${heroMarket.options[0]?.price_points_per_share ?? 50}%` }]} />
                  </View>
                </View>
                <View style={styles.heroMeta}>
                  <Text style={styles.heroMetaText}>{heroMarket.participants}人参加</Text>
                  <Text style={styles.heroMetaDivider}>|</Text>
                  <Text style={styles.heroMetaText}>{heroMarket.comments_count}件</Text>
                  <Text style={styles.heroMetaDivider}>|</Text>
                  <Text style={styles.heroMetaText}>{formatJst(heroMarket.close_at)}</Text>
                </View>
                <LinearGradient
                  colors={[theme.colors.brand, theme.colors.brandDark]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.heroPredictBtn}
                >
                  <Text style={styles.heroPredictBtnText}>予想する</Text>
                </LinearGradient>
              </LinearGradient>
            </AnimatedPressable>
          ) : null}

          <View style={styles.sortRow}>
            <AnimatedPressable
              style={styles.sortBtn}
              onPress={openSortPicker}
              accessibilityLabel="並び順を変更"
              accessibilityRole="button"
            >
              <Text style={styles.sortBtnText}>
                {sortChoices.find((c) => c.value === sort)?.label ?? 'おすすめ順'}
              </Text>
              <View style={styles.sortChevron} />
            </AnimatedPressable>
          </View>

          {markets.slice(heroMarket ? 1 : 0).map((market, index) => {
            const catIcon = getCategoryIcon(market.category);
            return (
              <FadeInView key={`fade-${market.id}`} delay={index * 50}>
              <AnimatedPressable
                key={market.id}
                scaleValue={0.985}
                style={styles.feedCard}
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
                <View style={styles.feedCardHeader}>
                  <View style={[styles.feedCardIcon, { backgroundColor: catIcon.bg + '18' }]}>
                    <Text style={[styles.feedCardIconText, { color: catIcon.bg }]}>{catIcon.letter}</Text>
                  </View>
                  <Text style={styles.feedCardTitle} numberOfLines={2}>{market.title}</Text>
                  <View style={styles.feedCardGauge}>
                    <Text style={styles.gaugeText}>{market.options[0]?.price_points_per_share ?? '-'}%</Text>
                    <Text style={styles.gaugeLabel}>{market.options[0]?.label ?? ''}</Text>
                  </View>
                </View>

                <View style={styles.optionChips}>
                  {market.options.slice(0, 4).map((option, optIdx) => {
                    const color = getChipColor(optIdx);
                    return (
                      <View
                        key={option.option_id}
                        style={[styles.optionChip, { backgroundColor: color.bg, borderColor: color.border }]}
                      >
                        <Text style={[styles.optionChipText, { color: color.text }]} numberOfLines={1}>
                          {option.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                <View style={styles.feedMeta}>
                  <Text style={styles.feedMetaText}>{market.participants}人参加</Text>
                  <View style={styles.metaDot} />
                  <Text style={styles.feedMetaText}>{market.comments_count}件</Text>
                  <View style={styles.metaDot} />
                  <Text style={styles.feedMetaText}>{formatJst(market.close_at)}</Text>
                  <View style={styles.feedSource}>
                    <View style={styles.feedSourceAvatar} />
                    <Text style={styles.feedMetaText}>{market.source_label}</Text>
                  </View>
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
  categoryTabs: {
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.lineFaint
  },
  catTab: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    position: 'relative'
  },
  catTabActive: {},
  catTabText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.colors.gray400
  },
  catTabTextActive: {
    color: theme.colors.brand,
    fontWeight: '700'
  },
  catTabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 16,
    right: 16,
    height: 3,
    backgroundColor: theme.colors.brand,
    borderRadius: 2
  },
  heroCarousel: {
    marginVertical: 12,
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    padding: 20,
    minHeight: 180,
    justifyContent: 'flex-end'
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.onBrand,
    marginBottom: 8,
    lineHeight: 25
  },
  heroBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12
  },
  heroBarLabel: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 4
  },
  heroBarLabelText: {
    fontSize: 11,
    color: theme.colors.onBrand
  },
  heroBarFill: {
    flex: 1,
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 3,
    overflow: 'hidden'
  },
  heroBarFillInner: {
    height: '100%',
    backgroundColor: theme.colors.brand,
    borderRadius: 3
  },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12
  },
  heroMetaText: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.7)'
  },
  heroMetaDivider: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)'
  },
  heroPredictBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: theme.radius.pill
  },
  heroPredictBtnText: {
    color: theme.colors.onBrand,
    fontSize: 14,
    fontWeight: '600'
  },
  sortRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingVertical: 8
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: theme.colors.gray100,
    borderRadius: theme.radius.sm
  },
  sortBtnText: {
    fontSize: 12,
    color: theme.colors.gray600
  },
  sortChevron: {
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: theme.colors.muted
  },
  feedCard: {
    marginBottom: 10,
    backgroundColor: theme.colors.bgElevated,
    borderRadius: theme.radius.md,
    padding: 16,
    ...shadows.card
  },
  feedCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 12
  },
  feedCardIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  feedCardIconText: {
    fontSize: 16,
    fontWeight: '700'
  },
  feedCardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    color: theme.colors.ink
  },
  feedCardGauge: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center'
  },
  gaugeText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.brand
  },
  gaugeLabel: {
    fontSize: 8,
    color: theme.colors.muted
  },
  optionChips: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 12
  },
  optionChip: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
    borderWidth: 2,
    alignItems: 'center'
  },
  optionChipText: {
    fontSize: 13,
    fontWeight: '600'
  },
  feedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  feedMetaText: {
    fontSize: 11,
    color: theme.colors.muted
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: theme.colors.gray300
  },
  feedSource: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  feedSourceAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.line
  },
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
    fontSize: 16,
    fontWeight: '700',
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
    fontSize: 15,
    color: theme.colors.ink,
  },
  sortModalItemTextActive: {
    color: theme.colors.brand,
    fontWeight: '600',
  },
});
