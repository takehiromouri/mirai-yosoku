import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../theme';
import { AnimatedPressable } from '../animations';

type StatePanelProps = {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'default' | 'error';
};

export function StatePanel({ title, body, actionLabel, onAction, tone = 'default' }: StatePanelProps) {
  return (
    <View style={[styles.card, tone === 'error' ? styles.cardError : null]}>
      <Text style={[styles.title, tone === 'error' ? styles.titleError : null]}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {actionLabel && onAction ? (
        <AnimatedPressable style={[styles.action, tone === 'error' ? styles.actionError : null]} onPress={onAction}>
          <Text style={[styles.actionLabel, tone === 'error' ? styles.actionLabelError : null]}>{actionLabel}</Text>
        </AnimatedPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.bgElevated,
    borderWidth: 1,
    borderColor: theme.colors.line,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md
  },
  cardError: {
    borderColor: 'rgba(220, 38, 38, 0.25)',
    backgroundColor: theme.colors.redBg
  },
  title: {
    color: theme.colors.ink,
    fontWeight: '600',
    fontSize: 14,
    marginBottom: theme.spacing.xs
  },
  titleError: {
    color: theme.colors.red
  },
  body: {
    color: theme.colors.inkSecondary,
    lineHeight: 20,
    fontSize: 13
  },
  action: {
    marginTop: theme.spacing.md,
    alignSelf: 'flex-start',
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.blue,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  actionError: {
    borderColor: theme.colors.red
  },
  actionLabel: {
    color: theme.colors.blue,
    fontWeight: '600',
    fontSize: 13
  },
  actionLabelError: {
    color: theme.colors.red
  }
});
