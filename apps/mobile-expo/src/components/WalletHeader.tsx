import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../theme';
import { AnimatedPressable } from '../animations';

type WalletHeaderProps = {
  points: number | null;
  onRefresh?: () => void;
  onNotification?: () => void;
  onSearch?: () => void;
  onHelp?: () => void;
  notificationCount?: number;
};

const IC = '#4B5563';

function BellIcon() {
  return (
    <View style={iconStyles.bellWrap}>
      <View style={iconStyles.bellHandle} />
      <View style={iconStyles.bellDome} />
      <View style={iconStyles.bellClapper} />
    </View>
  );
}

function SearchIcon() {
  return (
    <View style={iconStyles.searchWrap}>
      <View style={iconStyles.searchLens} />
      <View style={iconStyles.searchHandle} />
    </View>
  );
}

function RefreshIcon() {
  return (
    <View style={iconStyles.refreshWrap}>
      <View style={iconStyles.refreshArc} />
      <View style={iconStyles.refreshArrow} />
    </View>
  );
}

export function WalletHeader({
  points,
  onRefresh,
  onNotification,
  onSearch,
  onHelp,
  notificationCount = 0
}: WalletHeaderProps) {
  const display = (points ?? 0).toLocaleString();

  return (
    <View style={styles.container}>
      <View style={styles.balancePill}>
        <LinearGradient
          colors={['#FFCA28', '#F59E0B']}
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
        {onHelp ? (
          <AnimatedPressable
            style={[styles.actionBtn, styles.actionBtnOutline]}
            onPress={onHelp}
            hitSlop={6}
            scaleValue={0.88}
          >
            <Text style={styles.helpLabel}>?</Text>
          </AnimatedPressable>
        ) : null}
        {onNotification ? (
          <AnimatedPressable
            style={[styles.actionBtn, styles.actionBtnFilled]}
            onPress={onNotification}
            hitSlop={6}
            scaleValue={0.88}
          >
            <BellIcon />
            {notificationCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {notificationCount > 9 ? '9+' : String(notificationCount)}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>
        ) : null}
        {onSearch ? (
          <AnimatedPressable
            style={[styles.actionBtn, styles.actionBtnFilled]}
            onPress={onSearch}
            hitSlop={6}
            scaleValue={0.88}
          >
            <SearchIcon />
          </AnimatedPressable>
        ) : null}
        {onRefresh ? (
          <AnimatedPressable
            style={[styles.actionBtn, styles.actionBtnFilled]}
            onPress={onRefresh}
            hitSlop={6}
            scaleValue={0.88}
          >
            <RefreshIcon />
          </AnimatedPressable>
        ) : null}
      </View>
    </View>
  );
}

const iconStyles = StyleSheet.create({
  bellWrap: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  bellHandle: {
    position: 'absolute',
    top: 0,
    width: 6,
    height: 4,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: IC
  },
  bellDome: {
    width: 13,
    height: 10,
    borderTopLeftRadius: 6.5,
    borderTopRightRadius: 6.5,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: IC
  },
  bellClapper: {
    width: 4,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: IC,
    marginTop: 1
  },
  searchWrap: {
    width: 18,
    height: 18
  },
  searchLens: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: IC
  },
  searchHandle: {
    position: 'absolute',
    bottom: 1.5,
    right: 1,
    width: 6.5,
    height: 2.5,
    backgroundColor: IC,
    borderRadius: 1.25,
    transform: [{ rotate: '45deg' }]
  },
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
    borderColor: IC,
    borderRightColor: 'transparent'
  },
  refreshArrow: {
    position: 'absolute',
    top: 1,
    right: 5,
    width: 0,
    height: 0,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderBottomWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: IC
  }
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    minHeight: 54
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFCF5',
    borderRadius: 24,
    paddingLeft: 5,
    paddingRight: 14,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(217, 176, 96, 0.25)',
    gap: 5,
    shadowColor: '#B8860B',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1
  },
  pointsBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pointsBadgeLetter: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800'
  },
  balanceValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2937',
    letterSpacing: 0.2
  },
  balanceUnit: {
    fontSize: 11,
    fontWeight: '600',
    color: '#9CA3AF',
    marginLeft: -1
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionBtnFilled: {
    backgroundColor: '#F3F4F6'
  },
  actionBtnOutline: {
    borderWidth: 1.5,
    borderColor: '#D1D5DB'
  },
  actionBtnPressed: {},
  helpLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#6B7280'
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: '#fff'
  },
  badgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '800'
  }
});
