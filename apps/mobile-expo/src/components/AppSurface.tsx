import React, { useCallback, useContext, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { NavigationContext, useScrollToTop } from '@react-navigation/native';
import { theme } from '../theme';

function ScrollToTopHandler({ scrollRef }: { scrollRef: React.RefObject<ScrollView | null> }) {
  useScrollToTop(scrollRef);
  return null;
}

export function AppSurface({
  children,
  scrollable = true,
  contentContainerStyle,
  onRefresh,
  scrollRef,
}: {
  children: React.ReactNode;
  scrollable?: boolean;
  contentContainerStyle?: object;
  onRefresh?: () => void | Promise<void>;
  scrollRef?: React.RefObject<ScrollView | null>;
}) {
  const navCtx = useContext(NavigationContext);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  return (
    <View style={styles.root}>
      {navCtx && scrollRef ? <ScrollToTopHandler scrollRef={scrollRef} /> : null}
      <SafeAreaView style={styles.safe} edges={['top']}>
        {scrollable ? (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[styles.scroll, contentContainerStyle]}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void handleRefresh()}
                  tintColor={theme.colors.brand}
                  colors={[theme.colors.brand]}
                />
              ) : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.fill, contentContainerStyle]}>{children}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  safe: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  fill: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg,
  },
});
