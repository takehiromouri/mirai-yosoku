import { Redirect, Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { trackEvent } from '../../src/analytics';
import { hapticSelection } from '../../src/haptics';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';

const ACTIVE = theme.colors.tabActive;
const INACTIVE = theme.colors.tabInactive;

function IconHome({ focused }: { focused: boolean }) {
  const c = focused ? ACTIVE : INACTIVE;
  return (
    <View style={iconStyles.homeGrid}>
      <View style={[iconStyles.homeSquare, { backgroundColor: c }]} />
      <View style={[iconStyles.homeSquare, { backgroundColor: c }]} />
      <View style={[iconStyles.homeSquare, { backgroundColor: c }]} />
      <View style={[iconStyles.homeSquare, { backgroundColor: c }]} />
    </View>
  );
}

function IconEarn({ focused }: { focused: boolean }) {
  const c = focused ? ACTIVE : INACTIVE;
  return (
    <View style={[iconStyles.earnRing, { borderColor: c }]}>
      <View style={[iconStyles.earnBarH, { backgroundColor: c }]} />
      <View style={[iconStyles.earnBarV, { backgroundColor: c }]} />
    </View>
  );
}

function IconHistory({ focused }: { focused: boolean }) {
  const c = focused ? ACTIVE : INACTIVE;
  return (
    <View style={[iconStyles.clockRing, { borderColor: c }]}>
      <View style={[iconStyles.clockCenter, { backgroundColor: c }]} />
      <View style={[iconStyles.clockHourHand, { backgroundColor: c }]} />
      <View style={[iconStyles.clockMinuteHand, { backgroundColor: c }]} />
    </View>
  );
}

function IconProfile({ focused }: { focused: boolean }) {
  const c = focused ? ACTIVE : INACTIVE;
  return (
    <View style={iconStyles.profileWrap}>
      <View style={[iconStyles.profileHead, { backgroundColor: c }]} />
      <View style={[iconStyles.profileShoulders, { backgroundColor: c }]} />
    </View>
  );
}

function TabIcon({ focused, icon, label }: { focused: boolean; icon: React.ReactNode; label: string }) {
  const scale = useRef(new Animated.Value(focused ? 1 : 0.85)).current;
  const opacity = useRef(new Animated.Value(focused ? 1 : 0.7)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, {
        toValue: focused ? 1 : 0.85,
        useNativeDriver: true,
        tension: 300,
        friction: 15,
      }),
      Animated.spring(opacity, {
        toValue: focused ? 1 : 0.7,
        useNativeDriver: true,
        tension: 300,
        friction: 15,
      }),
    ]).start();
  }, [focused, opacity, scale]);

  return (
    <View style={styles.tabItem} accessibilityLabel={label}>
      <Animated.View style={[styles.tabIconPill, focused && styles.tabIconPillActive, { transform: [{ scale }], opacity }]}>
        {icon}
      </Animated.View>
      <Text style={[styles.tabLabel, focused && styles.tabLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export default function TabsLayout() {
  const { api, session, sessionId } = useSession();

  if (!session) {
    return <Redirect href="/(auth)/sign-in" />;
  }
  const activeSession = session;

  function trackTabChange(tab: string) {
    hapticSelection();
    trackEvent(
      api,
      {
        sessionId,
        authState: 'authenticated',
        userId: activeSession.userId
      },
      activeSession.accessToken,
      'navigation_tab_change',
      'tabs',
      { tab }
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarStyle: {
          backgroundColor: theme.colors.tabBarBg,
          borderTopWidth: 0,
          height: 88,
          paddingTop: 14,
          paddingBottom: 24,
          shadowColor: theme.colors.tabBarShadow,
          shadowOpacity: 0.08,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -4 },
          elevation: 12
        },
        tabBarShowLabel: false
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'ホーム',
          tabBarButtonTestID: 'tab-home',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon={<IconHome focused={focused} />} label="ホーム" />
        }}
        listeners={{
          tabPress: () => trackTabChange('home')
        }}
      />
      <Tabs.Screen
        name="earn"
        options={{
          title: 'ためる',
          tabBarButtonTestID: 'tab-earn',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon={<IconEarn focused={focused} />} label="ためる" />
        }}
        listeners={{
          tabPress: () => trackTabChange('earn')
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: '履歴',
          tabBarButtonTestID: 'tab-history',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon={<IconHistory focused={focused} />} label="履歴" />
        }}
        listeners={{
          tabPress: () => trackTabChange('history')
        }}
      />
      <Tabs.Screen
        name="my-page"
        options={{
          title: 'マイ',
          tabBarButtonTestID: 'tab-my-page',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon={<IconProfile focused={focused} />} label="マイ" />
        }}
        listeners={{
          tabPress: () => trackTabChange('my-page')
        }}
      />
    </Tabs>
  );
}

/* ─── Icon styles (22x22 viewport) ─── */
const iconStyles = StyleSheet.create({
  /* Home: refined 2x2 grid */
  homeGrid: {
    width: 22,
    height: 22,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
    justifyContent: 'center',
    alignItems: 'center'
  },
  homeSquare: {
    width: 8.5,
    height: 8.5,
    borderRadius: 2.5
  },

  /* Earn: circle with plus */
  earnRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2
  },
  earnBarH: {
    position: 'absolute',
    width: 10,
    height: 2,
    borderRadius: 1,
    top: 8,
    left: 4
  },
  earnBarV: {
    position: 'absolute',
    width: 2,
    height: 10,
    borderRadius: 1,
    top: 4,
    left: 8
  },

  /* History: refined clock */
  clockRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2
  },
  clockCenter: {
    position: 'absolute',
    width: 3,
    height: 3,
    borderRadius: 1.5,
    top: 7.5,
    left: 7.5
  },
  clockHourHand: {
    position: 'absolute',
    width: 2,
    height: 6,
    borderRadius: 1,
    top: 3,
    left: 8
  },
  clockMinuteHand: {
    position: 'absolute',
    width: 6,
    height: 2,
    borderRadius: 1,
    top: 8,
    left: 8
  },

  /* Profile: refined person */
  profileWrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  profileHead: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    marginBottom: 1.5
  },
  profileShoulders: {
    width: 16,
    height: 7,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8
  }
});

/* ─── Layout styles ─── */
const styles = StyleSheet.create({
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4
  },
  tabIconPill: {
    width: 52,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabIconPillActive: {
    backgroundColor: theme.colors.tabPillActive
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: INACTIVE,
    letterSpacing: 0.15
  },
  tabLabelActive: {
    color: ACTIVE,
    fontWeight: '700'
  }
});
