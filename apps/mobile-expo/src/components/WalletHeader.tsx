import { Alert, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import { AnimatedPressable } from '../animations';

type WalletHeaderProps = {
  points: number | null;
  onNotification?: () => void;
  notificationCount?: number;
};

function showNotReady() {
  Alert.alert('準備中', 'この機能は現在準備中です。');
}

export function WalletHeader({
  points,
  onNotification,
  notificationCount = 0,
}: WalletHeaderProps) {
  const display = (points ?? 0).toLocaleString();

  return (
    <View style={styles.container}>
      <View style={styles.balancePill}>
        <LinearGradient
          colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.pointsBadge}
        >
          <Text style={styles.pointsBadgeLetter}>P</Text>
        </LinearGradient>
        <Text style={styles.balanceValue}>{display}</Text>
        <Text style={styles.balanceUnit}>pt</Text>
      </View>

      <View style={styles.actions}>
        {onNotification !== undefined ? (
          <AnimatedPressable
            style={[styles.actionBtn, styles.actionBtnFilled]}
            onPress={onNotification || showNotReady}
            hitSlop={6}
            scaleValue={0.88}
            accessibilityLabel="通知"
            accessibilityRole="button"
          >
            <Ionicons name="notifications-outline" size={18} color={theme.colors.walletIconColor} />
            {notificationCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {notificationCount > 9 ? '9+' : String(notificationCount)}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    minHeight: 54,
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.walletPillBg,
    borderRadius: 24,
    paddingLeft: 5,
    paddingRight: 14,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: theme.colors.walletPillBorder,
    gap: 5,
    shadowColor: theme.colors.pointGoldDark,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  pointsBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsBadgeLetter: {
    color: theme.colors.onBrand,
    fontSize: 12,
    fontWeight: '800',
  },
  balanceValue: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.ink,
    letterSpacing: 0.2,
  },
  balanceUnit: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.muted,
    marginLeft: -1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnFilled: {
    backgroundColor: theme.colors.gray100,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.walletBadgeBg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: theme.colors.onBrand,
  },
  badgeText: {
    color: theme.colors.onBrand,
    fontSize: 9,
    fontWeight: '800',
  },
});
