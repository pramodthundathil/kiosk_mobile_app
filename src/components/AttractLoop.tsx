import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Text,
  Animated,
  Platform,
  BackHandler,
  Easing,
} from 'react-native';
import { Touchpad } from 'lucide-react-native';
import { KioskResponsiveMetrics, KioskScreensaver } from '../types/kiosk';
import { getCachedScreensavers, fetchScreensavers } from '../services/api';
import { mediaCacheService } from '../services/mediaCacheService';
import { syncService } from '../services/syncService';

interface AttractLoopProps {
  metrics: KioskResponsiveMetrics;
  onDismiss: () => void;
  screensavers?: KioskScreensaver[];
  isActive?: boolean;
}

// 100% Guaranteed Offline Fallback Assets (Bundled into app APK - never fail without internet)
const BUNDLED_LANDSCAPE_ASSETS = [
  require('../../assets/copper_rods_4k_ultra_hd.png'),
  require('../../assets/portrait_nature_footer.png'),
  require('../../assets/portrait_earth_header.png'),
  require('../../assets/COPER.webp'),
];

const BUNDLED_PORTRAIT_ASSETS = [
  require('../../assets/kiosk_cat_electrical_earthing.png'),
  require('../../assets/kiosk_cat_lightning_protection.png'),
  require('../../assets/kiosk_cat_cable_trays.png'),
  require('../../assets/kiosk_cat_electrical_enclosures.png'),
  require('../../assets/sidebar.png'),
];

const DEFAULT_LANDSCAPE_SCREENSAVERS: (Partial<KioskScreensaver> & { localAsset?: any })[] = [
  {
    id: 'bundled-l-1',
    title: 'Excel Earthing Showcase',
    duration_seconds: 8,
    orientation: 'LANDSCAPE',
    localAsset: BUNDLED_LANDSCAPE_ASSETS[0],
  },
  {
    id: 'bundled-l-2',
    title: 'Advanced Earthing Solutions',
    duration_seconds: 8,
    orientation: 'LANDSCAPE',
    localAsset: BUNDLED_LANDSCAPE_ASSETS[1],
  },
  {
    id: 'bundled-l-3',
    title: 'Infrastructure & Safety',
    duration_seconds: 8,
    orientation: 'LANDSCAPE',
    localAsset: BUNDLED_LANDSCAPE_ASSETS[2],
  },
  {
    id: 'bundled-l-4',
    title: 'Pure Copper Bonded Rods',
    duration_seconds: 8,
    orientation: 'LANDSCAPE',
    localAsset: BUNDLED_LANDSCAPE_ASSETS[3],
  },
];

const DEFAULT_PORTRAIT_SCREENSAVERS: (Partial<KioskScreensaver> & { localAsset?: any })[] = [
  {
    id: 'bundled-p-1',
    title: 'Excel Earthing Showcase',
    duration_seconds: 8,
    orientation: 'PORTRAIT',
    localAsset: BUNDLED_PORTRAIT_ASSETS[0],
  },
  {
    id: 'bundled-p-2',
    title: 'Safe & Reliable Grounding',
    duration_seconds: 8,
    orientation: 'PORTRAIT',
    localAsset: BUNDLED_PORTRAIT_ASSETS[1],
  },
  {
    id: 'bundled-p-3',
    title: 'Lightning Protection Systems',
    duration_seconds: 8,
    orientation: 'PORTRAIT',
    localAsset: BUNDLED_PORTRAIT_ASSETS[2],
  },
  {
    id: 'bundled-p-4',
    title: 'Heavy Duty Cable Trays',
    duration_seconds: 8,
    orientation: 'PORTRAIT',
    localAsset: BUNDLED_PORTRAIT_ASSETS[3],
  },
  {
    id: 'bundled-p-5',
    title: 'Electrical Enclosures',
    duration_seconds: 8,
    orientation: 'PORTRAIT',
    localAsset: BUNDLED_PORTRAIT_ASSETS[4],
  },
];

