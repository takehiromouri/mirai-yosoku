import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, View } from 'react-native';
import { theme } from '../theme';

export function AppSurface({
  children,
  scrollable = true,
  contentContainerStyle
}: {
  children: React.ReactNode;
  scrollable?: boolean;
  contentContainerStyle?: object;
}) {
  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        {scrollable ? (
          <ScrollView
            contentContainerStyle={[styles.scroll, contentContainerStyle]}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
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
    backgroundColor: theme.colors.bg
  },
  safe: {
    flex: 1
  },
  scroll: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl
  },
  fill: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg
  }
});
