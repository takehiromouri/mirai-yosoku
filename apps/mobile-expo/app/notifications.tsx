import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { trackEvent } from '../src/analytics';
import { AnimatedPressable, FadeInView } from '../src/animations';
import { AppSurface } from '../src/components/AppSurface';
import { EmptyState } from '../src/components/EmptyState';
import { LoadingCards } from '../src/components/LoadingCards';
import { WalletHeader } from '../src/components/WalletHeader';
import { fetchNotifications } from '../src/data/mockNotifications';
import { formatRelativeJa } from '../src/format';
import { hapticSelection } from '../src/haptics';
import { useSession } from '../src/session';
import { theme, shadows } from '../src/theme';
import type { NotificationItem, NotificationType } from '../src/types';

const TYPE_STYLES: Record<NotificationType, { bg: string; color: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  trade_result: { bg: theme.colors.greenBg, color: theme.colors.green, icon: 'checkmark-circle-outline' },
  market_closing: { bg: theme.colors.orangeLight, color: theme.colors.orange, icon: 'time-outline' },
  points_received: { bg: theme.colors.brandLight, color: theme.colors.brand, icon: 'wallet-outline' },
  system: { bg: theme.colors.gray100, color: theme.colors.inkSecondary, icon: 'information-circle-outline' },
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { api, me, session, sessionId } = useSession();
  const scrollRef = useRef<ScrollView>(null);

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  async function load() {
    try {
      setLoading(true);
      const response = await fetchNotifications();
      setItems(response.items);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      void load();

      if (!session) return;
      void trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'screen_view_notifications',
        'notifications',
      );
    }, [api, session, sessionId]),
  );

  function handleBack() {
    hapticSelection();
    router.back();
  }

  function handleItemPress(item: NotificationItem) {
    hapticSelection();

    if (session) {
      void trackEvent(
        api,
        { sessionId, authState: 'authenticated', userId: session.userId },
        session.accessToken,
        'tap_notification_item',
        'notifications',
        { notification_id: item.id, type: item.type },
      );
    }

    if (item.target_market_id) {
      router.push(`/market/${item.target_market_id}`);
    }
  }

  return (
    <AppSurface
      scrollRef={scrollRef}
      contentContainerStyle={{ backgroundColor: theme.colors.gray50 }}
      onRefresh={load}
    >
      <WalletHeader points={me?.balances.points ?? null} />

      {/* Top bar */}
      <View style={styles.topBar}>
        <AnimatedPressable
          onPress={handleBack}
          hitSlop={8}
          accessibilityLabel="戻る"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.ink} />
        </AnimatedPressable>
        <Text style={styles.topBarTitle}>お知らせ</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Loading */}
      {loading && !loaded ? <LoadingCards count={3} /> : null}

      {/* Empty */}
      {!loading && loaded && items.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title="お知らせはありません"
          body="新しいお知らせが届くとここに表示されます。"
        />
      ) : null}

      {/* Notification list */}
      {loaded && items.length > 0
        ? items.map((item, index) => {
            const typeStyle = TYPE_STYLES[item.type];
            return (
              <FadeInView key={item.id} delay={index * 50}>
                <AnimatedPressable
                  scaleValue={0.985}
                  style={[
                    styles.card,
                    !item.read && styles.cardUnread,
                  ]}
                  onPress={() => handleItemPress(item)}
                  accessibilityLabel={`${item.title} ${item.body}`}
                  accessibilityRole="button"
                >
                  <View style={styles.cardRow}>
                    {/* Icon circle */}
                    <View style={[styles.iconCircle, { backgroundColor: typeStyle.bg }]}>
                      <Ionicons name={typeStyle.icon} size={20} color={typeStyle.color} />
                    </View>

                    {/* Content */}
                    <View style={styles.cardContent}>
                      <View style={styles.titleRow}>
                        {!item.read && <View style={styles.unreadDot} />}
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </View>
                      <Text style={styles.cardBody} numberOfLines={2}>
                        {item.body}
                      </Text>
                      <Text style={styles.cardTime}>
                        {formatRelativeJa(item.created_at)}
                      </Text>
                    </View>

                    {/* Chevron for deep-linkable items */}
                    {item.target_market_id ? (
                      <Ionicons
                        name="chevron-forward"
                        size={16}
                        color={theme.colors.gray400}
                        style={styles.chevron}
                      />
                    ) : null}
                  </View>
                </AnimatedPressable>
              </FadeInView>
            );
          })
        : null}
    </AppSurface>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  topBarTitle: {
    ...theme.typography.headingMd,
    color: theme.colors.ink,
  },
  card: {
    backgroundColor: theme.colors.bgElevated,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.line,
  },
  cardUnread: {
    backgroundColor: theme.colors.brandLight,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardContent: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.brand,
  },
  cardTitle: {
    ...theme.typography.labelMd,
    color: theme.colors.ink,
    flex: 1,
  },
  cardBody: {
    ...theme.typography.bodySm,
    color: theme.colors.inkSecondary,
    marginBottom: 4,
  },
  cardTime: {
    ...theme.typography.captionLg,
    color: theme.colors.muted,
  },
  chevron: {
    marginLeft: 8,
    marginTop: 12,
  },
});
