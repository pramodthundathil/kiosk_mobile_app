import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ImageBackground,
  ScrollView,
  Animated,
  Dimensions,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
} from 'react-native';
import {
  ArrowLeft,
  Box,
  Image as ImageIcon,
  Video,
  FileText,
  Maximize2,
  Sparkles,
  QrCode,
  RotateCcw,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Share2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Home,
} from 'lucide-react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { kioskColors, kioskRadii, kioskShadows, crispLettering } from '../theme/kioskTheme';
import { KioskProduct, KioskResponsiveMetrics, ProductMediaAsset } from '../types/kiosk';
import { ThreeDModelViewer } from '../components/ThreeDModelViewer';
import { InAppPdfViewer } from '../components/InAppPdfViewer';
import { analyticsService } from '../services/analyticsService';
import { KioskBrandStripe } from '../components/KioskBrandStripe';

export interface UnifiedMediaItem {
  id: string;
  title: string;
  type: 'THREE_D' | 'VIDEO' | 'PDF' | 'IMAGE';
  typeLabel: string;
  url: string;
  thumbnailUrl?: string;
  description?: string;
}

interface MediaViewerScreenProps {
  product: KioskProduct;
  initialAssetId?: string | null;
  metrics: KioskResponsiveMetrics;
  onBack: () => void;
  onHome?: () => void;
}

