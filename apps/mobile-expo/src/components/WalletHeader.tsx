import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../theme';

type WalletHeaderProps = {
  title?: string;
  points: number | null;
  coins?: number | null;
  onRefresh?: () => void;
  onNotification?: () => void;
  onSearch?: () => void;
  onHelp?: () => void;
};

function BellIcon() {
  return (
    <View style={iconStyles.bellWrap}>
      <View style={iconStyles.bellBody} />
      <View style={iconStyles.bellClapper} />
    </View>
  );
}

function SearchIcon() {
  return (
    <View style={iconStyles.searchWrap}>
      <View style={iconStyles.searchCircle} />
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
  coins,
  onRefresh,
  onNotification,
  onSearch,
  onHelp
}: WalletHeaderProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.walletChips}>
        <LinearGradient
          colors={[theme.colors.pointGold, theme.colors.pointGoldDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.currencyIcon}
        >
          <Text style={styles.currencyIconText}>P</Text>
        </LinearGradient>
        <Text style={styles.walletValue}>{points ?? 0}</Text>
        <LinearGradient
          colors={[theme.colors.coinBlue, theme.colors.coinBlueDark]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.currencyIcon, { marginLeft: 8 }]}
        >
          <Text style={styles.currencyIconText}>C</Text>
        </LinearGradient>
        <Text style={styles.walletValue}>{coins ?? 0}</Text>
      </View>
      <View style={styles.icons}>
        {onHelp ? (
          <Pressable style={styles.iconBtn} onPress={onHelp}>
            <Text style={styles.iconBtnText}>?</Text>
          </Pressable>
        ) : null}
        {onNotification ? (
          <Pressable style={styles.iconBtnCircle} onPress={onNotification}>
            <BellIcon />
          </Pressable>
        ) : null}
        {onSearch ? (
          <Pressable style={styles.iconBtnCircle} onPress={onSearch}>
            <SearchIcon />
          </Pressable>
        ) : null}
        {onRefresh ? (
          <Pressable style={styles.iconBtnCircle} onPress={onRefresh}>
            <RefreshIcon />
          </Pressable>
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
  bellBody: {
    width: 12,
    height: 10,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: '#757575'
  },
  bellClapper: {
    width: 4,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#757575',
    marginTop: 1
  },
  searchWrap: {
    width: 18,
    height: 18,
    alignItems: 'flex-start',
    justifyContent: 'flex-start'
  },
  searchCircle: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#757575'
  },
  searchHandle: {
    width: 6,
    height: 2,
    backgroundColor: '#757575',
    borderRadius: 1,
    position: 'absolute',
    bottom: 2,
    right: 2,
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
    borderColor: '#757575',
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
    borderBottomColor: '#757575'
  }
});

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 0,
    minHeight: 52
  },
  walletChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.gray100,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  currencyIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  currencyIconText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700'
  },
  walletValue: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.ink
  },
  icons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  iconBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#757575'
  },
  iconBtnCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.colors.gray100,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
