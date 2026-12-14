import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Image,
  ActivityIndicator,
  Modal,
  ScrollView,
  RefreshControl,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import {
  Image as ImageIcon,
  FileText,
  Box,
  X,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Home,
  Search,
  Edit3,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { kioskColors, kioskIcons, kioskRadii } from '../theme/kioskTheme';
import { KioskResponsiveMetrics, MediaLibraryAsset, MediaLibraryCategory, KioskProduct } from '../types/kiosk';
import { KioskBackButton } from '../components/KioskBackButton';
import { ExcelLogoSvg } from '../components/SvgLogos';
import { useAppVersion } from '../hooks/useAppVersion';
import { WhiteboardModal } from '../components/WhiteboardModal';
import { ThreeDModelViewer } from '../components/ThreeDModelViewer';
import { InAppPdfViewer } from '../components/InAppPdfViewer';
import {
  fetchMediaLibraryItems,
  getCachedMediaLibrary,
  saveCachedMediaLibrary,
  extractMediaAssetsFromProducts,
  getCachedCatalogProducts,
} from '../services/api';
import { syncService } from '../services/syncService';
import { analyticsService } from '../services/analyticsService';
import { KioskGlobalSearchBar } from '../components/KioskGlobalSearchBar';
import { KioskBrandStripe } from '../components/KioskBrandStripe';

interface MediaLibraryScreenProps {
  metrics: KioskResponsiveMetrics;
  onBack: () => void;
  onOpenProductDetail?: (productId: string) => void;
  allProducts?: KioskProduct[];
  onSelectProduct?: (product: KioskProduct) => void;
}

// Only Images and Brochures (3D disabled across kiosk screens)
const DEFAULT_CATEGORIES: MediaLibraryCategory[] = [
  { id: 'IMAGE', name: 'Images', icon: 'image', count: 0 },
  { id: 'PDF_BROCHURE', name: 'Brochures', icon: 'file-text', count: 0 },
];

const ALLOWED_CATEGORY_IDS = new Set(['IMAGE', 'PDF_BROCHURE']);

export const MediaLibraryScreen: React.FC<MediaLibraryScreenProps> = ({
  metrics,
  onBack,
  onOpenProductDetail,
  allProducts,
  onSelectProduct,
}) => {
  const appVersion = useAppVersion();
  const { width: screenWidth, isLandscape, scaleFont, scaleSpacing, is4K } = metrics;

  // Category Filter state (Defaults to Images)
  const [selectedCategory, setSelectedCategory] = useState<string>('IMAGE');

  // Data & Pagination states
  const [items, setItems] = useState<MediaLibraryAsset[]>([]);
  const [categories, setCategories] = useState<MediaLibraryCategory[]>(DEFAULT_CATEGORIES);
  const [page, setPage] = useState<number>(1);
  const [, setTotalPages] = useState<number>(1);
  const [, setTotalCount] = useState<number>(0);
  const [hasNext, setHasNext] = useState<boolean>(false);
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [isFetchingMore, setIsFetchingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Search, Whiteboard, & Date states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isWhiteboardOpen, setIsWhiteboardOpen] = useState<boolean>(false);
  const [currentDate, setCurrentDate] = useState<string>('');

  useEffect(() => {
    const updateDate = () => {
      const now = new Date();
      setCurrentDate(
        now.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      );
    };
    updateDate();
    const interval = setInterval(updateDate, 60000);
    return () => clearInterval(interval);
  }, []);

  // Viewer / Slideshow states
  const [viewerItem, setViewerItem] = useState<MediaLibraryAsset | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number>(0);
  const [isSlideshowPlaying, setIsSlideshowPlaying] = useState<boolean>(false);
  const slideshowIntervalMs = 4000;
  const slideshowTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Responsive Grid Calculations: Rigid Uniform Card Sizing
  const numColumns = useMemo(() => {
    if (isLandscape) {
      return is4K ? 5 : 4;
    }
    return screenWidth >= 600 ? 3 : 2;
  }, [isLandscape, is4K, screenWidth]);

  const horizontalPadding = scaleSpacing(16);
  const cardGap = scaleSpacing(12);

  // Card width is strictly calculated so cards never stretch or shrink unevenly
  const cardWidth = useMemo(() => {
    const totalGaps = (numColumns - 1) * cardGap;
    const totalPadding = horizontalPadding * 2;
    return Math.floor((screenWidth - totalPadding - totalGaps) / numColumns);
  }, [screenWidth, horizontalPadding, cardGap, numColumns]);

  const thumbnailHeight = useMemo(() => {
    return isLandscape ? Math.round(cardWidth * 0.72) : Math.round(cardWidth * 0.82);
  }, [cardWidth, isLandscape]);

  // Load from local storage initially for instant zero-latency offline UX
  const loadFromLocalStorage = useCallback(async () => {
    try {
      // 1. Try resolving assets from allProducts or cached catalog products first for immediate rendering
      let localProducts = allProducts;
      if (!localProducts || localProducts.length === 0) {
        try {
          localProducts = await getCachedCatalogProducts();
        } catch {
          localProducts = [];
        }
      }

      if (localProducts && localProducts.length > 0) {
        const productAssets = extractMediaAssetsFromProducts(localProducts);
        const filtered = productAssets.filter((i) => {
          if (selectedCategory === 'PDF_BROCHURE') {
            return i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET';
          }
          return i.asset_type === selectedCategory;
        });

        if (filtered.length > 0) {
          setItems(filtered);
          setTotalCount(filtered.length);
          setIsLoadingInitial(false);
        }

        const totalImgs = productAssets.filter((i) => i.asset_type === 'IMAGE').length;
        const totalPdfs = productAssets.filter(
          (i) => i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET'
        ).length;

        setCategories([
          { id: 'IMAGE', name: 'Images', icon: 'image', count: totalImgs },
          { id: 'PDF_BROCHURE', name: 'Brochures', icon: 'file-text', count: totalPdfs },
        ]);
        return;
      }

      // 2. Fallback to cached media library
      const cached = await getCachedMediaLibrary();
      if (cached && cached.results && cached.results.length > 0) {
        const filteredCached = cached.results.filter((i) => {
          if (selectedCategory === 'PDF_BROCHURE') {
            return i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET';
          }
          return i.asset_type === selectedCategory;
        });
        if (filteredCached.length > 0) {
          setItems(filteredCached);
          setTotalCount(filteredCached.length);
          setIsLoadingInitial(false);
        }
        if (cached.categories && cached.categories.length > 0) {
          const merged = DEFAULT_CATEGORIES.map((def) => {
            const match = cached.categories?.find((c) => c.id === def.id);
            return match ? { ...def, count: match.count } : def;
          });
          setCategories(merged);
        }
      }
    } catch (e) {
      console.warn('[MediaLibraryScreen] Local storage read error:', e);
    }
  }, [selectedCategory, allProducts]);

  // Fetch items from backend API
  const fetchItems = useCallback(
    async (
      targetPage: number = 1,
      targetCat: string = selectedCategory,
      append: boolean = false
    ) => {
      if (append) {
        setIsFetchingMore(true);
      } else {
        setIsLoadingInitial(true);
      }

      try {
        const response = await fetchMediaLibraryItems({
          page: targetPage,
          pageSize: 24,
          assetType: targetCat,
          allProducts,
        });

        if (response) {
          setPage(response.page);
          setTotalPages(response.total_pages);
          setTotalCount(response.count);
          setHasNext(response.has_next);

          if (response.categories && response.categories.length > 0) {
            const updated = DEFAULT_CATEGORIES.map((def) => {
              const match = response.categories.find((c) => c.id === def.id);
              return match ? { ...def, count: match.count } : def;
            });
            setCategories(updated);
          }

          if (append) {
            setItems((prev) => {
              const existingIds = new Set(prev.map((i) => i.id));
              const newItems = response.results.filter((i) => !existingIds.has(i.id));
              const combined = [...prev, ...newItems];
              saveCachedMediaLibrary(combined, response.categories);
              return combined;
            });
          } else {
            setItems(response.results);
            saveCachedMediaLibrary(response.results, response.categories);
          }
        }
      } catch (error) {
        console.warn('[MediaLibraryScreen] Backend fetch notice, reading local products/cache:', error);
        let fallbackProducts = allProducts;
        if (!fallbackProducts || fallbackProducts.length === 0) {
          try {
            fallbackProducts = await getCachedCatalogProducts();
          } catch {
            fallbackProducts = [];
          }
        }
        if (fallbackProducts && fallbackProducts.length > 0) {
          const fallbackAssets = extractMediaAssetsFromProducts(fallbackProducts);
          const filtered = fallbackAssets.filter((i) => {
            if (targetCat === 'PDF_BROCHURE') {
              return i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET';
            }
            return i.asset_type === targetCat;
          });
          setItems(filtered);
          setTotalCount(filtered.length);
        } else {
          const cached = await getCachedMediaLibrary();
          if (cached && cached.results) {
            const filtered = cached.results.filter((i) => i.asset_type === targetCat);
            setItems(filtered);
            setTotalCount(filtered.length);
          }
        }
      } finally {
        setIsLoadingInitial(false);
        setIsFetchingMore(false);
        setIsRefreshing(false);
      }
    },
    [selectedCategory, allProducts]
  );

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      await loadFromLocalStorage();
      if (mounted) {
        fetchItems(1, selectedCategory, false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadFromLocalStorage, selectedCategory, fetchItems]);

  // Handle Category tab change
  const handleSelectCategory = (catId: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedCategory(catId);
    setPage(1);
    fetchItems(1, catId, false);
  };

  // Handle Load More (Infinite Scroll)
  const handleLoadMore = () => {
    if (!isFetchingMore && hasNext && !isLoadingInitial) {
      fetchItems(page + 1, selectedCategory, true);
    }
  };

  // Handle Pull-to-Refresh & Sync
  const handleSyncRefresh = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsRefreshing(true);
    analyticsService.onUserActivity();
    syncService.performFullContentSync().catch(() => {});
    await fetchItems(1, selectedCategory, false);
    setIsRefreshing(false);
  };

  // Open item in dedicated viewer / slideshow
  const handleOpenViewer = (item: MediaLibraryAsset, index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    analyticsService.onUserActivity();
    setViewerItem(item);
    setViewerIndex(index);
    setIsSlideshowPlaying(false);
  };

  // Navigate to previous asset in viewer
  const handleViewerPrev = () => {
    if (items.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    const nextIdx = (viewerIndex - 1 + items.length) % items.length;
    setViewerIndex(nextIdx);
    setViewerItem(items[nextIdx]);
  };

  // Navigate to next asset in viewer
  const handleViewerNext = () => {
    if (items.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    const nextIdx = (viewerIndex + 1) % items.length;
    setViewerIndex(nextIdx);
    setViewerItem(items[nextIdx]);
  };

  // Slideshow auto-advance timer
  useEffect(() => {
    if (isSlideshowPlaying && viewerItem) {
      slideshowTimerRef.current = setInterval(() => {
        handleViewerNext();
      }, slideshowIntervalMs);
    } else {
      if (slideshowTimerRef.current) {
        clearInterval(slideshowTimerRef.current);
        slideshowTimerRef.current = null;
      }
    }
    return () => {
      if (slideshowTimerRef.current) {
        clearInterval(slideshowTimerRef.current);
        slideshowTimerRef.current = null;
      }
    };
  }, [isSlideshowPlaying, viewerItem, viewerIndex, items, slideshowIntervalMs]);

  // Category Tab Icon Helper
  const renderCategoryIcon = (id: string, active: boolean) => {
    const color = active ? '#FFFFFF' : kioskColors.textSecondary;
    const size = scaleFont(14);
    switch (id) {
      case 'THREE_D':
        return <Box size={size} color={color} strokeWidth={2.2} />;
      case 'PDF_BROCHURE':
        return <FileText size={size} color={color} strokeWidth={2.2} />;
      case 'IMAGE':
      default:
        return <ImageIcon size={size} color={color} strokeWidth={2.2} />;
    }
  };

  // Render individual Media Asset Card in the grid:
  // Strictly uniform size, NO badges or icons on the image, ONLY product name in card details!
  const renderItem = ({ item, index }: { item: MediaLibraryAsset; index: number }) => {
    // Never feed a PDF to the image decoder (it downloads the whole file and renders blank)
    const isPdfUrl = (u?: string) => !!u && u.split('?')[0].toLowerCase().endsWith('.pdf');
    const rawThumb = item.thumbnail_url || item.file_url;
    const thumbUri = item.asset_type === 'PDF_BROCHURE' || item.asset_type === 'TECH_SHEET'
      ? (item.thumbnail_url && !isPdfUrl(item.thumbnail_url) ? item.thumbnail_url : undefined)
      : rawThumb;
    const is3D = item.asset_type === 'THREE_D';
    const isPDF = item.asset_type === 'PDF_BROCHURE';

    // Strictly show ONLY the product name attached to that image
    const displayName = item.product_name || item.title;

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => handleOpenViewer(item, index)}
        style={[
          styles.card,
          {
            width: cardWidth,
            borderRadius: scaleSpacing(12),
          },
        ]}
      >
        {/* Thumbnail Preview Area (Clean, Minimal, No Badges, No Icons overlaid) */}
        <View style={[styles.thumbnailContainer, { height: thumbnailHeight }]}>
          {thumbUri && (thumbUri.startsWith('http') || thumbUri.startsWith('file://')) ? (
            <Image
              source={{ uri: thumbUri }}
              style={styles.thumbnailImage}
              resizeMode={is3D ? 'contain' : 'cover'}
            />
          ) : (
            <View style={styles.thumbnailFallback}>
              {is3D ? (
                <Box size={scaleFont(38)} color="#8B5CF6" strokeWidth={1.8} />
              ) : isPDF ? (
                <View style={styles.pdfTile}>
                  <View style={[styles.pdfTileIcon, { width: scaleSpacing(64), height: scaleSpacing(64), borderRadius: scaleSpacing(16) }]}>
                    <FileText size={scaleFont(32)} color={kioskColors.brandGold} strokeWidth={2} />
                  </View>
                  <Text style={[styles.pdfTileLabel, { fontSize: scaleFont(11), marginTop: scaleSpacing(10) }]}>PDF DOCUMENT</Text>
                </View>
              ) : (
                <ImageIcon size={scaleFont(38)} color={kioskColors.accentBlue} strokeWidth={1.8} />
              )}
            </View>
          )}
        </View>

        {/* Card Details: ONLY the product name attached to that image */}
        <View style={[styles.cardContent, { paddingHorizontal: scaleSpacing(10), paddingVertical: scaleSpacing(9) }]}>
          <Text numberOfLines={2} style={[styles.productNameText, { fontSize: scaleFont(12.5) }]}>
            {displayName}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ── TOP HEADER (MATCHING STANDARD APP DESIGN) ── */}
      {isLandscape ? (
        <>
          {/* LANDSCAPE TOP HEADER WITH GRADIENT BLUE BACKGROUND */}
          <LinearGradient
            colors={['#021663', '#002581']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.landscapeTopHeader, { height: scaleSpacing(60) }]}
          >
            <View style={styles.logoSection}>
              <ExcelLogoSvg
                width={scaleSpacing(160)}
                height={scaleSpacing(42)}
              />
            </View>

            <View style={styles.headerRight}>
              {/* Home Button */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={onBack}
                style={styles.homeBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Home size={18} color={kioskColors.accentBlue} strokeWidth={2.4} />
              </TouchableOpacity>

              {/* Standardized Global Search Bar */}
              <KioskGlobalSearchBar
                products={allProducts || []}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectProduct={(p) => {
                  if (onSelectProduct) {
                    onSelectProduct(p);
                  } else if (onOpenProductDetail) {
                    onOpenProductDetail(p.id);
                  }
                }}
                metrics={metrics}
                isLandscape={true}
                dropdownWidth={330}
              />

              {/* Standardized Whiteboard Action Pill */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => setIsWhiteboardOpen(true)}
                style={styles.landscapeWhiteboardBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Edit3 size={scaleFont(14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                <Text style={[styles.landscapeWhiteboardBtnText, { fontSize: scaleFont(13) }]}>
                  Whiteboard
                </Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
          <KioskBrandStripe />

          {/* LANDSCAPE SUB-HEADER */}
          <View style={styles.productSubHeader}>
            <KioskBackButton onPress={onBack} label="Back to Catalog" />
            <View style={styles.subHeaderDivider} />
            <Text numberOfLines={1} style={[styles.productSubHeaderTitle, { fontSize: scaleFont(15) }]}>
              Media Library
            </Text>
          </View>
        </>
      ) : (
        <>
          {/* PORTRAIT EXPANDED TOP HEADER WITH GRADIENT BLUE BACKGROUND */}
          <LinearGradient
            colors={['#021663', '#002581']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.portraitExpandedHeaderBg, { minHeight: scaleSpacing(92) }]}
          >
            <View style={styles.portraitHeaderTopRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                <ExcelLogoSvg
                  width={Math.min(scaleSpacing(165), Math.round(screenWidth * 0.34))}
                  height={Math.min(scaleSpacing(44), Math.round(screenWidth * 0.34 * 0.265))}
                />
              </View>

              <View style={[styles.portraitHeaderActionsRow, { gap: scaleSpacing(screenWidth < 500 ? 6 : 10) }]}>
                {/* Home Button (Icon only matching landscape) */}
                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={onBack}
                  style={styles.homeBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Home size={18} color={kioskColors.accentBlue} strokeWidth={2.4} />
                </TouchableOpacity>

                {/* Standardized Search Button */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setIsSearchOpen((prev) => !prev)}
                  style={[
                    styles.portraitHeaderPillBtn,
                    {
                      paddingHorizontal: scaleSpacing(screenWidth < 500 ? 9 : 14),
                      height: scaleSpacing(screenWidth < 500 ? 34 : 38),
                    },
                  ]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Search size={scaleFont(screenWidth < 500 ? 13 : 14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                  <Text style={[styles.portraitHeaderPillBtnText, { fontSize: scaleFont(screenWidth < 500 ? 11.5 : 12) }]}>Search</Text>
                </TouchableOpacity>

                {/* Standardized Whiteboard Button */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setIsWhiteboardOpen(true)}
                  style={[
                    styles.portraitHeaderPillBtn,
                    {
                      paddingHorizontal: scaleSpacing(screenWidth < 500 ? 9 : 14),
                      height: scaleSpacing(screenWidth < 500 ? 34 : 38),
                    },
                  ]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Edit3 size={scaleFont(screenWidth < 500 ? 13 : 14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                  <Text style={[styles.portraitHeaderPillBtnText, { fontSize: scaleFont(screenWidth < 500 ? 11.5 : 12) }]}>Whiteboard</Text>
                </TouchableOpacity>
              </View>
            </View>
          </LinearGradient>
          <KioskBrandStripe />

          {/* Search Input Bar (when active) */}
          {(isSearchOpen || searchQuery.length > 0) && (
            <View style={styles.portraitSearchBarWrapper}>
              <KioskGlobalSearchBar
                products={allProducts || []}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectProduct={(p) => {
                  if (onSelectProduct) {
                    onSelectProduct(p);
                  } else if (onOpenProductDetail) {
                    onOpenProductDetail(p.id);
                  }
                }}
                metrics={metrics}
                isLandscape={false}
                autoFocus={isSearchOpen}
                onClose={() => setIsSearchOpen(false)}
              />
            </View>
          )}

          {/* PORTRAIT SUB-HEADER */}
          <View style={styles.productSubHeader}>
            <KioskBackButton onPress={onBack} label="Back to Catalog" />
            <View style={styles.subHeaderDivider} />
            <Text numberOfLines={1} style={[styles.productSubHeaderTitle, { fontSize: scaleFont(15) }]}>
              Media Library
            </Text>
          </View>
        </>
      )}

      {/* ── CATEGORY FILTER TABS (Only Images, 3D Images, Brochures) ── */}
      <View style={[styles.categoriesBar, { paddingHorizontal: scaleSpacing(20), paddingVertical: scaleSpacing(10) }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoriesScrollContent}
        >
          {categories
            .filter((cat) => ALLOWED_CATEGORY_IDS.has(cat.id))
            .map((cat) => {
              const isActive = selectedCategory === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  activeOpacity={0.85}
                  onPress={() => handleSelectCategory(cat.id)}
                  style={[
                    styles.categoryChip,
                    isActive && styles.categoryChipActive,
                    {
                      height: scaleSpacing(38),
                      paddingHorizontal: scaleSpacing(16),
                      borderRadius: scaleSpacing(20),
                    },
                  ]}
                >
                  {renderCategoryIcon(cat.id, isActive)}
                  <Text
                    style={[
                      styles.categoryChipText,
                      isActive && styles.categoryChipTextActive,
                      { fontSize: scaleFont(13) },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
        </ScrollView>
      </View>

      {/* ── MAIN GRID VIEW (Strictly Uniform Cards, Infinite Scrolling) ── */}
      {isLoadingInitial ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={kioskColors.accentBlue} />
          <Text style={[styles.loadingText, { fontSize: scaleFont(13) }]}>
            Loading media assets...
          </Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.emptyContainer}>
          <ImageIcon size={scaleFont(46)} color={kioskColors.textLightMuted} strokeWidth={1.5} />
          <Text style={[styles.emptyTitle, { fontSize: scaleFont(16) }]}>No Media Items Found</Text>
          <Text style={[styles.emptySubtitle, { fontSize: scaleFont(12.5) }]}>
            No media items available in this category.
          </Text>
        </View>
      ) : (
        <FlatList
          key={`library-${numColumns}-${cardWidth}`}
          data={items}
          renderItem={renderItem}
          keyExtractor={(item) => item.id}
          numColumns={numColumns}
          columnWrapperStyle={numColumns > 1 ? { gap: cardGap } : undefined}
          contentContainerStyle={[
            styles.listContainer,
            {
              paddingHorizontal: horizontalPadding,
              paddingVertical: scaleSpacing(14),
              gap: cardGap,
            },
          ]}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleSyncRefresh}
              colors={[kioskColors.accentBlue]}
            />
          }
          ListFooterComponent={
            isFetchingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={kioskColors.accentBlue} />
                <Text style={[styles.footerLoaderText, { fontSize: scaleFont(12) }]}>
                  Loading more assets...
                </Text>
              </View>
            ) : undefined
          }
        />
      )}

      {/* ── PREMIUM FULLSCREEN MEDIA VIEWER & SLIDESHOW ── */}
      {viewerItem && (
        <Modal
          visible={!!viewerItem}
          transparent={false}
          animationType="fade"
          supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
          onRequestClose={() => setViewerItem(null)}
        >
          <StatusBar barStyle="light-content" />
          <SafeAreaView style={styles.viewerModalContainer}>
            {/* Top Bar Navigation */}
            <View style={styles.viewerHeaderBar}>
              <View style={styles.viewerHeaderLeft}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setViewerItem(null)}
                  style={styles.viewerCloseBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <X size={scaleFont(18)} color="#FFFFFF" strokeWidth={2.4} />
                </TouchableOpacity>

                <View style={styles.viewerTitleInfo}>
                  <TouchableOpacity
                    activeOpacity={viewerItem.product_id && onOpenProductDetail ? 0.7 : 1}
                    disabled={!viewerItem.product_id || !onOpenProductDetail}
                    onPress={() => {
                      if (viewerItem.product_id && onOpenProductDetail) {
                        setViewerItem(null);
                        onOpenProductDetail(viewerItem.product_id);
                      }
                    }}
                  >
                    <Text numberOfLines={1} style={[styles.viewerMainTitle, { fontSize: scaleFont(15) }]}>
                      {viewerItem.product_name || viewerItem.title}
                    </Text>
                  </TouchableOpacity>
                  {viewerItem.variant_name && viewerItem.parent_product_name ? (
                    <Text numberOfLines={1} style={[styles.viewerSubTitle, { fontSize: scaleFont(11.5) }]}>
                      Sub-product of {viewerItem.parent_product_name}
                    </Text>
                  ) : viewerItem.product_name && viewerItem.title !== viewerItem.product_name ? (
                    <Text numberOfLines={1} style={[styles.viewerSubTitle, { fontSize: scaleFont(11.5) }]}>
                      {viewerItem.title}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.viewerHeaderRight}>
                {/* Slideshow Play / Pause Pill */}
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setIsSlideshowPlaying((prev) => !prev);
                  }}
                  style={[
                    styles.slideshowPill,
                    isSlideshowPlaying && styles.slideshowPillActive,
                  ]}
                >
                  {isSlideshowPlaying ? (
                    <Pause size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.5} />
                  ) : (
                    <Play size={scaleFont(13)} color="#CBD5E1" strokeWidth={2.5} />
                  )}
                  <Text
                    style={[
                      styles.slideshowPillText,
                      isSlideshowPlaying && styles.slideshowPillTextActive,
                      { fontSize: scaleFont(11.5) },
                    ]}
                  >
                    {isSlideshowPlaying ? 'Playing (4s)' : 'Slideshow'}
                  </Text>
                </TouchableOpacity>

                {/* Counter Badge */}
                <View style={styles.viewerCounterBadge}>
                  <Text style={[styles.viewerCounterText, { fontSize: scaleFont(11.5) }]}>
                    {viewerIndex + 1} / {items.length}
                  </Text>
                </View>
              </View>
            </View>

            {/* Body: stage + filmstrip (filmstrip becomes a side rail in landscape) */}
            <View style={{ flex: 1, flexDirection: isLandscape ? 'row' : 'column' }}>
            {/* Main Interactive Stage */}
            <View style={styles.viewerContentCanvas}>
              {viewerItem.asset_type === 'THREE_D' ? (
                /* High-End Interactive 3D Model Canvas */
                <View style={styles.threeDContainer}>
                  <ThreeDModelViewer
                    modelUrl={viewerItem.file_url}
                    posterUrl={viewerItem.thumbnail_url}
                    title={viewerItem.product_name || viewerItem.title}
                    autoRotate={true}
                    scaleFont={scaleFont}
                  />
                </View>
              ) : viewerItem.asset_type === 'PDF_BROCHURE' ? (
                /* High-End PDF Brochure Reader */
                <View style={styles.pdfContainer}>
                  <InAppPdfViewer
                    pdfUrl={viewerItem.file_url}
                    title={viewerItem.product_name || viewerItem.title}
                    subtitle="Official Brochure"
                    scaleFont={scaleFont}
                    scaleSpacing={scaleSpacing}
                  />
                </View>
              ) : (
                /* High-Definition Responsive Image Slide */
                <View style={styles.imageSlideContainer}>
                  <Image
                    source={{ uri: viewerItem.file_url || viewerItem.thumbnail_url }}
                    style={styles.imageSlide}
                    resizeMode="contain"
                  />
                </View>
              )}

              {/* Prev Navigation Floating Glass Arrow */}
              {items.length > 1 && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleViewerPrev}
                  style={[styles.navArrowBtn, styles.navArrowLeft]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <ChevronLeft size={scaleFont(24)} color="#FFFFFF" strokeWidth={2.4} />
                </TouchableOpacity>
              )}

              {/* Next Navigation Floating Glass Arrow */}
              {items.length > 1 && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleViewerNext}
                  style={[styles.navArrowBtn, styles.navArrowRight]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <ChevronRight size={scaleFont(24)} color="#FFFFFF" strokeWidth={2.4} />
                </TouchableOpacity>
              )}
            </View>

            {/* Bottom Filmstrip Carousel */}
            {items.length > 1 && (
              <View
                style={[
                  styles.viewerBottomFilmstrip,
                  isLandscape && [styles.viewerSideFilmstrip, { width: scaleSpacing(112) }],
                ]}
              >
                <ScrollView
                  horizontal={!isLandscape}
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={[styles.filmstripScrollContent, isLandscape && styles.filmstripScrollContentVertical]}
                >
                  {items.map((it, idx) => {
                    const isCur = idx === viewerIndex;
                    const rawThumb = it.thumbnail_url || it.file_url;
                    const thumb = rawThumb && rawThumb.split('?')[0].toLowerCase().endsWith('.pdf') ? undefined : rawThumb;
                    return (
                      <TouchableOpacity
                        key={it.id}
                        activeOpacity={0.82}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setViewerIndex(idx);
                          setViewerItem(it);
                        }}
                        style={[
                          styles.filmstripItem,
                          isLandscape && { width: scaleSpacing(84), height: scaleSpacing(60) },
                          isCur && styles.filmstripItemActive,
                        ]}
                      >
                        {thumb && (thumb.startsWith('http') || thumb.startsWith('file://')) ? (
                          <Image
                            source={{ uri: thumb }}
                            style={[styles.filmstripThumb, !isCur && styles.filmstripThumbDim]}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.filmstripFallback}>
                            {it.asset_type === 'THREE_D' ? (
                              <Box size={14} color="#A78BFA" />
                            ) : it.asset_type === 'PDF_BROCHURE' ? (
                              <FileText size={14} color="#F87171" />
                            ) : (
                              <ImageIcon size={14} color="#9DABD6" />
                            )}
                          </View>
                        )}
                        {isCur && <View style={styles.filmstripActiveDot} />}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}
            </View>
          </SafeAreaView>
        </Modal>
      )}

      {/* ── LANDSCAPE BOTTOM FOOTER (MATCHING LandscapeKioskLayout) ── */}
      {isLandscape && (
        <View style={styles.landscapeBottomFooter}>
          <View style={{ flex: 1 }} />
          <View style={styles.footerRightRow}>
            <View style={styles.clockSection}>
              <Text style={[styles.clockDate, { fontSize: scaleFont(12.5) }]}>
                {currentDate}
              </Text>
            </View>
            <View style={styles.clockDivider} />
            <View style={styles.footerVersionContainer}>
              <Text style={[styles.footerVersionText, { fontSize: scaleFont(11.5) }]}>
                {appVersion.startsWith('v') ? appVersion : `v${appVersion}`}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* ── INTERACTIVE DIGITAL WHITEBOARD MODAL ── */}
      <WhiteboardModal
        visible={isWhiteboardOpen}
        onClose={() => setIsWhiteboardOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  // ── LANDSCAPE HEADER STYLES (MATCHING LandscapeKioskLayout) ──
  landscapeTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 52,
    zIndex: 1000,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  logoSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  homeBtn: {
    width: 40,
    height: 40,
    borderRadius: kioskRadii.sm,
    backgroundColor: '#FFFFFF',
    borderWidth: 0,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  landscapeWhiteboardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    height: 40,
    borderRadius: kioskRadii.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  landscapeWhiteboardBtnText: {
    color: kioskColors.brandNavy,
    fontWeight: '700',
    includeFontPadding: false,
  },

  // ── PORTRAIT HEADER STYLES (MATCHING PortraitKioskLayout) ──
  portraitExpandedHeaderBg: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  portraitHeaderTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 14,
  },
  portraitHeaderActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  portraitHeaderPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    height: 40,
    borderRadius: kioskRadii.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  portraitHeaderPillBtnText: {
    color: kioskColors.brandNavy,
    fontWeight: '700',
  },
  portraitSearchBarWrapper: {
    width: '100%',
    backgroundColor: '#002581',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    zIndex: 1000,
  },

  // ── SUB-HEADER ──
  productSubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  subHeaderDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 2,
  },
  productSubHeaderTitle: {
    flex: 1,
    fontWeight: '800',
    color: kioskColors.brandNavy,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },

  // ── LANDSCAPE BOTTOM FOOTER ──
  landscapeBottomFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 32,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    zIndex: 10,
  },
  footerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clockSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clockDate: {
    fontWeight: '600',
    color: kioskColors.textSecondary,
    letterSpacing: 0.2,
  },
  clockDivider: {
    width: 1,
    height: 14,
    backgroundColor: '#CBD5E1',
  },
  footerVersionContainer: {
    paddingHorizontal: 4,
  },
  footerVersionText: {
    fontWeight: '600',
    color: '#94A3B8',
    letterSpacing: 0.3,
  },

  headerBar: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    zIndex: 1000,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  titleWrapper: {
    justifyContent: 'center',
  },
  headerTitle: {
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  categoriesBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  categoriesScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryChipActive: {
    backgroundColor: kioskColors.accentBlue,
    borderColor: kioskColors.accentBlue,
  },
  categoryChipText: {
    fontWeight: '600',
    color: kioskColors.textSecondary,
  },
  categoryChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  categoryCountBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 10,
  },
  categoryCountBadgeActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  categoryCountText: {
    fontWeight: '700',
    color: kioskColors.textSecondary,
  },
  categoryCountTextActive: {
    color: '#FFFFFF',
  },
  listContainer: {
    flexGrow: 1,
  },
  // Rigid Uniform Card styling
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  thumbnailContainer: {
    width: '100%',
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  pdfTile: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: kioskColors.brandNavy,
  },
  pdfTileIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(244, 173, 33, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.45)',
  },
  pdfTileLabel: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  thumbnailFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  cardContent: {
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  productNameText: {
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 18,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    gap: 12,
  },
  loadingText: {
    color: kioskColors.textMuted,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 8,
  },
  emptyTitle: {
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 6,
  },
  emptySubtitle: {
    color: kioskColors.textMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  footerLoaderText: {
    color: kioskColors.textMuted,
    fontWeight: '600',
  },

  // ── High-End Slideshow & Media Viewer Styles ──
  viewerModalContainer: {
    flex: 1,
    backgroundColor: '#060911',
  },
  viewerHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: kioskColors.brandNavy,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 3,
    borderBottomColor: kioskColors.brandGold,
    zIndex: 20,
  },
  viewerHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  viewerCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  viewerTitleInfo: {
    flex: 1,
  },
  viewerMainTitle: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  viewerSubTitle: {
    color: '#94A3B8',
    fontWeight: '500',
    marginTop: 1,
  },
  viewerHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  slideshowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  slideshowPillActive: {
    backgroundColor: kioskColors.accentBlue,
    borderColor: '#60A5FA',
  },
  slideshowPillText: {
    color: '#CBD5E1',
    fontWeight: '600',
  },
  slideshowPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  viewerCounterBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  viewerCounterText: {
    color: '#94A3B8',
    fontWeight: '700',
  },
  viewerSideFilmstrip: {
    borderTopWidth: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 10,
    paddingHorizontal: 0,
    height: '100%',
  },
  filmstripScrollContentVertical: {
    flexDirection: 'column',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  viewerContentCanvas: {
    flex: 1,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#04070F',
  },
  imageSlideContainer: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  imageSlide: {
    width: '94%',
    height: '94%',
  },
  threeDContainer: {
    width: '100%',
    height: '100%',
  },
  pdfContainer: {
    width: '100%',
    height: '100%',
  },
  navArrowBtn: {
    position: 'absolute',
    top: '47%',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  navArrowLeft: {
    left: 14,
  },
  navArrowRight: {
    right: 14,
  },
  viewerBottomFilmstrip: {
    backgroundColor: '#0B1120',
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingVertical: 10,
  },
  filmstripScrollContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  filmstripItem: {
    width: 62,
    height: 46,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    position: 'relative',
  },
  filmstripItemActive: {
    borderColor: '#F4AD21',
    shadowColor: '#F4AD21',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
  },
  filmstripThumb: {
    width: '100%',
    height: '100%',
  },
  filmstripThumbDim: {
    opacity: 0.5,
  },
  filmstripFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  filmstripActiveDot: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#F4AD21',
  },
});
