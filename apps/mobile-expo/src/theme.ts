import { Platform } from 'react-native';

export const theme = {
  colors: {
    // Brand
    blue: '#007AFF',
    blueDark: '#0055CC',
    blueLight: '#E8F2FF',

    // Backgrounds
    bg: '#FAFAFA',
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

    // Trading
    green: '#34C759',
    greenBg: 'rgba(52, 199, 89, 0.08)',
    greenLight: 'rgba(52, 199, 89, 0.14)',
    red: '#FF3B30',
    redBg: 'rgba(255, 59, 48, 0.06)',
    redLight: 'rgba(255, 59, 48, 0.12)',

    // Points / Wallet
    orange: '#FF9500',
    orangeLight: '#FFF3E0',

    // Coin
    coinBlue: '#4FC3F7',
    coinBlueDark: '#0288D1',

    // Point gold
    pointGold: '#FFD54F',
    pointGoldDark: '#FF8F00',

    // Category accents
    purple: '#6A1B9A',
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

    // Grays
    gray50: '#FAFAFA',
    gray100: '#F5F5F5',
    gray200: '#EEEEEE',
    gray300: '#E0E0E0',
    gray400: '#BDBDBD',
    gray500: '#9E9E9E',
    gray600: '#757575',
    gray700: '#616161',
    gray800: '#424242'
  },
  radius: {
    xs: 4,
    sm: 10,
    md: 14,
    lg: 16,
    xl: 20,
    pill: 999
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32
  },
  fonts: {
    body: Platform.select({ ios: 'System', android: 'sans-serif' }),
    heading: Platform.select({ ios: 'System', android: 'sans-serif-medium' }),
    mono: Platform.select({ ios: 'Menlo', android: 'monospace' })
  }
} as const;

export const shadows = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2
  },
  elevated: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  }
};
