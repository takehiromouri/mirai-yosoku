import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AnimatedPressable } from '../animations';
import { hapticLight } from '../haptics';
import { theme } from '../theme';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

type ButtonProps = {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  haptic?: boolean;
  gradientColors?: readonly [string, string];
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
};

const sizeStyles = {
  sm: { paddingVertical: 8, paddingHorizontal: 16, fontSize: 13 },
  md: { paddingVertical: 12, paddingHorizontal: 20, fontSize: 15 },
  lg: { paddingVertical: 16, paddingHorizontal: 28, fontSize: 17 },
} as const;

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  haptic = true,
  gradientColors,
  onPress,
  testID,
  accessibilityLabel,
}: ButtonProps) {
  const sizeConfig = sizeStyles[size];
  const isDisabled = disabled || loading;

  function handlePress() {
    if (isDisabled) return;
    if (haptic) hapticLight();
    onPress?.();
  }

  const containerStyle = [
    styles.base,
    { paddingVertical: sizeConfig.paddingVertical, paddingHorizontal: sizeConfig.paddingHorizontal },
    fullWidth && styles.fullWidth,
    isDisabled && styles.disabled,
  ];

  const labelColor =
    variant === 'primary'
      ? theme.colors.onBrand
      : variant === 'secondary'
        ? theme.colors.brand
        : variant === 'outline'
          ? theme.colors.brand
          : theme.colors.inkSecondary;

  const content = loading ? (
    <ActivityIndicator color={labelColor} />
  ) : (
    <Text style={[styles.label, { fontSize: sizeConfig.fontSize, color: labelColor }]}>{label}</Text>
  );

  if (variant === 'primary') {
    const colors: readonly [string, string] = isDisabled
      ? [theme.colors.disabled, theme.colors.disabledDark]
      : gradientColors ?? [theme.colors.brand, theme.colors.brandDark];

    return (
      <AnimatedPressable
        onPress={handlePress}
        disabled={isDisabled}
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityRole="button"
      >
        <LinearGradient
          colors={colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[containerStyle, styles.primary]}
        >
          {content}
        </LinearGradient>
      </AnimatedPressable>
    );
  }

  const variantStyle =
    variant === 'secondary'
      ? styles.secondary
      : variant === 'outline'
        ? styles.outline
        : styles.ghost;

  return (
    <AnimatedPressable
      style={[containerStyle, variantStyle]}
      onPress={handlePress}
      disabled={isDisabled}
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
    >
      {content}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  fullWidth: {
    width: '100%',
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontWeight: '600',
  },
  primary: {
    // gradient fills the background
  },
  secondary: {
    backgroundColor: theme.colors.brandLight,
  },
  outline: {
    borderWidth: 1.5,
    borderColor: theme.colors.brand,
    backgroundColor: 'transparent',
  },
  ghost: {
    backgroundColor: 'transparent',
  },
});
