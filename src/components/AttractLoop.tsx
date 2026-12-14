import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Text,
  BackHandler,
  Modal,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  cancelAnimation,
  Easing,
  useReducedMotion,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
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

// 100% Guaranteed High-Resolution Offline Screensaver Assets (Bundled into app APK - never fail without internet)
// All bundled assets are formatted to standard Full HD (1920x1080 landscape, 1080x1920 portrait)
// to guarantee instant decoding and avoid GPU texture size limits (GL_MAX_TEXTURE_SIZE=2048) on Android TV.
const BUNDLED_LANDSCAPE_ASSETS = [
  require('../../assets/copper_rods_4k_ultra_hd.png'),
  require('../../assets/screensavers/screensaver_landscape_1.png'),
  require('../../assets/screensavers/screensaver_landscape_2.png'),
  require('../../assets/COPER.webp'),
];

const BUNDLED_PORTRAIT_ASSETS = [
  require('../../assets/screensavers/screensaver_portrait_1.png'),
  require('../../assets/screensavers/screensaver_portrait_2.png'),
  require('../../assets/screensavers/screensaver_portrait_3.png'),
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
];

export const AttractLoop: React.FC<AttractLoopProps> = ({
  metrics,
  onDismiss,
  screensavers: initialScreensavers,
  isActive = true,
}) => {
  // Use responsive metrics as single source of truth for kiosk orientation
  const isLandscape = metrics.isLandscape;
  const orientationParam = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';
  const defaultFallback = isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS;
  const reducedMotion = useReducedMotion();

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Filter initial screensavers strictly matching current orientation
  // Landscape kiosks ONLY display LANDSCAPE or BOTH; Portrait kiosks ONLY display PORTRAIT or BOTH
  const initialMatching = useMemo(() => {
    if (!initialScreensavers || initialScreensavers.length === 0) return null;
    const matching = initialScreensavers.filter((s) => {
      const ori = (s.orientation || '').toUpperCase();
      return ori === orientationParam || ori === 'BOTH';
    });
    if (matching.length === 0) return null;
    return matching.map((s) => ({
      ...s,
      duration_seconds: Number(s.duration_seconds || (s as any).duration) > 0 ? Number(s.duration_seconds || (s as any).duration) : 8,
      image: mediaCacheService.resolveCachedImageUri(s.image) || s.image,
      image_url: mediaCacheService.resolveCachedImageUri(s.image_url) || s.image_url,
    }));
  }, [initialScreensavers, orientationParam]);

  const [slides, setSlides] = useState<(KioskScreensaver | (Partial<KioskScreensaver> & { localAsset?: any }))[]>(
    initialMatching && initialMatching.length > 0 ? initialMatching : defaultFallback
  );
  const [failedUris, setFailedUris] = useState<Record<string, boolean>>({});
  const [loadedRemoteUris, setLoadedRemoteUris] = useState<Record<string, boolean>>({});

  // Base + Overlay crossfade architecture:
  // Base layer always displays current slide at opacity 1 underneath.
  // Overlay layer displays the incoming slide and smoothly crossfades from 0 to 1 on the UI thread.
  // When crossfade finishes, base layer is updated to the completed slide and overlay resets to 0.
  const [baseIndex, setBaseIndex] = useState<number>(0);
  const [incomingIndex, setIncomingIndex] = useState<number>(
    initialMatching && initialMatching.length > 1 ? 1 : defaultFallback.length > 1 ? 1 : 0
  );

  const isCrossfadingRef = useRef<boolean>(false);
  const slidesRef = useRef(slides);
  slidesRef.current = slides;

  const baseIndexRef = useRef<number>(0);
  baseIndexRef.current = baseIndex;

  const incomingIndexRef = useRef<number>(incomingIndex);
  incomingIndexRef.current = incomingIndex;

  // Reanimated UI-thread values for continuous 60/120fps crossfade
  const overlayOpacity = useSharedValue(0);
  const pulseOpacity = useSharedValue(0.7);

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.get(),
  }));

  const pulseAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.get(),
  }));

  // Touch prompt attention pulse animation - runs ONLY when screensaver is active
  useEffect(() => {
    if (!isActive || reducedMotion) {
      cancelAnimation(pulseOpacity);
      pulseOpacity.set(isActive ? 0.9 : 0.7);
      return;
    }
    pulseOpacity.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.bezier(0.23, 1, 0.32, 1) }),
          withTiming(0.65, { duration: 900, easing: Easing.bezier(0.23, 1, 0.32, 1) })
        ),
        -1,
        true
      )
    );
    return () => cancelAnimation(pulseOpacity);
  }, [isActive, pulseOpacity, reducedMotion]);

  // Preload all remote image assets into disk cache for offline use
  useEffect(() => {
    slides.forEach((s) => {
      const uri = s.image_url || s.image;
      if (uri && typeof uri === 'string' && uri.startsWith('http')) {
        mediaCacheService.cacheImage(uri).catch(() => {});
      }
    });
  }, [slides]);

  const applySlidesList = useCallback(
    (nextList: (KioskScreensaver | (Partial<KioskScreensaver> & { localAsset?: any }))[]) => {
      setSlides(nextList);
      slidesRef.current = nextList;
      setBaseIndex(0);
      baseIndexRef.current = 0;
      const nextIdx = nextList.length > 1 ? 1 : 0;
      setIncomingIndex(nextIdx);
      incomingIndexRef.current = nextIdx;
      overlayOpacity.set(0);
      isCrossfadingRef.current = false;
      setFailedUris({});
      setLoadedRemoteUris({});
    },
    [overlayOpacity]
  );

  // Update slides list helper with equality check so active slideshow is not needlessly restarted
  const updateSlidesFromList = useCallback(
    (items: KioskScreensaver[]) => {
      const targetOri = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';
      if (!items || items.length === 0) {
        if (slidesRef.current.length === 0) {
          applySlidesList(isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS);
        }
        return;
      }

      // Strictly filter screensavers matching current kiosk orientation
      // Landscape kiosks ONLY display LANDSCAPE or BOTH; Portrait kiosks ONLY display PORTRAIT or BOTH
      const matching = items.filter((s) => {
        const ori = (s.orientation || '').toUpperCase();
        return ori === targetOri || ori === 'BOTH';
      });

      if (matching.length === 0) {
        if (slidesRef.current.length === 0) {
          applySlidesList(isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS);
        }
        return;
      }

      const nextList = matching.map((s) => ({
        ...s,
        duration_seconds: Number(s.duration_seconds || (s as any).duration) > 0 ? Number(s.duration_seconds || (s as any).duration) : 8,
        image: mediaCacheService.resolveCachedImageUri(s.image) || s.image,
        image_url: mediaCacheService.resolveCachedImageUri(s.image_url) || s.image_url,
      }));

      // Check if slides content is unchanged before resetting active slide
      const currentList = slidesRef.current;
      const isSame =
        currentList.length === nextList.length &&
        nextList.every((item, idx) => {
          const cur = currentList[idx];
          if (!cur) return false;
          const curImg = cur.image_url || cur.image;
          const nextImg = item.image_url || item.image;
          return String(cur.id) === String(item.id) && curImg === nextImg;
        });

      if (isSame) {
        return;
      }

      applySlidesList(nextList);
    },
    [isLandscape, applySlidesList]
  );

  // Sync slides on initialScreensavers or orientation change
  // Fully preserves previously downloaded screensavers when internet is disconnected!
  useEffect(() => {
    let isMounted = true;
    const targetOri = isLandscape ? 'LANDSCAPE' : 'PORTRAIT';

    const loadSlides = async () => {
      // 1. Ensure mediaCacheService initialized
      await mediaCacheService.initMediaCache().catch(() => {});

      if (initialScreensavers && initialScreensavers.length > 0) {
        if (isMounted) updateSlidesFromList(initialScreensavers);
      } else {
        // Load cached screensavers from local storage (works offline when internet is gone)
        const cached = await getCachedScreensavers(targetOri);
        if (isMounted && cached && cached.length > 0) {
          updateSlidesFromList(cached);
        }
      }

      // Proactively refresh live screensavers from https://excel.byteboot.in in background
      try {
        const fetched = await fetchScreensavers(targetOri);
        if (isMounted && fetched && fetched.length > 0) {
          updateSlidesFromList(fetched);
          return;
        }
      } catch (e) {
        console.warn('[AttractLoop] Direct fetch notice:', e);
      }

      // If all else fails, use guaranteed bundled high-resolution offline assets
      if (isMounted && slidesRef.current.length === 0) {
        const fallbackList = isLandscape ? DEFAULT_LANDSCAPE_SCREENSAVERS : DEFAULT_PORTRAIT_SCREENSAVERS;
        setSlides(fallbackList);
        slidesRef.current = fallbackList;
      }
    };

    loadSlides();

    // Subscribe to content sync events (Force Sync & periodic 3h sync)
    const unsubscribeSync = syncService.onContentSynced(() => {
      getCachedScreensavers(targetOri).then((cached) => {
        if (isMounted && cached && cached.length > 0) {
          console.log(`[AttractLoop] Content sync event received ${cached.length} screensavers, updating display.`);
          updateSlidesFromList(cached);
        }
      });
    });

    return () => {
      isMounted = false;
      unsubscribeSync();
    };
  }, [initialScreensavers, isLandscape, updateSlidesFromList]);

  // Subscribe to mediaCacheService when background downloads finish to immediately swap in local file:// URIs
  useEffect(() => {
    const unsubMedia = mediaCacheService.onMediaCached((remoteUrl, localUri) => {
      setSlides((prevSlides) => {
        let changed = false;
        const updated = prevSlides.map((s) => {
          const u = s.image_url || s.image;
          if (
            u === remoteUrl ||
            (typeof u === 'string' && u.split('?')[0] === remoteUrl.split('?')[0]) ||
            mediaCacheService.resolveCachedImageUri(u) === localUri
          ) {
            changed = true;
            return {
              ...s,
              image: localUri,
              image_url: localUri,
            };
          }
          return s;
        });
        if (changed) {
          slidesRef.current = updated;
          setFailedUris((prev) => {
            const next = { ...prev };
            delete next[remoteUrl];
            delete next[localUri];
            return next;
          });
          return updated;
        }
        return prevSlides;
      });
    });

    return () => unsubMedia();
  }, []);

  const getFallbackForIndex = useCallback(
    (index: number) => {
      const bundledList = isLandscape ? BUNDLED_LANDSCAPE_ASSETS : BUNDLED_PORTRAIT_ASSETS;
      return bundledList[((index % bundledList.length) + bundledList.length) % bundledList.length];
    },
    [isLandscape]
  );

  // Source resolver: prioritizes local bundled or cached file:// URIs for 100% offline display,
  // and allows live remote HTTPS URIs (from https://excel.byteboot.in) when online.
  // A bundled backdrop image sits underneath remote URIs so black frames NEVER appear while loading.
  const getSourceForIndex = useCallback(
    (index: number) => {
      const slideList = slidesRef.current;
      const safeFallback = getFallbackForIndex(index);

      if (!slideList || slideList.length === 0) return safeFallback;

      const slide = slideList[((index % slideList.length) + slideList.length) % slideList.length];
      if (!slide) return safeFallback;

      // 1. Direct local bundled asset (always 100% offline guaranteed)
      if (slide.localAsset) {
        return slide.localAsset;
      }

      // 2. Local or remote image URI
      const rawUri = slide.image_url || slide.image;
      if (rawUri) {
        if (typeof rawUri === 'number') {
          return rawUri;
        }
        if (typeof rawUri === 'string') {
          if (failedUris[rawUri]) {
            return safeFallback;
          }

          // Case A: rawUri is already file:// (previously downloaded offline asset)
          if (rawUri.startsWith('file://')) {
            return { uri: rawUri };
          }

          // Case B: Resolved to local disk file:// via mediaCacheService
          const localResolved = mediaCacheService.resolveCachedImageUri(rawUri);
          if (localResolved && localResolved.startsWith('file://')) {
            if (failedUris[localResolved]) {
              return safeFallback;
            }
            return { uri: localResolved };
          }

          // Case C: Live remote http/https URL (e.g. from https://excel.byteboot.in / S3)
          if (rawUri.startsWith('http://') || rawUri.startsWith('https://')) {
            return { uri: rawUri };
          }
        }
      }

      return safeFallback;
    },
    [getFallbackForIndex, failedUris]
  );

  // Reset overlay opacity only after baseIndex is committed and rendered by React
  // This guarantees ZERO visual snap, ZERO flicker, and ZERO glitch between slides!
  useEffect(() => {
    overlayOpacity.set(0);
    isCrossfadingRef.current = false;
  }, [baseIndex, overlayOpacity]);

  // Transition completion callback (called on JS thread after overlay reaches opacity 1)
  const handleTransitionFinished = useCallback(() => {
    if (!isMountedRef.current) return;
    const total = slidesRef.current.length;
    if (total <= 1) {
      isCrossfadingRef.current = false;
      overlayOpacity.set(0);
      return;
    }

    const completedIndex = incomingIndexRef.current;
    // 1. Stage the next incoming slide on the overlay layer
    const nextIdx = (completedIndex + 1) % total;
    setIncomingIndex(nextIdx);
    incomingIndexRef.current = nextIdx;

    // 2. Update base layer to the completed slide (overlay stays at opacity 1 until base paints)
    setBaseIndex(completedIndex);
    baseIndexRef.current = completedIndex;
  }, [overlayOpacity]);

  const handleTransitionCancelled = useCallback(() => {
    isCrossfadingRef.current = false;
  }, []);

  // Smooth UI-Thread Crossfade Transition (Emil Kowalski standard cubic bezier curve)
  const triggerSlideTransition = useCallback(() => {
    const total = slidesRef.current.length;
    if (total <= 1 || isCrossfadingRef.current) return;
    isCrossfadingRef.current = true;

    // 1000ms duration with ease-out cubic bezier for a luxurious, cinema-grade crossfade
    const animDuration = reducedMotion ? 200 : 1000;

    overlayOpacity.set(
      withTiming(
        1,
        {
          duration: animDuration,
          easing: Easing.bezier(0.23, 1, 0.32, 1),
        },
        (finished) => {
          'worklet';
          if (finished) {
            scheduleOnRN(handleTransitionFinished);
          } else {
            scheduleOnRN(handleTransitionCancelled);
          }
        }
      )
    );
  }, [
    overlayOpacity,
    reducedMotion,
    handleTransitionFinished,
    handleTransitionCancelled,
  ]);

  // Slideshow auto-advance timer: triggers transition based on active slide duration
  useEffect(() => {
    if (!isActive || slides.length <= 1) return;

    const currentSlide = slides[baseIndex % slides.length];
    const rawDur = Number(currentSlide?.duration_seconds || (currentSlide as any)?.duration);
    const displayDurationMs = (rawDur > 0 ? Math.max(2, rawDur) : 8) * 1000;

    const timer = setTimeout(() => {
      triggerSlideTransition();
    }, displayDurationMs);

    return () => clearTimeout(timer);
  }, [isActive, baseIndex, slides, triggerSlideTransition]);

  // Reset animation on deactivate and clear transient remote load errors on activate
  useEffect(() => {
    if (isActive) {
      setFailedUris({});
      setLoadedRemoteUris({});
    } else {
      cancelAnimation(overlayOpacity);
      overlayOpacity.set(0);
      isCrossfadingRef.current = false;
    }
    return () => {
      cancelAnimation(overlayOpacity);
    };
  }, [isActive, overlayOpacity]);

  // Dismiss screensaver if hardware Back button is pressed on remote / device
  useEffect(() => {
    if (!isActive) return;
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDismiss();
      return true;
    });
    return () => backSub.remove();
  }, [isActive, onDismiss]);

  const handleImageError = useCallback((source: any, idx: number) => {
    const rawUri = typeof source === 'object' && source?.uri ? source.uri : null;
    console.warn(`[AttractLoop] Notice loading slide at index ${idx}, falling back to offline asset:`, rawUri || source);
    if (rawUri) {
      setFailedUris((prev) => ({ ...prev, [rawUri]: true }));
    }
  }, []);

  const handleImageLoad = useCallback((source: any) => {
    const rawUri = typeof source === 'object' && source?.uri ? source.uri : null;
    if (rawUri && rawUri.startsWith('http')) {
      setLoadedRemoteUris((prev) => (prev[rawUri] ? prev : { ...prev, [rawUri]: true }));
    }
  }, []);

  if (!isActive) {
    return null;
  }

  const isUnloadedRemoteSource = (src: any): boolean =>
    typeof src === 'object' &&
    typeof src?.uri === 'string' &&
    src.uri.startsWith('http') &&
    !loadedRemoteUris[src.uri];

  const baseSource = getSourceForIndex(baseIndex);
  const incomingSource = getSourceForIndex(incomingIndex);
  const baseBackdrop = isUnloadedRemoteSource(baseSource) ? getFallbackForIndex(baseIndex) : null;
  const incomingBackdrop = isUnloadedRemoteSource(incomingSource) ? getFallbackForIndex(incomingIndex) : null;

  return (
    <Modal supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
      visible={Boolean(isActive)}
      transparent={true}
      animationType="none"
      statusBarTranslucent={true}
      navigationBarTranslucent={true}
      hardwareAccelerated={true}
      onRequestClose={onDismiss}
    >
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
            {/* Base Layer: Always displays current slide at full opacity underneath */}
            <View style={styles.layer} pointerEvents="none">
              {baseBackdrop && (
                <Image
                  source={baseBackdrop}
                  style={styles.fullscreenImage}
                  resizeMode="stretch"
                  fadeDuration={0}
                />
              )}
              <Image
                source={baseSource}
                style={styles.fullscreenImage}
                resizeMode="stretch"
                fadeDuration={0}
                onLoad={() => handleImageLoad(baseSource)}
                onError={() => handleImageError(baseSource, baseIndex)}
              />
            </View>

            {/* Overlay Layer: Crossfades incoming slide smoothly on top */}
            {slides.length > 1 && (
              <Animated.View style={[styles.layer, overlayAnimatedStyle]} pointerEvents="none">
                {incomingBackdrop && (
                  <Image
                    source={incomingBackdrop}
                    style={styles.fullscreenImage}
                    resizeMode="stretch"
                    fadeDuration={0}
                  />
                )}
                <Image
                  source={incomingSource}
                  style={styles.fullscreenImage}
                  resizeMode="stretch"
                  fadeDuration={0}
                  onLoad={() => handleImageLoad(incomingSource)}
                  onError={() => handleImageError(incomingSource, incomingIndex)}
                />
              </Animated.View>
            )}
          </View>

          {/* Clean, Floating Touch Prompt positioned comfortably above bottom screen edge */}
          <View style={[styles.floatingPromptContainer, { bottom: Math.max(32, metrics.scaleSpacing(36)) }]} pointerEvents="none">
            <Animated.View style={[styles.floatingPromptRow, pulseAnimatedStyle]}>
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
    </Modal>
  );
};

const styles = StyleSheet.create({
  touchArea: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  fullContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  imageWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  fullscreenImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  floatingPromptContainer: {
    position: 'absolute',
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
