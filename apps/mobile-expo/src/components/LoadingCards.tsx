import { StyleSheet, View } from 'react-native';
import { theme } from '../theme';

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.wrap}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={`loading-${index}`} style={styles.card}>
          <View style={[styles.line, { width: '65%' }]} />
          <View style={[styles.line, { width: '90%' }]} />
          <View style={[styles.line, { width: '40%' }]} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: theme.spacing.sm
  },
  card: {
    borderRadius: theme.radius.md,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.lineFaint,
    backgroundColor: theme.colors.bgElevated,
    gap: theme.spacing.sm
  },
  line: {
    height: 10,
    borderRadius: 3,
    backgroundColor: theme.colors.bgHover
  }
});