export const AttractLoop: React.FC<AttractLoopProps> = ({
  metrics,
  onDismiss,
  screensavers: initialScreensavers,
  isActive = true,
}) => {
  const { isLandscape } = metrics;
  const orientationParam = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';
  const defaultFallback = isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS;

  // Filter initial screensavers strictly matching current orientation
  const initialMatching = initialScreensavers
    ?.filter((s) => {
      const ori = (s.orientation || '').toUpperCase();
      return ori === orientationParam || ori === 'BOTH';
    })
    .map((s) => ({
      ...s,
      image: mediaCacheService.resolveCachedImageUri(s.image) || s.image,
      image_url: mediaCacheService.resolveCachedImageUri(s.image_url) || s.image_url,
    }));

  const [slides, setSlides] = useState<(KioskScreensaver | (Partial<KioskScreensaver> & { localAsset?: any }))[]>(
    initialMatching && initialMatching.length > 0 ? initialMatching : defaultFallback
  );
  const [failedUris, setFailedUris] = useState<Record<string, boolean>>({});

  // ── DUAL PERSISTENT BUFFER SLOTS ──
  // Slot 0 and Slot 1 ping-pong back and forth so the outgoing image NEVER unmounts
  // or disappears before the incoming image is 100% rendered and opaque.
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [topSlot, setTopSlot] = useState<0 | 1>(0);
  const [slideIdx0, setSlideIdx0] = useState<number>(0);
  const [slideIdx1, setSlideIdx1] = useState<number>(slides.length > 1 ? 1 : 0);

  const isTransitioningRef = useRef<boolean>(false);
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  // Smooth Crossfade Opacity Animations between Slot 0 and Slot 1
  const opacity0 = useRef(new Animated.Value(1)).current;
  const opacity1 = useRef(new Animated.Value(0)).current;

  // Subtle Attention Pulse for bottom touch prompt lettering
  const pulseAnim = useRef(new Animated.Value(0.7)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.65,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  // Preload all remote image assets into local disk cache immediately
  useEffect(() => {
    slides.forEach((s) => {
      const uri = s.image_url || s.image;
      if (uri && typeof uri === 'string' && uri.startsWith('http')) {
        mediaCacheService.cacheImage(uri).catch(() => {});
      }
    });
  }, [slides]);

  // Synchronize matching slides from props or disk cache without delay, and seamlessly update on sync
  useEffect(() => {
    let isMounted = true;
    const targetOri = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';

    const updateSlidesFromList = (items: KioskScreensaver[]) => {
      const matching = items.filter((s) => {
        const ori = (s.orientation || '').toUpperCase();
        return ori === targetOri || ori === 'BOTH';
      });
      if (matching.length > 0) {
        const resolved = matching.map((s) => ({
          ...s,
          image: mediaCacheService.resolveCachedImageUri(s.image) || s.image,
          image_url: mediaCacheService.resolveCachedImageUri(s.image_url) || s.image_url,
        }));
        setSlides(resolved);
        slidesRef.current = resolved;
        // Keep current slide index in bounds without jarring jump back to 0
        setSlideIdx0((prev) => prev % resolved.length);
        setSlideIdx1((prev) =>
          resolved.length > 1 ? (prev % resolved.length === 0 ? 1 : prev % resolved.length) : 0
        );
      } else {
        const fallback = isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS;
        setSlides(fallback);
        slidesRef.current = fallback;
        setSlideIdx0(0);
        setSlideIdx1(fallback.length > 1 ? 1 : 0);
      }
    };

    if (initialScreensavers && initialScreensavers.length > 0) {
      updateSlidesFromList(initialScreensavers);
    } else {
      // If initialScreensavers is empty or not passed, load cached screensavers from disk immediately
      getCachedScreensavers(targetOri).then(async (cached) => {
        if (isMounted && cached && cached.length > 0) {
          updateSlidesFromList(cached);
        } else {
          // No screensavers in cache! Actively download real screensavers from backend
          try {
            const fetched = await fetchScreensavers(targetOri);
            if (isMounted && fetched && fetched.length > 0) {
              updateSlidesFromList(fetched);
            }
          } catch (e) {
            console.warn('[AttractLoop] Direct fetch notice:', e);
          }
        }
      });
    }

    // Subscribe to content sync events so 3-hour sync and force sync update screensavers automatically
    const unsubscribeSync = syncService.onContentSynced(() => {
      getCachedScreensavers(targetOri).then((cached) => {
        if (isMounted && cached && cached.length > 0) {
          updateSlidesFromList(cached);
        }
      });
    });

    return () => {
      isMounted = false;
      unsubscribeSync();
    };
  }, [initialScreensavers, isLandscape]);

  // Resolve a safe, guaranteed-to-render image source for a given slide index
  const getSourceForIndex = useCallback(
    (idx: number): any => {
      const slideList = slidesRef.current;
      const bundledList = isLandscape ? BUNDLED_LANDSCAPE_ASSETS : BUNDLED_PORTRAIT_ASSETS;
      const fallbackSource = bundledList[((idx % bundledList.length) + bundledList.length) % bundledList.length];

      if (!slideList || slideList.length === 0) {
        return fallbackSource;
      }

      const safeIdx = ((idx % slideList.length) + slideList.length) % slideList.length;
      const slide = slideList[safeIdx] as any;
      if (!slide) return fallbackSource;

      // If slide is a bundled localAsset
      if (slide.localAsset) {
        return slide.localAsset;
      }

      const raw = slide.image_url || slide.image;
      if (typeof raw === 'number') {
        return raw;
      }

      if (raw && typeof raw === 'string') {
        if (failedUris[raw]) {
          return fallbackSource;
        }

        const resolved = mediaCacheService.resolveCachedImageUri(raw);
        if (resolved && (resolved.startsWith('file://') || resolved.startsWith('data:'))) {
          return { uri: resolved };
        }

        if (resolved && typeof resolved === 'string') {
          if (failedUris[resolved]) {
            return fallbackSource;
          }
          return { uri: resolved };
        }
      }

      return fallbackSource;
    },
    [isLandscape, failedUris]
  );

  // Smooth Crossfade Transition (zero black gap, fully fit to screen, no overflow, no contain)
  const triggerSlideTransition = useCallback(() => {
    const slideList = slidesRef.current;
    if (slideList.length <= 1 || isTransitioningRef.current) return;

    isTransitioningRef.current = true;

    if (activeSlot === 0) {
      // Transitioning: Slot 0 (outgoing) -> Slot 1 (incoming)
      setTopSlot(1);

      // Prepare Slot 1 initial state before animation
      opacity1.setValue(0);
      opacity0.setValue(1);

      // Smooth Crossfade: Slot 1 fades in over Slot 0
      Animated.timing(opacity1, {
        toValue: 1,
        duration: 800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        setActiveSlot(1);
        isTransitioningRef.current = false;

        // Reset Slot 0 behind Slot 1
        opacity0.setValue(0);

        // Pre-decode next slide in Slot 0 during the entire duration of Slot 1
        setSlideIdx0((slideIdx1 + 1) % slideList.length);
      });
    } else {
      // Transitioning: Slot 1 (outgoing) -> Slot 0 (incoming)
      setTopSlot(0);

      // Prepare Slot 0 initial state before animation
      opacity0.setValue(0);
      opacity1.setValue(1);

      // Smooth Crossfade: Slot 0 fades in over Slot 1
      Animated.timing(opacity0, {
        toValue: 1,
        duration: 800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        setActiveSlot(0);
        isTransitioningRef.current = false;

        // Reset Slot 1 behind Slot 0
        opacity1.setValue(0);

        // Pre-decode next slide in Slot 1 during the entire duration of Slot 0
        setSlideIdx1((slideIdx0 + 1) % slideList.length);
      });
    }
  }, [activeSlot, slideIdx0, slideIdx1, opacity0, opacity1]);

  // Slideshow auto-advance timer:
  // Automatically triggers transition based on current active slide's duration_seconds (default 8-10s)
  useEffect(() => {
    if (!isActive || slides.length <= 1) return;

    const currentSlideIndex = activeSlot === 0 ? slideIdx0 : slideIdx1;
    const currentSlide = slides[currentSlideIndex % slides.length];
    const displayDurationMs = (currentSlide?.duration_seconds || 8) * 1000;

    const timer = setTimeout(() => {
      triggerSlideTransition();
    }, displayDurationMs);

    return () => clearTimeout(timer);
  }, [isActive, activeSlot, slideIdx0, slideIdx1, slides, triggerSlideTransition]);

  // Dismiss screensaver if hardware Back button is pressed on remote / device
  useEffect(() => {
    if (!isActive) return;
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDismiss();
      return true; // handled
    });
    return () => backSub.remove();
  }, [isActive, onDismiss]);

  const source0 = getSourceForIndex(slideIdx0);
  const source1 = getSourceForIndex(slideIdx1);

  const handleImageError = useCallback((source: any, slot: number) => {
    const rawUri = typeof source === 'object' && source?.uri ? source.uri : null;
    console.warn(`[AttractLoop] Notice loading slide in slot ${slot}, falling back to offline asset:`, rawUri || source);
    if (rawUri) {
      setFailedUris((prev) => ({ ...prev, [rawUri]: true }));
    }
  }, []);

  // Fully fit and totally stretch to screen with resizeMode="stretch" (zero overflow, zero black gap, edge-to-edge)
  const renderSlot0 = () => (
    <Animated.View
      key="buffer-slot-0"
      style={[
        styles.slotLayer,
        {
          opacity: opacity0,
          zIndex: topSlot === 0 ? 2 : 1,
          elevation: topSlot === 0 ? 2 : 1,
        },
      ]}
      pointerEvents="none"
    >
      <Image
        source={source0}
        style={styles.fullscreenImage}
        resizeMode="stretch"
        fadeDuration={0}
        onError={() => handleImageError(source0, 0)}
      />
    </Animated.View>
  );

  const renderSlot1 = () => (
    <Animated.View
      key="buffer-slot-1"
      style={[
        styles.slotLayer,
        {
          opacity: opacity1,
          zIndex: topSlot === 1 ? 2 : 1,
          elevation: topSlot === 1 ? 2 : 1,
        },
      ]}
      pointerEvents="none"
    >
      <Image
        source={source1}
        style={styles.fullscreenImage}
        resizeMode="stretch"
        fadeDuration={0}
        onError={() => handleImageError(source1, 1)}
      />
    </Animated.View>
  );

  // When inactive: keep slot 0 mounted and pre-decoded in GPU memory at opacity 0
  // so the screensaver can appear instantaneously with zero black flash or back-screen latency
  if (!isActive) {
    return (
      <View
        style={[
          styles.touchArea,
          {
            opacity: 0,
            zIndex: -1,
            elevation: -1,
          },
        ]}
        pointerEvents="none"
      >
        <View style={styles.imageWrapper}>
          {renderSlot0()}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.touchArea} pointerEvents="auto">
      <TouchableOpacity
        activeOpacity={1}
        onPress={onDismiss}
        style={styles.touchArea}
        focusable={true}
        hasTVPreferredFocus={true}
        accessible={true}
        accessibilityLabel="Touch screen to explore"
      >
        <View style={styles.fullContainer}>
          <View style={styles.imageWrapper}>
            {topSlot === 1 ? (
              <>
                {renderSlot0()}
                {renderSlot1()}
              </>
            ) : (
              <>
                {renderSlot1()}
                {renderSlot0()}
              </>
            )}
          </View>

          {/* Clean, Unboxed Floating Touch Prompt - High-Contrast Lettering with Deep Shadow */}
          <View style={styles.floatingPromptContainer} pointerEvents="none">
            <Animated.View style={[styles.floatingPromptRow, { opacity: pulseAnim }]}>
              <Touchpad
                size={metrics.scaleFont(16, 14)}
                color="#FFFFFF"
                strokeWidth={2.4}
                style={styles.promptIcon}
              />
              <Text
                style={[
                  styles.floatingPromptText,
                  { fontSize: metrics.scaleFont(15, 13) },
                ]}
              >
                TOUCH SCREEN TO EXPLORE
              </Text>
            </Animated.View>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  touchArea: {
    ...StyleSheet.absoluteFill,
    zIndex: 99999,
    elevation: 99999,
  },
  fullContainer: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  imageWrapper: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  slotLayer: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  fullscreenImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  floatingPromptContainer: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100000,
  },
  floatingPromptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  promptIcon: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
    elevation: 6,
  },
  floatingPromptText: {
    color: '#FFFFFF',
    fontWeight: '900',
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
    includeFontPadding: false,
  },
});