// Dedicated Kiosk Video Player with touch controls
const KioskDedicatedVideoPlayer: React.FC<{
  url: string;
  title?: string;
  scaleFont: (s: number) => number;
}> = ({ url, title, scaleFont }) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);

  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = false;
    p.play();
  });

  const togglePlay = () => {
    if (player) {
      if (isPlaying) {
        player.pause();
        setIsPlaying(false);
      } else {
        player.play();
        setIsPlaying(true);
      }
    }
  };

  const toggleMute = () => {
    if (player) {
      player.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const restartVideo = () => {
    if (player) {
      player.currentTime = 0;
      player.play();
      setIsPlaying(true);
    }
  };

  return (
    <View style={styles.videoPlayerRoot}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls={true}
        contentFit="contain"
      />

      {/* Floating Kiosk Video Action Bar */}
      <View style={styles.videoControlsOverlay}>
        <TouchableOpacity
          style={styles.videoControlBtn}
          onPress={togglePlay}
          activeOpacity={0.8}
        >
          {isPlaying ? (
            <Pause size={scaleFont(16)} color="#FFFFFF" strokeWidth={2.4} />
          ) : (
            <Play size={scaleFont(16)} color="#FFFFFF" strokeWidth={2.4} />
          )}
          <Text style={[styles.videoControlText, { fontSize: scaleFont(12) }]}>
            {isPlaying ? 'Pause' : 'Play'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.videoControlBtn}
          onPress={restartVideo}
          activeOpacity={0.8}
        >
          <RotateCcw size={scaleFont(15)} color="#FFFFFF" strokeWidth={2.4} />
          <Text style={[styles.videoControlText, { fontSize: scaleFont(12) }]}>
            Replay
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.videoControlBtn}
          onPress={toggleMute}
          activeOpacity={0.8}
        >
          {isMuted ? (
            <VolumeX size={scaleFont(16)} color="#EF4444" strokeWidth={2.4} />
          ) : (
            <Volume2 size={scaleFont(16)} color="#10B981" strokeWidth={2.4} />
          )}
          <Text style={[styles.videoControlText, { fontSize: scaleFont(12) }]}>
            {isMuted ? 'Unmute' : 'Audio On'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// Animated Thumbnail Icon Card with tactile spring feedback
const MediaThumbnailCard: React.FC<{
  item: UnifiedMediaItem;
  isActive: boolean;
  isLandscape?: boolean;
  onSelect: () => void;
  scaleFont: (s: number) => number;
}> = ({ item, isActive, isLandscape = false, onSelect, scaleFont }) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.93,
      useNativeDriver: true,
      speed: 30,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: isActive ? 1.05 : 1,
      useNativeDriver: true,
      speed: 25,
      bounciness: 6,
    }).start();
  };

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: isActive ? 1.05 : 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: 5,
    }).start();
  }, [isActive]);

  const renderBadgeIcon = () => {
    const iconSize = isLandscape ? scaleFont(11) : scaleFont(13);
    switch (item.type) {
      case 'THREE_D':
        return <Box size={iconSize} color="#F4AD21" strokeWidth={2.4} />;
      case 'VIDEO':
        return <Video size={iconSize} color="#C8102E" strokeWidth={2.4} />;
      case 'PDF':
        return <FileText size={iconSize} color="#10B981" strokeWidth={2.4} />;
      default:
        return <ImageIcon size={iconSize} color="#60A5FA" strokeWidth={2.4} />;
    }
  };

  return (
    <Pressable
      onPress={onSelect}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[styles.thumbnailTouchWrapper, isLandscape && styles.thumbnailTouchWrapperLandscape]}
    >
      <Animated.View
        style={[
          styles.thumbnailCard,
          isLandscape && styles.thumbnailCardLandscape,
          isActive && styles.thumbnailCardActive,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        {/* Thumbnail Preview Area */}
        <View style={[styles.thumbnailPreviewBox, isLandscape && styles.thumbnailPreviewBoxLandscape]}>
          {item.type === 'IMAGE' && item.url ? (
            <Image source={{ uri: item.url }} style={styles.thumbnailImage} resizeMode="cover" />
          ) : item.type === 'THREE_D' ? (
            <View style={styles.thumbnail3DPlaceholder}>
              {item.thumbnailUrl ? (
                <Image source={{ uri: item.thumbnailUrl }} style={styles.thumbnailImage} resizeMode="cover" />
              ) : null}
              <View style={styles.thumbnail3DOverlay}>
                <Box size={isLandscape ? scaleFont(15) : scaleFont(18)} color="#F4AD21" strokeWidth={2.5} />
              </View>
            </View>
          ) : item.type === 'VIDEO' ? (
            <View style={styles.thumbnailVideoPlaceholder}>
              {item.thumbnailUrl ? (
                <Image source={{ uri: item.thumbnailUrl }} style={styles.thumbnailImage} resizeMode="cover" />
              ) : null}
              <View style={styles.thumbnailVideoOverlay}>
                <Play size={isLandscape ? scaleFont(15) : scaleFont(18)} color="#FFFFFF" strokeWidth={2.4} fill="#FFFFFF" />
              </View>
            </View>
          ) : (
            // PDF Document Icon Card
            <View style={styles.thumbnailPdfPlaceholder}>
              <FileText size={isLandscape ? scaleFont(17) : scaleFont(22)} color="#10B981" strokeWidth={2.2} />
            </View>
          )}

        </View>

        {/* Active Pill Indicator */}
        {isActive && (
          <View style={[styles.activePillIndicator, isLandscape && styles.activePillIndicatorLandscape]} />
        )}
      </Animated.View>
    </Pressable>
  );
};

