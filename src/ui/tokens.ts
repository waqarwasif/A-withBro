export type ThemeMode = 'light' | 'dark' | 'system';

export interface ColorTokens {
  background: string;
  surface: string;
  text: string;
  muted: string;
  primary: string;
  accent: string;
  accentIcon: string;
  success: string;
  danger: string;
  border: string;
  chipBg: string;
}

export const LIGHT_COLORS: ColorTokens = {
  background: '#FAFAFD',
  surface: '#FFFFFF',
  text: '#1B1826',
  muted: '#625E70',
  primary: '#604CC3',
  accent: '#FF6600',
  accentIcon: '#1B1826',
  success: '#8FD14F',
  danger: '#D93025',
  border: '#E6E4F0',
  chipBg: '#F1EFFA',
};

export const DARK_COLORS: ColorTokens = {
  background: '#121018',
  surface: '#1C1926',
  text: '#F2F0F8',
  muted: '#AAA5BA',
  primary: '#9C8CF0',
  accent: '#FF7A1F',
  accentIcon: '#1B1826',
  success: '#8FD14F',
  danger: '#F28B82',
  border: '#2C273B',
  chipBg: '#272236',
};

export const COURSE_PALETTE = [
  '#604CC3', // Indigo
  '#0D9488', // Teal
  '#D97706', // Amber
  '#2563EB', // Blue
  '#DB2777', // Pink
  '#16A34A', // Green
  '#DC2626', // Red
  '#7C3AED', // Violet
] as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  screenMargin: 20,
  xl: 24,
  xxl: 32,
} as const;

export const RADIUS = {
  thumbnail: 8,
  sheet: 16,
  pill: 999,
} as const;

export const TOUCH_TARGET_MIN = 48;

export const FONTS = {
  heading: 'BricolageGrotesque_700Bold',
  headingMedium: 'BricolageGrotesque_600SemiBold',
  body: 'AtkinsonHyperlegible_400Regular',
  bodyBold: 'AtkinsonHyperlegible_700Bold',
} as const;

export const TYPE_SCALE = {
  title: { fontSize: 28, lineHeight: 34, fontFamily: FONTS.heading },
  heading: { fontSize: 20, lineHeight: 26, fontFamily: FONTS.headingMedium },
  body: { fontSize: 16, lineHeight: 22, fontFamily: FONTS.body },
  bodyBold: { fontSize: 16, lineHeight: 22, fontFamily: FONTS.bodyBold },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: FONTS.body },
  captionBold: { fontSize: 13, lineHeight: 18, fontFamily: FONTS.bodyBold },
} as const;
