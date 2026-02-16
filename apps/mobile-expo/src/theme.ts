import { Platform } from 'react-native';

/* ─── Typography Scale ─── */

export const typography = {
  displayLg: { fontSize: 32, fontWeight: '800' as const, lineHeight: 40 },
  displayMd: { fontSize: 28, fontWeight: '800' as const, lineHeight: 36 },
  displaySm: { fontSize: 24, fontWeight: '700' as const, lineHeight: 32 },
  headingLg: { fontSize: 20, fontWeight: '700' as const, lineHeight: 28 },
  headingMd: { fontSize: 18, fontWeight: '700' as const, lineHeight: 25 },
  headingSm: { fontSize: 16, fontWeight: '700' as const, lineHeight: 22 },
  bodyLg: { fontSize: 16, fontWeight: '400' as const, lineHeight: 24 },
  bodyMd: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodySm: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  labelLg: { fontSize: 15, fontWeight: '600' as const, lineHeight: 20 },
  labelMd: { fontSize: 14, fontWeight: '600' as const, lineHeight: 18 },
  labelSm: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  captionLg: { fontSize: 12, fontWeight: '500' as const, lineHeight: 16 },
  captionMd: { fontSize: 11, fontWeight: '500' as const, lineHeight: 16 },
  captionSm: { fontSize: 10, fontWeight: '500' as const, lineHeight: 14 },
  overline: { fontSize: 10, fontWeight: '700' as const, lineHeight: 14, letterSpacing: 0.5 },
} as const;

/* ─── Color Tokens ─── */

const lightColors = {
  // Brand
  brand: '#007AFF',
  brandDark: '#0055CC',
  brandLight: '#E8F2FF',
  brandDeep: '#0D47A1',
  onBrand: '#FFFFFF',

  // Backgrounds
  bg: '#FAFAFA',
  bgSecondary: '#F5F7FA',
  bgElevated: '#FFFFFF',
  bgSurface: '#FFFFFF',
  bgHover: '#F5F5F5',

  // Cards & containers
  card: '#FFFFFF',
  cardBorder: '#EEEEEE',

  // Text
  ink: '#1a1a1a',
  inkSecondary: '#616161',
  muted: '#9E9E9E',

  // Borders
  line: '#E0E0E0',
  lineFaint: '#EEEEEE',

  // Tabs
  tabActive: '#007AFF',
  tabInactive: '#94A3B8',
  tabPillActive: '#EBF3FF',
  tabBarBg: '#FFFFFF',
  tabBarShadow: '#1a1a2e',

  // Trading
  green: '#34C759',
  greenDark: '#2E7D32',
  greenBg: 'rgba(52, 199, 89, 0.08)',
  greenLight: 'rgba(52, 199, 89, 0.14)',
  red: '#FF3B30',
  redBg: 'rgba(255, 59, 48, 0.06)',
  redLight: 'rgba(255, 59, 48, 0.12)',

  // Points / Wallet
  orange: '#FF9500',
  orangeDark: '#FF6D00',
  orangeDeep: '#FF6F00',
  orangeMid: '#FF9800',
  orangePale: '#FFB74D',
  orangeLight: '#FFF3E0',
  walletPillBg: '#FFFCF5',
  walletPillBorder: 'rgba(217, 176, 96, 0.25)',
  walletIconColor: '#4B5563',
  walletBadgeBg: '#EF4444',

  // Point gold
  pointGold: '#FFD54F',
  pointGoldDark: '#FF8F00',

  // Category accents
  purple: '#6A1B9A',
  purpleLight: '#AF52DE',
  cyan: '#00B5D9',
  gold: '#FFB300',
  teal: '#00BFA5',

  // Option chip colors
  chipBlue: '#E3F2FD',
  chipBlueBorder: '#BBDEFB',
  chipBlueText: '#1976D2',
  chipPink: '#FCE4EC',
  chipPinkBorder: '#F8BBD0',
  chipPinkText: '#C62828',
  chipGreen: '#E8F5E9',
  chipGreenBorder: '#C8E6C9',
  chipGreenText: '#2E7D32',
  chipOrange: '#FFF3E0',
  chipOrangeBorder: '#FFE0B2',
  chipOrangeText: '#E65100',
  chipPurple: '#F3E5F5',
  chipPurpleBorder: '#E1BEE7',
  chipPurpleText: '#6A1B9A',

  // Disabled
  disabled: '#CCCCCC',
  disabledDark: '#BBBBBB',

  // Grays
  gray50: '#FAFAFA',
  gray100: '#F5F5F5',
  gray200: '#EEEEEE',
  gray300: '#E0E0E0',
  gray400: '#BDBDBD',
  gray500: '#9E9E9E',
  gray600: '#757575',
  gray700: '#616161',
  gray800: '#424242',
};

// Backward-compat aliases
const aliasColors = {
  blue: lightColors.brand,
  blueDark: lightColors.brandDark,
  blueLight: lightColors.brandLight,
} as const;

export type ColorTokens = typeof lightColors & typeof aliasColors;

export const theme = {
  colors: { ...lightColors, ...aliasColors } as ColorTokens,
  radius: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    pill: 999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  fonts: {
    body: Platform.select({ ios: 'System', android: 'sans-serif' }),
    heading: Platform.select({ ios: 'System', android: 'sans-serif-medium' }),
    mono: Platform.select({ ios: 'Menlo', android: 'monospace' }),
  },
  typography,
} as const;

export const shadows = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  elevated: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
};
