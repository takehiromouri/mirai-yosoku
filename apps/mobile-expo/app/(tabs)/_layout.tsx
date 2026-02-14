import { Redirect, Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { trackEvent } from '../../src/analytics';
import { useSession } from '../../src/session';
import { theme } from '../../src/theme';

function IconHome({ focused }: { focused: boolean }) {
  const color = focused ? theme.colors.blue : '#BDBDBD';
  return (
    <View style={iconStyles.homeGrid}>
      <View style={[iconStyles.homeDot, { backgroundColor: color }]} />
      <View style={[iconStyles.homeDot, { backgroundColor: color }]} />
      <View style={[iconStyles.homeDot, { backgroundColor: color }]} />
      <View style={[iconStyles.homeDot, { backgroundColor: color }]} />
    </View>
  );
}

function IconEarn({ focused }: { focused: boolean }) {
  const color = focused ? theme.colors.blue : '#BDBDBD';
  return (
    <View style={[iconStyles.earnCircle, { borderColor: color }]}>
      <View style={[iconStyles.earnCross, { backgroundColor: color }]} />
      <View style={[iconStyles.earnCrossV, { backgroundColor: color }]} />
    </View>
  );
}

function IconHistory({ focused }: { focused: boolean }) {
  const color = focused ? theme.colors.blue : '#BDBDBD';
  return (
    <View style={[iconStyles.clockCircle, { borderColor: color }]}>
      <View style={[iconStyles.clockHand, { backgroundColor: color }]} />
      <View style={[iconStyles.clockHandM, { backgroundColor: color }]} />
    </View>
  );
}

function IconProfile({ focused }: { focused: boolean }) {
  const color = focused ? theme.colors.blue : '#BDBDBD';
  return (
    <View style={iconStyles.profileWrap}>
      <View style={[iconStyles.profileHead, { backgroundColor: color }]} />
      <View style={[iconStyles.profileBody, { backgroundColor: color }]} />
    </View>
  );
}

function TabIcon({ focused, icon, label }: { focused: boolean; icon: React.ReactNode; label: string }) {
  return (
    <View style={styles.tabItem}>
      <View style={[styles.tabIconWrap, focused ? styles.tabIconWrapActive : null]}>
        {icon}
      </View>
      <Text style={[styles.tabLabel, focused ? styles.tabLabelActive : null]}>{label}</Text>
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
        tabBarActiveTintColor: theme.colors.blue,
        tabBarInactiveTintColor: '#999',
        tabBarStyle: {
          backgroundColor: '#fff',
          borderTopColor: '#F0F0F0',
          borderTopWidth: 1,
          height: 76,
          paddingTop: 8,
          paddingBottom: 22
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
          title: 'マイページ',
          tabBarButtonTestID: 'tab-my-page',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon={<IconProfile focused={focused} />} label="マイページ" />
        }}
        listeners={{
          tabPress: () => trackTabChange('my-page')
        }}
      />
    </Tabs>
  );
}

const iconStyles = StyleSheet.create({
  homeGrid: {
    width: 20,
    height: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
    justifyContent: 'center',
    alignItems: 'center'
  },
  homeDot: {
    width: 7,
    height: 7,
    borderRadius: 2
  },
  earnCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  earnCross: {
    position: 'absolute',
    width: 8,
    height: 2,
    borderRadius: 1
  },
  earnCrossV: {
    position: 'absolute',
    width: 2,
    height: 8,
    borderRadius: 1
  },
  clockCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'flex-start'
  },
  clockHand: {
    position: 'absolute',
    width: 2,
    height: 6,
    top: 3,
    left: 7,
    borderRadius: 1
  },
  clockHandM: {
    position: 'absolute',
    width: 5,
    height: 2,
    top: 7,
    left: 7,
    borderRadius: 1
  },
  profileWrap: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'flex-end'
  },
  profileHead: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginBottom: 1
  },
  profileBody: {
    width: 14,
    height: 6,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7
  }
});

const styles = StyleSheet.create({
  tabItem: {
    alignItems: 'center',
    gap: 3
  },
  tabIconWrap: {
    width: 40,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabIconWrapActive: {
    backgroundColor: theme.colors.blueLight
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: '#BDBDBD',
    letterSpacing: 0.2
  },
  tabLabelActive: {
    color: theme.colors.blue,
    fontWeight: '600'
  }
});
