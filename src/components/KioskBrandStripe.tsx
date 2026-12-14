import React from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useKioskResponsive } from '../hooks/useKioskResponsive';

/**
 * Thin gold signature stripe placed directly under every navy header.
 * Echoes the gold bar of the Excel Earthings logo so all screens share
 * the same branded top edge in both landscape and portrait.
 */
export const KioskBrandStripe: React.FC = () => {
  const { scaleSpacing } = useKioskResponsive();
  return (
    <LinearGradient
      colors={['#B9780C', '#F4AD21', '#FFBE55', '#F4AD21']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={{ height: scaleSpacing(3) }}
    />
  );
};

/** Brand header gradient (navy → interactive navy), left to right. */
export const KIOSK_HEADER_GRADIENT = ['#021663', '#002581'] as const;
