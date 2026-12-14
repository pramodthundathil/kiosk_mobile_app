/**
 * Excel Earthings brand palette.
 * Source: excelearthings.com (navy #021663 / #002581 on light neutral greys)
 * and the corporate logo (gold #F4AD21 / #FFBE55, signal red #E4001D).
 * Rule of thumb: navy carries structure & actions, gold is a sparing accent
 * (active state, highlights, brand stripe), neutrals do everything else.
 */
export const kioskBrand = {
  navy: '#021663',        // Primary brand navy (site headings / wordmark)
  navyAction: '#002581',  // Interactive navy (buttons, links, icons)
  navyBright: '#123A9E',  // Lighter navy for gradients
  navyDeep: '#010B3A',    // Deepest navy for overlays
  gold: '#F4AD21',        // Brand gold (logo emblem)
  goldLight: '#FFBE55',   // Light gold highlight
  goldDeep: '#B9780C',    // Gold text-safe on white (AA large)
  goldTint: '#FFF6E3',    // Gold wash background
  red: '#E4001D',         // Logo signal red (use very sparingly)
  greyBg: '#F6F7F8',      // Site canvas grey
  greyText: '#556075',    // Site secondary text
};

export const kioskColors = {
  brandNavy: kioskBrand.navy,
  brandNavyDark: '#0B1437',
  brandRed: '#C8102E',
  brandGold: kioskBrand.gold,
  brandGoldLight: kioskBrand.goldLight,
  brandGoldDeep: kioskBrand.goldDeep,
  accentBlue: kioskBrand.navyAction,
  accentBlueHover: kioskBrand.navy,
  accentBlueLight: '#EEF1F8',
  accentBlueBorder: '#CBD3EA',
  lightningGold: kioskBrand.gold,
  lightningGoldLight: kioskBrand.goldTint,

  // Backgrounds & Elevated Surfaces
  background: kioskBrand.greyBg,
  backgroundAlt: '#EDEFF3',
  surface: '#FFFFFF',
  surfaceBorder: '#E3E6EC',
  surfaceBorderHover: '#CBD1DC',
  surfaceElevated: '#F9FAFB',
  surfaceGlass: 'rgba(255, 255, 255, 0.94)',
  surfaceGlassDark: 'rgba(2, 22, 99, 0.86)',

  primary: kioskBrand.navy,
  primaryLight: kioskBrand.navyAction,
  primaryDark: '#0B1437',

  secondary: kioskBrand.navyAction,
  accent: kioskBrand.gold,
  accentRed: '#C8102E',

  // Semantic Indicators
  success: '#15803D',
  successLight: '#DCFCE7',
  warning: '#B45309',
  warningLight: '#FEF3C7',
  danger: '#C8102E',
  dangerLight: '#FDE8EB',

  // Typography (WCAG AA on light canvas)
  textPrimary: '#0B1437',      // Navy-black for headings & body
  textSecondary: '#3D4A63',
  textMuted: kioskBrand.greyText,
  textLightMuted: '#8A94A8',
  textDark: '#050A24',
  textLight: '#FFFFFF',

  badgeBackground: '#EEF1F8',
  badgeBorder: '#CBD3EA',
  badgeText: kioskBrand.navyAction,

  overlay: 'rgba(2, 10, 40, 0.62)',
};

export const kioskRadii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
};

export const kioskShadows = {
  subtle: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  cardHover: {
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 6,
  },
  glowBlue: {
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 6,
  },
  glowGold: {
    shadowColor: '#F4AD21',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 5,
  },
  drawer: {
    shadowColor: '#000000',
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 20,
  },
  modal: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.18,
    shadowRadius: 22,
    elevation: 16,
  },
};

export const crispLettering = {
  includeFontPadding: false,
  textBreakStrategy: 'simple' as const,
};

export const kioskTypography = {
  titleLg: {
    fontSize: 22,
    fontWeight: '800' as const,
    color: kioskColors.textPrimary,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800' as const,
    color: kioskColors.textPrimary,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '700' as const,
    color: kioskColors.textPrimary,
    letterSpacing: -0.15,
    includeFontPadding: false,
  },
  cardSubtext: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: kioskColors.textMuted,
    includeFontPadding: false,
  },
  badge: {
    fontSize: 11.5,
    fontWeight: '700' as const,
    letterSpacing: -0.1,
    includeFontPadding: false,
  },
  body: {
    fontSize: 13.5,
    color: kioskColors.textSecondary,
    lineHeight: 19,
    includeFontPadding: false,
  },
  caption: {
    fontSize: 11.5,
    color: kioskColors.textMuted,
    includeFontPadding: false,
  },
};

export const kioskIcons = {
  strokeWidth: 2.2,
  sizeXs: 12,
  sizeSm: 14,
  sizeMd: 16,
  sizeLg: 20,
  sizeXl: 24,
};

// UI/UX Pro Max Accessibility & Touch Ergonomics Constants
export const minTouchTarget = 48; // Minimum touch size in pixels for Kiosk touchscreens
export const hitSlopPill = { top: 10, bottom: 10, left: 10, right: 10 };
export const hitSlopButton = { top: 12, bottom: 12, left: 12, right: 12 };

// Spring physics config for smooth physical tactile micro-animations
export const springPressIn = {
  toValue: 0.96,
  useNativeDriver: true,
  speed: 28,
  bounciness: 4,
};

export const springPressOut = {
  toValue: 1,
  useNativeDriver: true,
  speed: 22,
  bounciness: 6,
};

