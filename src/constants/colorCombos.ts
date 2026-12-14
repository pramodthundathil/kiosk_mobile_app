// ── Curated Kiosk Color Combinations ──
// Sourced from official Excel Electrical Earthing design palette.
// Unified across Categories and Products on both Portrait and Landscape displays.

export interface KioskColorCombo {
  bg: string;          // Card background soft pastel tone
  arrowBg: string;     // Arrow / chevron circular button background
  borderColor: string; // Subtle card border
  accent: string;      // Accent / highlight color
  textColor: string;   // Card heading text color
  badgeBg?: string;    // Badge background
  badgeText?: string;  // Badge text
}

// A professional, international catalogue reads as ONE system: every product card
// shares the same clean white surface, hairline border and navy call-to-action.
// Variation comes from the product photography, not from rainbow card tints.
// The second combo is a subtle gold-accent variant used for highlighted items.
const BRAND_CARD: KioskColorCombo = {
  bg: '#FFFFFF',
  arrowBg: '#002581',     // Excel interactive navy
  borderColor: '#E3E6EC',
  accent: '#F4AD21',      // Excel gold
  textColor: '#0B1437',
  badgeBg: '#EEF1F8',
  badgeText: '#002581',
};

export const KIOSK_COLOR_COMBOS: KioskColorCombo[] = [BRAND_CARD];

/**
 * Get a deterministic, well-distributed color combination for dynamic items.
 * Uses index if available so adjacent items always alternate colors smoothly,
 * or hashes the ID/string if index is not provided.
 */
export const getColorCombo = (identifier?: string | number, index?: number): KioskColorCombo => {
  if (typeof index === 'number' && index >= 0) {
    return KIOSK_COLOR_COMBOS[index % KIOSK_COLOR_COMBOS.length];
  }
  if (typeof identifier === 'number') {
    return KIOSK_COLOR_COMBOS[Math.abs(identifier) % KIOSK_COLOR_COMBOS.length];
  }
  if (typeof identifier === 'string' && identifier.length > 0) {
    let hash = 0;
    for (let i = 0; i < identifier.length; i++) {
      hash = (hash << 5) - hash + identifier.charCodeAt(i);
      hash |= 0;
    }
    return KIOSK_COLOR_COMBOS[Math.abs(hash) % KIOSK_COLOR_COMBOS.length];
  }
  return KIOSK_COLOR_COMBOS[0];
};

/**
 * Pick a random color combo from the curated brand combinations
 */
export const getRandomColorCombo = (): KioskColorCombo => {
  const randomIndex = Math.floor(Math.random() * KIOSK_COLOR_COMBOS.length);
  return KIOSK_COLOR_COMBOS[randomIndex];
};