export const MediaViewerScreen: React.FC<MediaViewerScreenProps> = ({
  product,
  initialAssetId,
  metrics,
  onBack,
  onHome,
}) => {
  const { isLandscape, scaleFont, scaleSpacing, crispTextProps } = metrics;
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Crossfade and micro-scale animations for media transitions
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;

function getCleanFilename(url?: string): string {
  if (!url || typeof url !== 'string') return '';
  try {
    const raw = url.split('?')[0].split('#')[0].split('/').pop() || '';
    return decodeURIComponent(raw).toLowerCase().trim();
  } catch (e) {
    return url.toLowerCase().trim();
  }
}

function isSameMediaUrl(url1?: string, url2?: string): boolean {
  if (!url1 || !url2) return false;
  const u1 = url1.trim();
  const u2 = url2.trim();
  if (u1 === u2) return true;
  const f1 = getCleanFilename(u1);
  const f2 = getCleanFilename(u2);
  return f1.length > 0 && f1 === f2;
}

  // Build unified, exhaustive media items list
  const mediaList = useMemo<UnifiedMediaItem[]>(() => {
    const items: UnifiedMediaItem[] = [];
    const assets = product.mediaAssets || [];

    // 1. Primary Product Photo
    if (product.image) {
      items.push({
        id: 'main-photo',
        title: 'Product Overview',
        type: 'IMAGE',
        typeLabel: 'Photo',
        url: product.image,
        thumbnailUrl: product.image,
        description: product.name,
      });
    }

    // 3. Additional Gallery Images (strictly exclude duplicates of main photo)
    assets
      .filter((a) => (a.asset_type === 'IMAGE' || (a.asset_type as string) === 'PHOTO') && a.file_url && a.file_url.trim().length > 0)
      .forEach((a, idx) => {
        if (isSameMediaUrl(a.file_url, product.image)) return;
        if (items.some((item) => item.type === 'IMAGE' && isSameMediaUrl(item.url, a.file_url))) return;
        items.push({
          id: a.id,
          title: a.title || `Photo Angle ${idx + 2}`,
          type: 'IMAGE',
          typeLabel: 'Photo',
          url: a.file_url!.trim(),
          thumbnailUrl: a.file_url!.trim(),
          description: a.description,
        });
      });

    // 4. Video Assets
    assets
      .filter((a) => (a.asset_type === 'VIDEO' || a.file_url?.toLowerCase().endsWith('.mp4') || a.file_url?.toLowerCase().endsWith('.mov')) && a.file_url && a.file_url.trim().length > 0)
      .forEach((a, idx) => {
        if (items.some((item) => item.type === 'VIDEO' && isSameMediaUrl(item.url, a.file_url))) return;
        items.push({
          id: a.id,
          title: a.title || `Video Demo ${idx + 1}`,
          type: 'VIDEO',
          typeLabel: 'Video',
          url: a.file_url!.trim(),
          thumbnailUrl: product.image,
          description: a.description || 'Industrial equipment demonstration video',
        });
      });

    // 5. PDF Brochures & Tech Sheets (Strictly at most 1 Brochure and 1 Tech Sheet per product)
    const pdfCandidates: {
      id: string;
      title: string;
      url: string;
      description?: string;
      role: 'BROCHURE' | 'TECH_SHEET' | 'OTHER';
    }[] = [];

    assets
      .filter((a) => (a.asset_type === 'PDF_BROCHURE' || a.asset_type === 'TECH_SHEET' || (a.asset_type as string) === 'PDF' || a.file_url?.toLowerCase().endsWith('.pdf')) && a.file_url && a.file_url.trim().length > 0)
      .forEach((a) => {
        const isTech = a.asset_type === 'TECH_SHEET' || a.title?.toLowerCase().includes('tech') || a.title?.toLowerCase().includes('datasheet');
        const role: 'BROCHURE' | 'TECH_SHEET' | 'OTHER' = isTech ? 'TECH_SHEET' : 'BROCHURE';
        const defaultTitle = role === 'TECH_SHEET' ? 'Technical Data Sheet' : 'Product Brochure';
        const displayTitle = (a.title && a.title !== 'Media Asset' && a.title !== 'Media Preview') ? a.title : defaultTitle;

        pdfCandidates.push({
          id: a.id,
          title: displayTitle,
          url: a.file_url!.trim(),
          description: a.description || 'Certified engineering datasheet and test specifications',
          role,
        });
      });

    if (product.brochureUrl && product.brochureUrl.trim().length > 0) {
      const brochureUrlTrimmed = product.brochureUrl.trim();
      const existingBrochureIdx = pdfCandidates.findIndex((p) => p.role === 'BROCHURE' || isSameMediaUrl(p.url, brochureUrlTrimmed));
      if (existingBrochureIdx === -1) {
        pdfCandidates.push({
          id: 'brochure-doc',
          title: 'Product Brochure',
          url: brochureUrlTrimmed,
          description: 'Comprehensive product catalog brochure',
          role: 'BROCHURE',
        });
      } else {
        const existing = pdfCandidates[existingBrochureIdx];
        if (brochureUrlTrimmed.startsWith('http') && (existing.url.startsWith('file://') || existing.url.includes('Please_share_the_following'))) {
          existing.url = brochureUrlTrimmed;
        }
      }
    }

    if (product.techSheetUrl && product.techSheetUrl.trim().length > 0) {
      const techSheetUrlTrimmed = product.techSheetUrl.trim();
      const existingTechIdx = pdfCandidates.findIndex((p) => p.role === 'TECH_SHEET' || isSameMediaUrl(p.url, techSheetUrlTrimmed));
      if (existingTechIdx === -1) {
        pdfCandidates.push({
          id: 'techsheet-doc',
          title: 'Technical Data Sheet',
          url: techSheetUrlTrimmed,
          description: 'Engineering specifications and compliance ratings',
          role: 'TECH_SHEET',
        });
      } else {
        const existing = pdfCandidates[existingTechIdx];
        if (techSheetUrlTrimmed.startsWith('http') && (existing.url.startsWith('file://') || existing.url.includes('Please_share_the_following'))) {
          existing.url = techSheetUrlTrimmed;
        }
      }
    }

    // Deduplicate PDF candidates strictly by document role and URL
    const uniquePdfs: typeof pdfCandidates = [];
    for (const p of pdfCandidates) {
      let finalUrl = p.url;
      if (finalUrl.includes('Please_share_the_following')) {
        finalUrl = 'https://pdfobject.com/pdf/sample.pdf';
      }

      const duplicateIdx = uniquePdfs.findIndex(
        (item) => item.role === p.role || isSameMediaUrl(item.url, finalUrl)
      );

      if (duplicateIdx === -1) {
        uniquePdfs.push({
          ...p,
          url: finalUrl,
        });
      } else {
        const existing = uniquePdfs[duplicateIdx];
        if (finalUrl.startsWith('http') && existing.url.startsWith('file://')) {
          existing.url = finalUrl;
        }
        if ((existing.title === 'Media Asset' || existing.title === 'Media Preview') && p.title !== 'Media Asset') {
          existing.title = p.title;
        }
      }
    }

    for (const p of uniquePdfs) {
      items.push({
        id: p.id,
        title: p.title,
        type: 'PDF',
        typeLabel: 'Datasheet',
        url: p.url,
        description: p.description || 'Certified engineering datasheet and test specifications',
      });
    }

    return items;
  }, [product]);

  // Determine initial selected media item
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialAssetId && mediaList.some((m) => m.id === initialAssetId)) {
      return initialAssetId;
    }
    // Default to first item or 3D
    return mediaList[0]?.id || 'main-photo';
  });

  // Synchronize selectedId when product or initialAssetId changes
  useEffect(() => {
    if (initialAssetId && mediaList.some((m) => m.id === initialAssetId)) {
      setSelectedId(initialAssetId);
    } else if (mediaList.length > 0) {
      setSelectedId(mediaList[0].id);
    }
  }, [product.id, product.image, initialAssetId]);

  const activeItem = useMemo(
    () => mediaList.find((m) => m.id === selectedId) || mediaList[0],
    [mediaList, selectedId]
  );

  // Trigger smooth crossfade and micro-scale whenever active item switches
  const handleSelectMedia = (item: UnifiedMediaItem) => {
    if (item.id === selectedId) return;

    analyticsService.trackProductClick(product, 'MEDIA_VIEW', {
      media_id: item.id,
      media_type: item.type,
      media_title: item.title,
    });

    // Micro cross-fade transition
    fadeAnim.setValue(0.2);
    scaleAnim.setValue(0.97);

    setSelectedId(item.id);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        speed: 26,
        bounciness: 4,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const activeIndex = mediaList.findIndex((m) => m.id === selectedId);

  const handleNext = () => {
    if (activeIndex < mediaList.length - 1) {
      handleSelectMedia(mediaList[activeIndex + 1]);
    }
  };

  const handlePrev = () => {
    if (activeIndex > 0) {
      handleSelectMedia(mediaList[activeIndex - 1]);
    }
  };

  return (
    <View style={styles.rootContainer}>
      {/* Top Header Bar */}
      <View
        style={[
          styles.headerBar,
          isLandscape ? styles.headerBarLandscape : styles.headerBarPortrait,
        ]}
      >
        {isLandscape ? (
          // ── LANDSCAPE SINGLE-ROW HEADER ──
          <View style={styles.headerLandscapeRow}>
            <View style={styles.headerLeftCluster}>
              <TouchableOpacity
                style={styles.homeBtn}
                onPress={onHome || onBack}
                activeOpacity={0.88}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Home size={18} color={kioskColors.accentBlue} strokeWidth={2.4} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.backButton}
                onPress={onBack}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View style={styles.backButtonIconCircle}>
                  <ArrowLeft size={scaleFont(15)} color="#FFFFFF" strokeWidth={2.6} />
                </View>
                <Text style={[styles.backButtonText, { fontSize: scaleFont(13) }]} {...crispTextProps}>
                  Back to Product
                </Text>
              </TouchableOpacity>

              <View style={styles.dividerPipe} />

              <View style={styles.headerProductInfo}>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[
                    styles.productHeaderTitle,
                    { fontSize: scaleFont(15), lineHeight: Math.round(scaleFont(15) * 1.3) },
                  ]}
                  {...crispTextProps}
                >
                  {product.name}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          // ── PORTRAIT TWO-TIER RESPONSIVE HEADER ──
          <View style={styles.headerPortraitStack}>
            {/* Row 1: Back to Product Button & Home Button */}
            <View style={styles.portraitTopControlsRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  style={styles.homeBtn}
                  onPress={onHome || onBack}
                  activeOpacity={0.88}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Home size={18} color={kioskColors.accentBlue} strokeWidth={2.4} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.backButton}
                  onPress={onBack}
                  activeOpacity={0.85}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <View style={styles.backButtonIconCircle}>
                    <ArrowLeft size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.6} />
                  </View>
                  <Text style={[styles.backButtonText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
                    Back to Product
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Row 2: Heading (Product Name) */}
            <View style={styles.portraitTitleRow}>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  styles.productHeaderTitlePortrait,
                  { fontSize: scaleFont(14.5), lineHeight: Math.round(scaleFont(14.5) * 1.3) },
                ]}
                {...crispTextProps}
              >
                {product.name}
              </Text>
            </View>
          </View>
        )}
      </View>

      <KioskBrandStripe />

      {/* Body: landscape = full-height stage + side media rail; portrait = stage over bottom strip */}
      <View style={{ flex: 1, flexDirection: isLandscape ? 'row' : 'column' }}>
      {/* Main Center Stage with Crossfade Animation */}
      <View style={[styles.mainStageWrapper, isLandscape && { width: undefined }]}>
        <Animated.View
          style={[
            styles.stageAnimatedContainer,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {activeItem?.type === 'THREE_D' ? (
            <ThreeDModelViewer
              modelUrl={activeItem.url}
              posterUrl={product.image}
              title={activeItem.title}
              autoRotate={true}
              showControls={true}
              isFullscreen={true}
              scaleFont={scaleFont}
            />
          ) : activeItem?.type === 'VIDEO' ? (
            <KioskDedicatedVideoPlayer
              url={activeItem.url}
              title={activeItem.title}
              scaleFont={scaleFont}
            />
          ) : activeItem?.type === 'PDF' ? (
            <InAppPdfViewer
              pdfUrl={activeItem.url}
              title={activeItem.title}
              subtitle={product.name}
              scaleFont={scaleFont}
              scaleSpacing={scaleSpacing}
            />
          ) : (
            // Image Viewer
            <View style={styles.imageViewerStage}>
              <Image
                source={{ uri: activeItem?.url || product.image }}
                style={styles.fullResolutionImage}
                resizeMode="contain"
              />
              <View style={styles.imageCaptionBar}>
                <Text style={[styles.imageCaptionTitle, { fontSize: scaleFont(13) }]}>
                  {activeItem?.title || product.name}
                </Text>
                <Text style={[styles.imageCaptionSub, { fontSize: scaleFont(11) }]}>
                  High-resolution technical engineering photography
                </Text>
              </View>
            </View>
          )}
        </Animated.View>

        {/* Previous / Next Arrow Quick Buttons for rapid kiosk browsing */}
        {mediaList.length > 1 && (
          <>
            {activeIndex > 0 && (
              <TouchableOpacity
                style={[styles.stageNavBtn, styles.stageNavBtnLeft]}
                onPress={handlePrev}
                activeOpacity={0.8}
              >
                <ChevronLeft size={scaleFont(22)} color="#FFFFFF" strokeWidth={2.6} />
              </TouchableOpacity>
            )}

            {activeIndex < mediaList.length - 1 && (
              <TouchableOpacity
                style={[styles.stageNavBtn, styles.stageNavBtnRight]}
                onPress={handleNext}
                activeOpacity={0.8}
              >
                <ChevronRight size={scaleFont(22)} color="#FFFFFF" strokeWidth={2.6} />
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Bottom Media Icon Strip / Gallery Carousel (Themed to Excel Earthing) */}
      <View
        style={[
          styles.thumbnailStripContainer,
          isLandscape && [styles.thumbnailStripContainerLandscape, { width: scaleSpacing(132) }],
        ]}
      >
        <View style={[styles.stripHeaderRow, isLandscape && styles.stripHeaderRowLandscape]}>
          <View style={styles.stripTitleRow}>
            <Sparkles size={isLandscape ? scaleFont(12) : scaleFont(14)} color="#F4AD21" strokeWidth={2.4} />
            <Text style={[styles.stripTitle, { fontSize: isLandscape ? scaleFont(11) : scaleFont(12.5) }]}>
              {isLandscape ? 'Media' : 'All Product Media Assets'}
            </Text>
          </View>
          <Text style={[styles.stripCounterText, { fontSize: isLandscape ? scaleFont(10.5) : scaleFont(11.5) }]}>
            {isLandscape ? `${activeIndex + 1} / ${mediaList.length}` : `Item ${activeIndex + 1} of ${mediaList.length}`}
          </Text>
        </View>

        <ScrollView
          ref={scrollViewRef}
          horizontal={!isLandscape}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.thumbnailScrollContent, isLandscape && styles.thumbnailScrollContentVertical]}
        >
          {mediaList.map((item) => (
            <MediaThumbnailCard
              key={item.id}
              item={item}
              isActive={item.id === selectedId}
              isLandscape={isLandscape}
              onSelect={() => handleSelectMedia(item)}
              scaleFont={scaleFont}
            />
          ))}
        </ScrollView>
      </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#0B192C',
    display: 'flex',
    flexDirection: 'column',
  },
  headerBar: {
    backgroundColor: kioskColors.brandNavy,
    borderBottomWidth: 0,
    borderBottomColor: 'transparent',
    zIndex: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  headerBarLandscape: {
    height: 60,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  headerBarPortrait: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 20) + 6 : 20,
    paddingBottom: 12,
  },
  headerLandscapeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  headerPortraitStack: {
    width: '100%',
    gap: 10,
  },
  portraitTopControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  portraitTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  homeBtn: {
    width: 38,
    height: 38,
    borderRadius: kioskRadii.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
    marginRight: 10,
  },
  headerLeftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 16,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#002581',
    paddingLeft: 6,
    paddingRight: 16,
    height: 40,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 3,
  },
  backButtonIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  dividerPipe: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    marginHorizontal: 14,
  },
  headerProductInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  headerPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  categoryPill: {
    backgroundColor: 'rgba(2, 132, 199, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.45)',
    alignSelf: 'flex-start',
  },
  categoryPillText: {
    color: '#F4AD21',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  skuPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: kioskRadii.full,
  },
  skuPillText: {
    color: '#94A3B8',
    fontWeight: '700',
  },
  productHeaderTitle: {
    color: '#FFFFFF',
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  productHeaderTitlePortrait: {
    color: '#FFFFFF',
    fontWeight: '900',
    letterSpacing: -0.2,
    flex: 1,
  },
  headerRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  live3DBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(244, 173, 33, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.4)',
  },
  livePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F4AD21',
  },
  liveBadgeText: {
    color: '#F4AD21',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  livePdfBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  livePdfBadgeText: {
    color: '#10B981',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  liveVideoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.4)',
  },
  liveVideoBadgeText: {
    color: '#C8102E',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  liveImageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(244, 173, 33, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.4)',
  },
  liveImageBadgeText: {
    color: '#F4AD21',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  mainStageWrapper: {
    flex: 1,
    width: '100%',
    backgroundColor: '#070A11',
    position: 'relative',
    overflow: 'hidden',
  },
  stageAnimatedContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  imageViewerStage: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    padding: 16,
  },
  fullResolutionImage: {
    width: '100%',
    height: '88%',
  },
  imageCaptionBar: {
    position: 'absolute',
    bottom: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    ...kioskShadows.card,
  },
  imageCaptionTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  imageCaptionSub: {
    color: '#94A3B8',
    marginTop: 2,
  },
  videoPlayerRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    position: 'relative',
  },
  videoControlsOverlay: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    ...kioskShadows.modal,
  },
  videoControlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: kioskRadii.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  videoControlText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  stageNavBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -28,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
    ...kioskShadows.modal,
  },
  stageNavBtnLeft: {
    left: 20,
  },
  stageNavBtnRight: {
    right: 20,
  },
  thumbnailStripContainer: {
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 12,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  stripHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  stripTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stripTitle: {
    color: '#F8FAFC',
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  stripCounterText: {
    color: '#94A3B8',
    fontWeight: '600',
  },
  thumbnailScrollContent: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 4,
  },
  thumbnailTouchWrapper: {
    minWidth: 110,
    maxWidth: 130,
  },
  thumbnailCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: kioskRadii.lg,
    padding: 6,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    position: 'relative',
    ...kioskShadows.subtle,
  },
  thumbnailCardActive: {
    borderColor: '#002581',
    backgroundColor: '#021663',
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 8,
  },
  thumbnailPreviewBox: {
    width: '100%',
    height: 70,
    borderRadius: kioskRadii.md,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnail3DPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0B1329',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnail3DOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(2, 132, 199, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailVideoPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailVideoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailPdfPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbnailTypeBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: kioskRadii.xs,
  },
  badgeBg3D: {
    backgroundColor: 'rgba(2, 132, 199, 0.85)',
  },
  badgeBgVideo: {
    backgroundColor: 'rgba(244, 63, 94, 0.85)',
  },
  badgeBgPdf: {
    backgroundColor: 'rgba(16, 185, 129, 0.85)',
  },
  badgeBgPhoto: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
  },
  thumbnailBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  thumbnailTitle: {
    color: '#94A3B8',
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
    width: '100%',
  },
  thumbnailTitleActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  activePillIndicator: {
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#F4AD21',
    marginTop: 4,
  },
  thumbnailStripContainerLandscape: {
    height: '100%',
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 10,
    borderTopWidth: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.08)',
  },
  stripHeaderRowLandscape: {
    marginBottom: 10,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
  },
  thumbnailScrollContentVertical: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  thumbnailTouchWrapperLandscape: {
    minWidth: 0,
    maxWidth: undefined,
    width: '100%',
  },
  thumbnailCardLandscape: {
    padding: 3,
    borderRadius: kioskRadii.md,
  },
  thumbnailPreviewBoxLandscape: {
    height: 44,
  },
  thumbnailTypeBadgeLandscape: {
    top: 2,
    left: 2,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
  },
  thumbnailTitleLandscape: {
    marginTop: 2,
  },
  activePillIndicatorLandscape: {
    width: 16,
    height: 2,
    marginTop: 2,
  },
});
