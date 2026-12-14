import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ImageBackground,
  Animated,
  Easing,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Search,
  ChevronRight,
  X,
  Zap,
  Info,
  Edit3,
  Home,
  Box,
  Video,
  Layers,
  FileText,
} from 'lucide-react-native';
import { ProductMediaAsset, KioskProduct, KioskCategory, KioskSubCategory, KioskResponsiveMetrics } from '../types/kiosk';
import { WhiteboardModal } from './WhiteboardModal';
import { KioskBackButton } from './KioskBackButton';
import { MediaModal } from './MediaModal';
import { KioskScrollContainer } from './KioskScrollContainer';
import { ExcelLogoSvg, SinceLogoSvg } from './SvgLogos';
import { KioskGlobalSearchBar } from './KioskGlobalSearchBar';
import { useInactivityTimer } from './InactivityTracker';
import { useAppVersion } from '../hooks/useAppVersion';
import { syncService } from '../services/syncService';
import {
  KIOSK_COLOR_COMBOS,
  getColorCombo,
  getRandomColorCombo,
} from '../constants/colorCombos';
import { kioskColors, kioskIcons, kioskRadii, kioskShadows } from '../theme/kioskTheme';
import {
  resolveCategoryThumbnail,
  resolveCategoryDescription,
  KIOSK_BRAND_BORDER,
  KIOSK_BRAND_BORDER_ACTIVE,
  KIOSK_ACTIVE_BG_DARK_GRADIENT,
  KIOSK_DEFAULT_CARD_GRADIENT,
  getCategoryGradientColors,
  KIOSK_CARD_GRADIENT_LOCATIONS,
} from '../utils/kioskDesignHelper';
import { renderGridRows } from './KioskGridRows';

// ── Interactive Spring Touch Card Component with Tactile Kiosk Feedback ──
const AnimatedCard: React.FC<{
  onPress: () => void;
  style?: any;
  children: React.ReactNode | ((active: boolean) => React.ReactNode);
  activeOpacity?: number;
  accessible?: boolean;
  accessibilityLabel?: string;
  isActive?: boolean;
}> = ({ onPress, style, children, activeOpacity = 0.92, accessible, accessibilityLabel, isActive = false }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const [isPressed, setIsPressed] = useState(false);

  const handlePressIn = () => {
    setIsPressed(true);
    Animated.spring(scale, {
      toValue: 0.97,
      useNativeDriver: true,
      speed: 28,
      bounciness: 3,
    }).start();
  };

  const handlePressOut = () => {
    setIsPressed(false);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 22,
      bounciness: 5,
    }).start();
  };

  const active = isPressed || isActive;

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <TouchableOpacity
        activeOpacity={activeOpacity}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessible={accessible}
        accessibilityLabel={accessibilityLabel}
        style={{ flex: 1, width: '100%', height: '100%', overflow: 'hidden', borderRadius: 14 }}
      >
        <View style={styles.cardTouchInner}>
          {typeof children === 'function' ? children(active) : children}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

// Re-export curated color combinations and helper utilities
export { KIOSK_COLOR_COMBOS, getColorCombo, getRandomColorCombo };

interface PortraitKioskLayoutProps {
  metrics: KioskResponsiveMetrics;
  products: KioskProduct[];
  categories: KioskCategory[];
  selectedCategory: string;
  searchQuery: string;
  activeTab?: 'home' | 'products' | 'about';
  isScreensaverActive?: boolean;
  onSelectCategory: (catId: string) => void;
  onSearchChange: (query: string) => void;
  onSelectProduct: (product: KioskProduct) => void;
  onSelectTab?: (tab: 'home' | 'products' | 'about') => void;
  onLogout?: () => void;
  onOpenMediaViewer?: (product: KioskProduct, initialAssetId?: string) => void;
  onOpenLibrary?: () => void;
}

export const PortraitKioskLayout: React.FC<PortraitKioskLayoutProps> = ({
  metrics,
  products,
  categories,
  selectedCategory,
  searchQuery,
  isScreensaverActive,
  onSelectCategory,
  onSearchChange,
  onSelectProduct,
  onLogout,
  onOpenMediaViewer,
  onOpenLibrary,
}) => {
  const { resetTimer } = useInactivityTimer();
  const { scaleFont, scaleSpacing, width: screenWidth, height: screenHeight, crispTextProps } = metrics;
  const appVersion = useAppVersion();
  const [isWhiteboardOpen, setIsWhiteboardOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const handleForceSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncMessage('Syncing...');
    try {
      await syncService.performFullContentSync();
      setSyncMessage('Synced!');
      setTimeout(() => setSyncMessage(null), 3000);
    } catch (err) {
      setSyncMessage('Sync error');
      setTimeout(() => setSyncMessage(null), 3000);
    } finally {
      setSyncing(false);
    }
  };

  // Active sub-view in Portrait mode: null for Category Selection, catId for Category Products List
  const [activeCategory, setActiveCategory] = useState<string | null>(
    selectedCategory === 'all' ? null : selectedCategory
  );
  // Active sub-category
  const [activeSubCategory, setActiveSubCategory] = useState<string | null>(null);

  // Selected product for Bottom Sheet Popup
  const [selectedProductDetail, setSelectedProductDetail] = useState<KioskProduct | null>(null);
  // Fullscreen media preview (3D or Video)
  const [previewMediaAsset, setPreviewMediaAsset] = useState<ProductMediaAsset | null>(null);

  // Sync activeCategory and activeSubCategory with selectedCategory prop
  useEffect(() => {
    if (selectedCategory === 'all') {
      setActiveCategory(null);
      setActiveSubCategory(null);
    } else {
      setActiveCategory(selectedCategory);
    }
  }, [selectedCategory]);

  // Immediately close modals when screensaver activates
  useEffect(() => {
    if (isScreensaverActive) {
      setSelectedProductDetail(null);
      setIsWhiteboardOpen(false);
      setIsSearchOpen(false);
    }
  }, [isScreensaverActive]);

  // Dedicated large category card dimensions for Main Screen in Portrait orientation
  const catColumns = screenWidth >= 1100 ? 3 : 2;
  const catHorizontalPadding = scaleSpacing(16);
  const catGridGap = scaleSpacing(12);
  const controlHeight = scaleSpacing(screenWidth < 500 ? 36 : 40);
  const catTotalGaps = (catColumns - 1) * catGridGap;
  const catAvailableWidth = screenWidth - (catHorizontalPadding * 2);
  const categoryCardWidth = Math.floor((catAvailableWidth - catTotalGaps) / catColumns);
  const categoryCardHeight = Math.max(scaleSpacing(200), Math.min(scaleSpacing(300), Math.round(categoryCardWidth * 1.12)));
  const catGridWidth = catColumns * categoryCardWidth + (catColumns - 1) * catGridGap;

  // Responsive product card layout calculation for technical catalog
  const numColumns = screenWidth >= 900 ? 4 : screenWidth >= 600 ? 3 : 2;
  const horizontalPadding = scaleSpacing(16);
  const gridGap = scaleSpacing(12);
  const totalGaps = (numColumns - 1) * gridGap;
  const availableWidth = screenWidth - (horizontalPadding * 2);
  const cardWidth = Math.floor((availableWidth - totalGaps) / numColumns);
  // Proportions: allow ample card height for product photo + full legible name
  const cardHeight = Math.min(295, Math.max(225, Math.round(cardWidth * 1.34)));

  // Screen transition animation when switching categories, subcategories or search queries
  const contentFadeAnim = useRef(new Animated.Value(1)).current;
  const contentTranslateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    contentFadeAnim.setValue(0);
    contentTranslateAnim.setValue(16);
    Animated.parallel([
      Animated.timing(contentFadeAnim, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(contentTranslateAnim, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeCategory, activeSubCategory, searchQuery]);

  // Subtle ambient attention pulse on Kiosk interactive CTA
  const pulseAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.04,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, []);

  // Bottom Sheet Animation Value
  const sheetAnim = useRef(new Animated.Value(600)).current;

  useEffect(() => {
    if (selectedProductDetail) {
      Animated.timing(sheetAnim, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else {
      sheetAnim.setValue(600);
    }
  }, [selectedProductDetail]);

  // Immediately close bottom sheet and whiteboard if screensaver activates
  useEffect(() => {
    if (isScreensaverActive) {
      setSelectedProductDetail(null);
      setIsWhiteboardOpen(false);
    }
  }, [isScreensaverActive]);

  const closeBottomSheet = () => {
    Animated.timing(sheetAnim, {
      toValue: 600,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      setSelectedProductDetail(null);
    });
  };

  const activeCategoryObj = categories.find((c) => c.id === activeCategory);
  const activeSubCategoryObj = activeCategoryObj?.subcategories?.find(
    (sc) => sc.id === activeSubCategory
  );

  const categoryProductsCount = products.filter((p) => {
    if (p.parentId) return false;
    if (!activeCategoryObj) return false;
    const catTarget = (activeCategoryObj.id || activeCategoryObj.code || activeCategoryObj.name).toLowerCase();
    return (
      p.category?.toLowerCase() === catTarget ||
      p.categoryId?.toLowerCase() === catTarget ||
      p.categoryCode?.toLowerCase() === catTarget ||
      (p.categoryName && p.categoryName.toLowerCase() === catTarget) ||
      (p.categoryName && activeCategoryObj.name && p.categoryName.toLowerCase().includes(activeCategoryObj.name.toLowerCase()))
    );
  }).length;

  // Filter products by category, sub-category, and search
  const filteredProducts = products.filter((p) => {
    // Child products (variants) must never be displayed in the product listing
    if (p.parentId) return false;

    const query = searchQuery.trim().toLowerCase();
    if (query) {
      return p.name.toLowerCase().includes(query);
    }

    const rawTarget = activeCategory || selectedCategory || 'all';
    const targetCat = rawTarget.trim().toLowerCase();

    let matchesCat = !targetCat || targetCat === 'all';
    if (!matchesCat) {
      const activeCatName = activeCategoryObj?.name?.toLowerCase() || '';

      matchesCat = Boolean(
        p.category?.toLowerCase() === targetCat ||
        p.categoryId?.toLowerCase() === targetCat ||
        p.categoryCode?.toLowerCase() === targetCat ||
        (activeCatName && p.categoryName?.toLowerCase() === activeCatName) ||
        (p.categoryName && p.categoryName.toLowerCase().includes(targetCat)) ||
        (activeCatName && p.categoryName && activeCatName.includes(p.categoryName.toLowerCase()))
      );
    }

    if (!matchesCat) return false;

    if (activeSubCategory && activeSubCategory !== 'all') {
      const targetSub = activeSubCategory.trim().toLowerCase();
      const subCatName = activeSubCategoryObj?.name?.toLowerCase() || '';

      const matchesSub = Boolean(
        p.subCategory?.toLowerCase() === targetSub ||
        p.subCategoryId?.toLowerCase() === targetSub ||
        p.subCategoryCode?.toLowerCase() === targetSub ||
        (subCatName && p.subCategoryName?.toLowerCase() === subCatName) ||
        (p.subCategoryName && p.subCategoryName.toLowerCase().includes(targetSub)) ||
        (subCatName && p.subCategoryName && subCatName.includes(p.subCategoryName.toLowerCase()))
      );
      return matchesSub;
    }

    return true;
  });

  // Dynamically collected categories list (excluding "all")
  const displayCategories = categories.filter((c) => c.id !== 'all');

  // Scroll height and content height measurements for adaptive centering
  const [catScrollHeight, setCatScrollHeight] = useState(0);
  const [catContentHeight, setCatContentHeight] = useState(0);
  const [prodScrollHeight, setProdScrollHeight] = useState(0);
  const [prodContentHeight, setProdContentHeight] = useState(0);

  const isCatScrollable = catScrollHeight > 0 && catContentHeight > catScrollHeight;
  const isProdScrollable = prodScrollHeight > 0 && prodContentHeight > prodScrollHeight;

  // Fallback specs generator
  const getProductSpecs = (prod: KioskProduct): Record<string, string> => {
    const baseSpecs: Record<string, string> = (prod.specifications && Object.keys(prod.specifications).length > 0)
      ? { ...prod.specifications }
      : {};
    if (prod.subCategoryName) {
      baseSpecs['Sub-Category'] = prod.subCategoryName;
    }
    return baseSpecs;
  };

  return (
    <View style={styles.rootContainer}>
      {/* Clean neutral canvas (matches excelearthings.com grey) */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: kioskColors.background }]} />

      {/* Interactive Digital Whiteboard Modal */}
      <WhiteboardModal visible={isWhiteboardOpen} onClose={() => setIsWhiteboardOpen(false)} />

      {/* ── EXPANDED HEADER WITH GRADIENT BLUE BACKGROUND ── */}
      <LinearGradient
        colors={['#021663', '#002581']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.expandedHeaderBg, { minHeight: scaleSpacing(92) }]}
      >
        <View style={[styles.headerTopRow, { paddingHorizontal: catHorizontalPadding, paddingTop: scaleSpacing(18), paddingBottom: scaleSpacing(14) }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginRight: scaleSpacing(10) }}>
            <ExcelLogoSvg
              width={Math.min(scaleSpacing(165), Math.round(screenWidth * 0.34))}
              height={Math.min(scaleSpacing(44), Math.round(screenWidth * 0.34 * 0.265))}
            />
          </View>

          <View style={[styles.headerActionsRow, { gap: scaleSpacing(screenWidth < 500 ? 6 : 10) }]}>
            {/* Standardized Home Button (Icon Only matching Landscape) */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                setActiveCategory(null);
                setActiveSubCategory(null);
                onSelectCategory('all');
                onSearchChange('');
              }}
              style={[styles.homeBtn, { width: controlHeight, height: controlHeight }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Home size={scaleFont(17)} color={kioskColors.accentBlue} strokeWidth={2.2} />
            </TouchableOpacity>

            {/* Standardized Search Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setIsSearchOpen((prev) => !prev)}
              style={[
                styles.headerPillBtn,
                {
                  paddingHorizontal: scaleSpacing(screenWidth < 500 ? 10 : 14),
                  height: controlHeight,
                },
              ]}
            >
              <Search size={scaleFont(screenWidth < 500 ? 13 : 14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
              <Text style={[styles.headerPillBtnText, { fontSize: scaleFont(screenWidth < 500 ? 11.5 : 12) }]}>Search</Text>
            </TouchableOpacity>

            {/* Standardized Whiteboard Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setIsWhiteboardOpen(true)}
              style={[
                styles.headerPillBtn,
                {
                  paddingHorizontal: scaleSpacing(screenWidth < 500 ? 10 : 14),
                  height: controlHeight,
                },
              ]}
            >
              <Edit3 size={scaleFont(screenWidth < 500 ? 13 : 14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
              <Text style={[styles.headerPillBtnText, { fontSize: scaleFont(screenWidth < 500 ? 11.5 : 12) }]}>Whiteboard</Text>
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>
      <LinearGradient
        colors={['#B9780C', '#F4AD21', '#FFBE55', '#F4AD21']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ height: scaleSpacing(3) }}
      />

      {/* Search Input Bar (when active) */}
      {(isSearchOpen || searchQuery.length > 0) && (
        <View style={styles.searchBarWrapper}>
          <KioskGlobalSearchBar
            products={products}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            onSelectProduct={(p) => {
              if (onSelectProduct) {
                onSelectProduct(p);
              } else {
                setSelectedProductDetail(p);
              }
            }}
            metrics={metrics}
            isLandscape={false}
            autoFocus={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
          />
        </View>
      )}

      {/* ── VIEW 1: DYNAMIC CATEGORY SELECTION SCREEN ── */}
      {/* ── ANIMATED BODY CONTAINER WITH SMOOTH GLIDE-IN KIOSK TRANSITIONS ── */}
      <Animated.View
        style={[
          styles.animatedContentWrapper,
          {
            opacity: contentFadeAnim,
            transform: [{ translateY: contentTranslateAnim }],
          },
        ]}
      >
        {!activeCategory && !searchQuery.trim() ? (
          <KioskScrollContainer
            showsVerticalScrollIndicator={false}
            bounces={true}
            style={styles.categoryScrollView}
            contentContainerStyle={[
              styles.scrollBodyContainer,
              isCatScrollable ? styles.scrollBodyScrollable : styles.scrollBodyCentered,
            ]}
            onLayout={(e) => setCatScrollHeight(e.nativeEvent.layout.height)}
            onContentSizeChange={(_w, h) => setCatContentHeight(h)}
          >
            <View style={[styles.portraitSectionHead, { width: catGridWidth, marginBottom: scaleSpacing(14), gap: scaleSpacing(12) }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSpacing(10) }}>
                <View style={[styles.sectionAccentBar, { height: scaleSpacing(30), width: scaleSpacing(4) }]} />
                <View>
                  <Text style={[styles.sectionEyebrow, { fontSize: scaleFont(10.5) }]} {...crispTextProps}>EXCEL EARTHINGS · SINCE 2006</Text>
                  <Text style={[styles.sectionTitle, { fontSize: scaleFont(19) }]} {...crispTextProps}>Product Categories</Text>
                </View>
              </View>

              {(products.length > 0 || onOpenLibrary) && (
                <View style={{ flexDirection: 'row', gap: scaleSpacing(10) }}>
                  {onOpenLibrary && (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={onOpenLibrary}
                      style={[styles.secondaryCtaBtn, { flex: 1, height: controlHeight + scaleSpacing(4), gap: scaleSpacing(8) }]}
                    >
                      <Layers size={scaleFont(15)} color={kioskColors.accentBlue} strokeWidth={2.2} />
                      <Text style={[styles.secondaryCtaBtnText, { fontSize: scaleFont(13) }]} {...crispTextProps}>
                        Media Library
                      </Text>
                    </TouchableOpacity>
                  )}
                  {products.length > 0 && (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => {
                        setActiveCategory('all');
                        onSelectCategory('all');
                      }}
                      style={[styles.portraitAllProductsBtn, { flex: 1, height: controlHeight + scaleSpacing(4), gap: scaleSpacing(8) }]}
                    >
                      <Text style={[styles.portraitAllProductsBtnText, { fontSize: scaleFont(13) }]} {...crispTextProps}>
                        View All Products
                      </Text>
                      <ChevronRight size={scaleFont(15)} color="#FFFFFF" strokeWidth={2.4} />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>

            <View style={[styles.cardGrid, { width: catGridWidth, flexDirection: 'column', flexWrap: 'nowrap', rowGap: catGridGap, columnGap: 0, justifyContent: 'flex-start' }]}>
              {renderGridRows(displayCategories.map((cat, idx) => {
                const catProdCount = products.filter((p) => {
                  const catTarget = (cat.id || cat.code || cat.name).toLowerCase();
                  return (
                    p.category?.toLowerCase() === catTarget ||
                    p.categoryId?.toLowerCase() === catTarget ||
                    p.categoryCode?.toLowerCase() === catTarget ||
                    (p.categoryName && p.categoryName.toLowerCase() === catTarget) ||
                    (p.categoryName && cat.name && p.categoryName.toLowerCase().includes(cat.name.toLowerCase()))
                  );
                }).length;
                const imageUrl = resolveCategoryThumbnail(cat);
                const isCardSelected = activeCategory === cat.id;

                return (
                  <AnimatedCard
                    key={cat.id || idx}
                    onPress={() => {
                      setActiveCategory(cat.id);
                      setActiveSubCategory(null);
                      onSelectCategory(cat.id);
                    }}
                    isActive={isCardSelected}
                    accessible={true}
                    accessibilityLabel={cat.name}
                    style={[
                      styles.categoryKioskCard,
                      {
                        width: categoryCardWidth,
                        height: categoryCardHeight,
                      },
                    ]}
                  >
                    {(active) => (
                      <View style={styles.cardBoxFillWrapper}>
                        {/* 1. Full-bleed Picture */}
                        <Image
                          source={{ uri: imageUrl }}
                          style={StyleSheet.absoluteFill}
                          resizeMode="cover"
                          fadeDuration={0}
                        />

                        {/* 2. Active Touch Tint Feedback */}
                        {active && <View style={styles.cardActivePhotoOverlay} />}

                        {/* 3. Bottom Scattered Gradient matching the picture's color */}
                        <LinearGradient
                          colors={getCategoryGradientColors(cat)}
                          locations={KIOSK_CARD_GRADIENT_LOCATIONS}
                          style={styles.cardGradientOverlay}
                        >
                          {/* 4. Writing of the category on top of the gradient */}
                          <View style={[styles.cardBottomWriting, { padding: scaleSpacing(14), paddingTop: scaleSpacing(10) }]}>
                            <View style={styles.cardBottomTextCol}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: scaleSpacing(8) }}>
                                <View style={[styles.cardGoldRule, { width: scaleSpacing(24), height: scaleSpacing(3) }]} />
                                <View
                                  style={[
                                    styles.cardBottomArrowCircle,
                                    { width: scaleSpacing(30), height: scaleSpacing(30), borderRadius: scaleSpacing(15) },
                                    active && styles.cardBottomArrowCircleActive,
                                  ]}
                                >
                                  <ChevronRight
                                    size={scaleFont(15)}
                                    color={active ? kioskColors.brandNavy : '#FFFFFF'}
                                    strokeWidth={2.6}
                                  />
                                </View>
                              </View>
                              <Text
                                numberOfLines={2}
                                style={[
                                  styles.cardBottomTitle,
                                  { fontSize: scaleFont(16.5), lineHeight: scaleFont(21) },
                                ]}
                                {...crispTextProps}
                              >
                                {cat.name}
                              </Text>
                            </View>
                          </View>
                        </LinearGradient>

                        {/* 5. Active highlight border */}
                        {active && <View style={styles.cardActiveGlowBorder} />}
                      </View>
                    )}
                  </AnimatedCard>
                );
              }) ?? [], catColumns, catGridGap, 'cat')}
            </View>
          </KioskScrollContainer>
        ) : activeCategory && activeCategory !== 'all' && !activeSubCategory && !searchQuery.trim() && (activeCategoryObj?.subcategories?.length ?? 0) > 0 ? (
          /* ── VIEW 2: SUB-CATEGORY SELECTION SCREEN ── */
          <View style={styles.categoryProductsView}>
            <View style={styles.catSubHeader}>
              <KioskBackButton
                onPress={() => {
                  setActiveCategory(null);
                  setActiveSubCategory(null);
                  onSelectCategory('all');
                }}
                label="Categories"
              />

              <View style={styles.catSubHeaderInfo}>
                <Text numberOfLines={1} style={[styles.catHeaderTitle, { fontSize: scaleFont(17) }]}>
                  {activeCategoryObj?.name}
                </Text>
              </View>
            </View>

            <KioskScrollContainer
              showsVerticalScrollIndicator={false}
              bounces={true}
              style={styles.categoryScrollView}
              contentContainerStyle={[
                styles.scrollBodyContainer,
                styles.scrollBodyScrollable,
              ]}
            >
              {categoryProductsCount > 0 && (
                <View style={[styles.portraitTopActionRow, { width: catGridWidth, paddingHorizontal: 0, marginBottom: scaleSpacing(14) }]}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => {
                      setActiveSubCategory('all');
                    }}
                    style={[styles.portraitAllProductsBtn, { alignSelf: 'stretch', height: controlHeight + scaleSpacing(4), gap: scaleSpacing(8) }]}
                  >
                    <Text numberOfLines={1} style={[styles.portraitAllProductsBtnText, { fontSize: scaleFont(13) }]} {...crispTextProps}>
                      View All {activeCategoryObj?.name}
                    </Text>
                    <ChevronRight size={scaleFont(15)} color="#FFFFFF" strokeWidth={2.4} />
                  </TouchableOpacity>
                </View>
              )}

              <View style={[styles.cardGrid, { width: catGridWidth, flexDirection: 'column', flexWrap: 'nowrap', rowGap: catGridGap, columnGap: 0, justifyContent: 'flex-start' }]}>
                {renderGridRows(activeCategoryObj?.subcategories?.map((subCat, idx) => {
                  const subCatProdCount = products.filter((p) => {
                    const target = (subCat.id || subCat.code || subCat.name).toLowerCase();
                    return (
                      p.subCategory?.toLowerCase() === target ||
                      p.subCategoryId?.toLowerCase() === target ||
                      p.subCategoryCode?.toLowerCase() === target ||
                      (p.subCategoryName && p.subCategoryName.toLowerCase() === target) ||
                      (p.subCategoryName && subCat.name && p.subCategoryName.toLowerCase().includes(subCat.name.toLowerCase()))
                    );
                  }).length;
                  const imageUrl = resolveCategoryThumbnail(subCat);
                  const description = resolveCategoryDescription(subCat);
                  const isCardSelected = activeSubCategory === subCat.id;

                  return (
                    <AnimatedCard
                      key={subCat.id || idx}
                      onPress={() => {
                        setActiveSubCategory(subCat.id);
                      }}
                      isActive={isCardSelected}
                      accessible={true}
                      accessibilityLabel={subCat.name}
                      style={[
                        styles.categoryKioskCard,
                        {
                          width: categoryCardWidth,
                          height: categoryCardHeight,
                        },
                      ]}
                    >
                      {(active) => (
                        <View style={styles.subCatCardWrapper}>
                          {/* 1. Contained Subcategory Image Area */}
                          <View style={styles.subCatImgArea}>
                            <Image
                              source={{ uri: imageUrl }}
                              style={styles.subCatImgContain}
                              resizeMode="contain"
                              fadeDuration={0}
                            />
                          </View>

                          {/* 2. Active Touch Tint Feedback */}
                          {active && <View style={styles.cardActivePhotoOverlay} />}

                          {/* 3. Bottom Solid/Gradient Strip for Razor-Sharp High-Contrast Typography */}
                          <View style={styles.subCatBottomBar}>
                            {/* 4. Navy title on a clean white caption with gold rule */}
                            <View style={[styles.subCatBottomWriting, { paddingHorizontal: scaleSpacing(12), paddingVertical: scaleSpacing(12) }]}>
                              <View style={styles.cardBottomTextCol}>
                                <View style={[styles.cardGoldRule, { width: scaleSpacing(22), height: scaleSpacing(3), marginBottom: scaleSpacing(6) }]} />
                                <Text
                                  numberOfLines={3}
                                  style={[
                                    styles.subCatCardTitle,
                                    {
                                      fontSize: scaleFont(13.5),
                                      lineHeight: Math.round(scaleFont(13.5) * 1.32),
                                    },
                                  ]}
                                  {...crispTextProps}
                                >
                                  {subCat.name}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.subCatArrowCircle,
                                  { width: scaleSpacing(30), height: scaleSpacing(30), borderRadius: scaleSpacing(15) },
                                  active && { backgroundColor: kioskColors.brandGold },
                                ]}
                              >
                                <ChevronRight
                                  size={scaleFont(14)}
                                  color={active ? kioskColors.brandNavy : '#FFFFFF'}
                                  strokeWidth={2.6}
                                />
                              </View>
                            </View>
                          </View>

                          {/* 5. Active highlight border */}
                          {active && <View style={styles.cardActiveGlowBorder} />}
                        </View>
                      )}
                    </AnimatedCard>
                  );
                }) ?? [], catColumns, catGridGap, 'sub')}
              </View>
            </KioskScrollContainer>
          </View>
        ) : (
          /* ── VIEW 3: DYNAMIC PRODUCTS SCREEN ── */
          <View style={styles.categoryProductsView}>
            {/* Sub-Header with Standardized Back Button */}
            <View style={styles.catSubHeader}>
              <KioskBackButton
                onPress={() => {
                  if (activeSubCategory && (activeCategoryObj?.subcategories?.length ?? 0) > 0) {
                    setActiveSubCategory(null);
                  } else {
                    setActiveCategory(null);
                    setActiveSubCategory(null);
                    onSelectCategory('all');
                  }
                }}
                label={activeSubCategory && (activeCategoryObj?.subcategories?.length ?? 0) > 0 ? (activeCategoryObj?.name || 'Back') : 'Categories'}
              />

              <View style={styles.catSubHeaderInfo}>
                {activeSubCategoryObj ? (
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: scaleFont(11), color: kioskColors.textSecondary, fontWeight: '600', marginBottom: 1 }} {...crispTextProps}>
                      {activeCategoryObj?.name} ›
                    </Text>
                    <Text numberOfLines={1} style={[styles.catHeaderTitle, { fontSize: scaleFont(16) }]} {...crispTextProps}>
                      {activeSubCategoryObj.name}
                    </Text>
                  </View>
                ) : (
                  <Text numberOfLines={1} style={[styles.catHeaderTitle, { fontSize: scaleFont(17) }]} {...crispTextProps}>
                    {activeCategoryObj?.name || 'All Products'}
                  </Text>
                )}
              </View>
            </View>

            {/* Horizontal Quick Filter Strip for Sibling Sub-Categories or Main Categories */}
            <View style={styles.quickFilterStrip}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickFilterScroll}
              >
                {activeCategoryObj && (activeCategoryObj.subcategories?.length ?? 0) > 0 ? (
                  <>
                    <TouchableOpacity
                      activeOpacity={0.82}
                      onPress={() => setActiveSubCategory('all')}
                      style={[
                        styles.quickFilterPill,
                        (activeSubCategory === 'all' || !activeSubCategory) && styles.quickFilterPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickFilterText,
                          (activeSubCategory === 'all' || !activeSubCategory) && styles.quickFilterTextActive,
                          { fontSize: scaleFont(12) },
                        ]}
                      >
                        All
                      </Text>
                    </TouchableOpacity>
                    {activeCategoryObj.subcategories!.map((sc) => {
                      const isSelected = activeSubCategory === sc.id;
                      return (
                        <TouchableOpacity
                          key={sc.id}
                          activeOpacity={0.82}
                          onPress={() => setActiveSubCategory(sc.id)}
                          style={[
                            styles.quickFilterPill,
                            isSelected && styles.quickFilterPillActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.quickFilterText,
                              isSelected && styles.quickFilterTextActive,
                              { fontSize: scaleFont(12) },
                            ]}
                          >
                            {sc.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      activeOpacity={0.82}
                      onPress={() => {
                        setActiveCategory('all');
                        setActiveSubCategory(null);
                        onSelectCategory('all');
                      }}
                      style={[
                        styles.quickFilterPill,
                        (activeCategory === 'all' || !activeCategory) && styles.quickFilterPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickFilterText,
                          (activeCategory === 'all' || !activeCategory) && styles.quickFilterTextActive,
                          { fontSize: scaleFont(12) },
                        ]}
                      >
                        All
                      </Text>
                    </TouchableOpacity>
                    {displayCategories.map((c) => {
                      const isSelected = activeCategory === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          activeOpacity={0.82}
                          onPress={() => {
                            setActiveCategory(c.id);
                            setActiveSubCategory(null);
                            onSelectCategory(c.id);
                          }}
                          style={[
                            styles.quickFilterPill,
                            isSelected && styles.quickFilterPillActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.quickFilterText,
                              isSelected && styles.quickFilterTextActive,
                              { fontSize: scaleFont(12) },
                            ]}
                          >
                            {c.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </>
                )}
              </ScrollView>
            </View>

            {/* Product Cards Grid */}
            <KioskScrollContainer
              showsVerticalScrollIndicator={false}
              bounces={true}
              style={styles.categoryScrollView}
              contentContainerStyle={[
                styles.scrollBodyContainer,
                isProdScrollable ? styles.scrollBodyScrollable : styles.scrollBodyCentered,
              ]}
              onLayout={(e) => setProdScrollHeight(e.nativeEvent.layout.height)}
              onContentSizeChange={(_w, h) => setProdContentHeight(h)}
            >
              <View style={[styles.cardGrid, { width: numColumns * cardWidth + (numColumns - 1) * gridGap, alignSelf: 'center', flexDirection: 'column', flexWrap: 'nowrap', rowGap: gridGap, columnGap: 0, justifyContent: 'flex-start' }]}>
                {renderGridRows(filteredProducts.map((prod, idx) => {
                  const combo = getColorCombo(prod.id || prod.name, idx);

                  return (
                    <AnimatedCard
                      key={prod.id || idx}
                      onPress={() => setSelectedProductDetail(prod)}
                      style={[
                        styles.kioskCard,
                        {
                          width: cardWidth,
                          height: cardHeight,
                          backgroundColor: combo.bg,
                          borderColor: combo.borderColor,
                        },
                      ]}
                    >
                      {/* Dynamic Product Image */}
                      <View style={styles.cardImgContainer}>
                        {prod.image ? (
                          <Image
                            source={{ uri: prod.image }}
                            style={styles.cardImg}
                            resizeMode="contain"
                            fadeDuration={0}
                          />
                        ) : (
                          <View style={styles.fallbackIconCircle}>
                            <Zap size={scaleFont(26)} color={combo.arrowBg} strokeWidth={kioskIcons.strokeWidth} />
                          </View>
                        )}
                      </View>

                      {/* Card Footer */}
                      <View style={styles.cardFooterRow}>
                        <View style={styles.cardFooterTextCol}>
                          <Text
                            numberOfLines={3}
                            style={[
                              styles.cardTitleText,
                              {
                                fontSize: cardWidth < 175 ? scaleFont(12) : scaleFont(13),
                                lineHeight: cardWidth < 175 ? Math.round(scaleFont(12) * 1.32) : Math.round(scaleFont(13) * 1.32),
                              },
                            ]}
                            {...crispTextProps}
                          >
                            {prod.name}
                          </Text>
                        </View>
                        <View style={[styles.arrowCircleBtn, { backgroundColor: combo.arrowBg, width: scaleSpacing(26), height: scaleSpacing(26), borderRadius: scaleSpacing(13) }]}>
                          <ChevronRight size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.6} />
                        </View>
                      </View>
                    </AnimatedCard>
                  );
                }) ?? [], numColumns, gridGap, 'prod')}
                {filteredProducts.length === 0 && (
                  <View style={styles.emptyState}>
                    <Text style={[styles.emptyStateText, { fontSize: scaleFont(13) }]}>No products found matching this filter</Text>
                  </View>
                )}
              </View>
            </KioskScrollContainer>
          </View>
        )}
      </Animated.View>

      {/* ── APP VERSION / FORCE SYNC (SUBTLE LETTERING AT SIDE OF SCREEN) ── */}
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={handleForceSync}
        style={styles.portraitVersionBar}
      >
        <Text style={[styles.portraitVersionText, { fontSize: scaleFont(11) }]} {...crispTextProps}>
          {syncMessage || (appVersion.startsWith('v') ? appVersion : `v${appVersion}`)}
        </Text>
      </TouchableOpacity>

      {/* ── FIXED POSITION BOTTOM AD IMAGE ── */}
      <View style={styles.fixedBottomAdWrapper}>
        <Image
          source={require('../../assets/portrait_nature_footer.png')}
          style={[styles.fixedBottomAdImg, { height: Math.max(68, scaleSpacing(72)) }]}
          resizeMode="cover"
        />
      </View>

      {/* ── PRODUCT DETAIL BOTTOM SHEET MODAL ── */}
      <Modal supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        visible={!!selectedProductDetail}
        transparent
        animationType="none"
        statusBarTranslucent={true}
        onRequestClose={closeBottomSheet}
      >
        <TouchableWithoutFeedback onPress={closeBottomSheet}>
          <View style={styles.modalBackdrop} />
        </TouchableWithoutFeedback>

        <Animated.View
          style={[
            styles.bottomSheetContainer,
            { transform: [{ translateY: sheetAnim }] },
          ]}
        >
          {/* Elegant Top Grabber / Drag Indicator */}
          <View style={styles.sheetGrabberRow}>
            <View style={styles.dragHandleBar} />
          </View>

          {/* Modal Header Bar with Category Context & Generously Spaced Close Button */}
          <View style={styles.sheetHeaderRow}>
            <View style={styles.sheetHeaderBadge}>
              <View style={styles.sheetHeaderDot} />
              <Text style={[styles.sheetHeaderCategoryText, { fontSize: scaleFont(12) }]} {...crispTextProps}>
                {selectedProductDetail?.categoryName || activeCategoryObj?.name || 'Product Details'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={closeBottomSheet}
              style={styles.closeBtnCircle}
              activeOpacity={0.7}
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              accessibilityLabel="Close product details"
            >
              <X size={scaleFont(16)} color="#334155" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          {selectedProductDetail && (
            <KioskScrollContainer
              showsVerticalScrollIndicator={false}
              style={styles.sheetScrollFlex}
              contentContainerStyle={styles.sheetScroll}
            >
              <View style={styles.sheetMainImgContainer}>
                <Image
                  source={{ uri: selectedProductDetail.image }}
                  style={styles.sheetMainImg}
                  resizeMode="contain"
                />
              </View>

              {/* Media Action Quick Pills */}
              {(selectedProductDetail.mediaAssets?.some(
                (a) =>
                  (a.asset_type === 'THREE_D' ||
                    a.file_url?.toLowerCase().endsWith('.glb') ||
                    a.file_url?.toLowerCase().endsWith('.gltf')) &&
                  typeof a.file_url === 'string' &&
                  a.file_url.trim().length > 0
              ) ||
                selectedProductDetail.mediaAssets?.some((a) => a.asset_type === 'VIDEO')) && (
                <View style={styles.sheetMediaActionsRow}>
                  {selectedProductDetail.mediaAssets?.find(
                    (a) =>
                      (a.asset_type === 'THREE_D' ||
                        a.file_url?.toLowerCase().endsWith('.glb') ||
                        a.file_url?.toLowerCase().endsWith('.gltf')) &&
                      typeof a.file_url === 'string' &&
                      a.file_url.trim().length > 0
                  ) && (
                    <TouchableOpacity
                      style={styles.sheet3DBtn}
                      onPress={() => {
                        const a = selectedProductDetail.mediaAssets?.find(
                          (m) =>
                            (m.asset_type === 'THREE_D' ||
                              m.file_url?.toLowerCase().endsWith('.glb') ||
                              m.file_url?.toLowerCase().endsWith('.gltf')) &&
                            typeof m.file_url === 'string' &&
                            m.file_url.trim().length > 0
                        );
                        if (onOpenMediaViewer) {
                          closeBottomSheet();
                          onOpenMediaViewer(selectedProductDetail, a?.id);
                        } else if (a) {
                          setPreviewMediaAsset(a);
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <Box size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
                      <Text style={[styles.sheet3DBtnText, { fontSize: scaleFont(12.5) }]}>
                        Explore 3D Model
                      </Text>
                    </TouchableOpacity>
                  )}
                  {selectedProductDetail.mediaAssets?.find((a) => a.asset_type === 'VIDEO') && (
                    <TouchableOpacity
                      style={styles.sheetVideoBtn}
                      onPress={() => {
                        const a = selectedProductDetail.mediaAssets?.find((m) => m.asset_type === 'VIDEO');
                        if (onOpenMediaViewer) {
                          closeBottomSheet();
                          onOpenMediaViewer(selectedProductDetail, a?.id);
                        } else if (a) {
                          setPreviewMediaAsset(a);
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <Video size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
                      <Text style={[styles.sheetVideoBtnText, { fontSize: scaleFont(12.5) }]}>
                        Watch Video
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 2 }}>
                <View style={styles.sheetCatBadge}>
                  <Text style={[styles.sheetCatBadgeText, { fontSize: scaleFont(11.5) }]}>
                    {selectedProductDetail.categoryName || activeCategoryObj?.name || 'Catalog'}
                  </Text>
                </View>
                {(selectedProductDetail.subCategoryName || activeSubCategoryObj?.name) && (
                  <View style={[styles.sheetCatBadge, { backgroundColor: kioskColors.lightningGoldLight, borderColor: '#F6D58E' }]}>
                    <Text style={[styles.sheetCatBadgeText, { color: '#8A5A06', fontSize: scaleFont(11.5) }]}>
                      {selectedProductDetail.subCategoryName || activeSubCategoryObj?.name}
                    </Text>
                  </View>
                )}
              </View>

              <Text style={[styles.sheetProductTitle, { fontSize: scaleFont(20), lineHeight: Math.round(scaleFont(20) * 1.3) }]}>
                {selectedProductDetail.name}
              </Text>
              <Text style={[styles.sheetProductDesc, { fontSize: scaleFont(13), lineHeight: Math.round(scaleFont(13) * 1.45) }]}>
                {selectedProductDetail.description || selectedProductDetail.subtitle || 'Industrial Grade Component'}
              </Text>

              {/* Instant Full Specifications Button in Body */}
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => {
                  const prod = selectedProductDetail;
                  closeBottomSheet();
                  onSelectProduct(prod);
                }}
                style={styles.sheetInlineFullSpecsCard}
              >
                <View style={styles.sheetInlineLeft}>
                  <View style={styles.sheetInlineIconBox}>
                    <FileText size={scaleFont(16)} color="#002581" strokeWidth={2.2} />
                  </View>
                  <View style={styles.sheetInlineTextBox}>
                    <Text style={[styles.sheetInlineTitle, { fontSize: scaleFont(13.5) }]} {...crispTextProps}>
                      Technical Datasheet & Specifications
                    </Text>
                    <Text style={[styles.sheetInlineSub, { fontSize: scaleFont(11.5) }]} {...crispTextProps}>
                      View complete ratings, variants & dimensions
                    </Text>
                  </View>
                </View>
                <View style={styles.sheetInlineArrow}>
                  <ChevronRight size={scaleFont(15)} color="#002581" strokeWidth={2.6} />
                </View>
              </TouchableOpacity>

              {/* Technical Specifications Table */}
              <View style={styles.keySpecsContainer}>
                <View style={styles.keySpecsHeaderRow}>
                  <Info size={scaleFont(15)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                  <Text style={[styles.keySpecsHeader, { fontSize: scaleFont(14.5) }]}>Technical Specifications</Text>
                </View>
                {Object.entries(getProductSpecs(selectedProductDetail))
                  .slice(0, 8)
                  .map(([key, val], idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.specRow,
                        idx % 2 === 0 ? styles.specRowEven : styles.specRowOdd,
                      ]}
                    >
                      <Text style={[styles.specKey, { fontSize: scaleFont(12.5) }]}>{key}</Text>
                      <Text style={[styles.specVal, { fontSize: scaleFont(12.5) }]}>{val}</Text>
                    </View>
                  ))}
              </View>
            </KioskScrollContainer>
          )}

          {/* Bottom Action Footer - Always Pinned and Visible */}
          {selectedProductDetail && (
            <View style={styles.sheetFooter}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => {
                  const prod = selectedProductDetail;
                  closeBottomSheet();
                  onSelectProduct(prod);
                }}
                style={styles.fullDetailHeroBtn}
              >
                <LinearGradient
                  colors={['#002581', '#021663']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.fullDetailHeroGradient}
                >
                  <View style={styles.fullDetailHeroLeft}>
                    <View style={styles.fullDetailHeroIconCircle}>
                      <FileText size={scaleFont(16)} color="#FFFFFF" strokeWidth={2.4} />
                    </View>
                    <View style={styles.fullDetailHeroTextGroup}>
                      <Text style={[styles.fullDetailHeroTitle, { fontSize: scaleFont(14.5) }]} {...crispTextProps}>
                        Full Specifications Page
                      </Text>
                      <Text style={[styles.fullDetailHeroSubtitle, { fontSize: scaleFont(11) }]} {...crispTextProps}>
                        Open comprehensive parameters & certifications
                      </Text>
                    </View>
                  </View>
                  <View style={styles.fullDetailHeroArrowCircle}>
                    <ChevronRight size={scaleFont(15)} color="#002581" strokeWidth={2.8} />
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}
        </Animated.View>
      </Modal>

      {/* Fullscreen 3D & Media Asset Inspector Modal */}
      <MediaModal
        visible={!!previewMediaAsset}
        asset={previewMediaAsset}
        product={selectedProductDetail}
        onClose={() => setPreviewMediaAsset(null)}
        scaleFont={scaleFont}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  portraitTopActionRow: {
    width: '100%',
    paddingHorizontal: 12,
    marginBottom: 12,
    alignItems: 'center',
  },
  portraitSectionHead: {
    alignSelf: 'center',
  },
  sectionAccentBar: {
    backgroundColor: kioskColors.brandGold,
    borderRadius: 2,
  },
  sectionEyebrow: {
    color: kioskColors.brandGoldDeep,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 2,
    includeFontPadding: false,
  },
  sectionTitle: {
    color: kioskColors.brandNavy,
    fontWeight: '800',
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  secondaryCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.sm,
    borderWidth: 1.5,
    borderColor: kioskColors.accentBlueBorder,
  },
  secondaryCtaBtnText: {
    color: kioskColors.brandNavy,
    fontWeight: '700',
    letterSpacing: 0.2,
    includeFontPadding: false,
  },
  cardGoldRule: {
    backgroundColor: kioskColors.brandGold,
    borderRadius: 2,
  },
  cardBottomDesc: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontWeight: '500',
    includeFontPadding: false,
  },
  subCatArrowCircle: {
    backgroundColor: kioskColors.accentBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitAllProductsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: kioskColors.brandNavy,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: kioskRadii.sm,
    shadowColor: kioskColors.brandNavy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },
  portraitAllProductsBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
    includeFontPadding: false,
  },
  categoryScrollView: {
    flex: 1,
    width: '100%',
  },
  scrollBodyContainer: {
    flexGrow: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  scrollBodyCentered: {
    justifyContent: 'center',
    paddingVertical: 12,
  },
  scrollBodyScrollable: {
    justifyContent: 'flex-start',
    paddingTop: 16,
    paddingBottom: 28,
  },

  // ── Expanded Header with Earth Background ──
  expandedHeaderBg: {
    width: '100%',
    minHeight: 110,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderBottomWidth: 0,
  },
  expandedHeaderBgImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  headerTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 16,
  },
  officialWhiteLogoImg: {
    width: 175,
    height: 48,
  },
  homeBtn: {
    width: 38,
    height: 38,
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
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    height: 38,
    borderRadius: kioskRadii.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 4,
  },
  headerPillBtnText: {
    color: kioskColors.brandNavy,
    fontSize: 13,
    fontWeight: '700',
    includeFontPadding: false,
  },

  // ── Search Bar ──
  searchBarWrapper: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    zIndex: 1000,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: kioskRadii.md,
    paddingHorizontal: 14,
    height: 42,
  },
  searchInput: {
    flex: 1,
    color: kioskColors.textPrimary,
    fontWeight: '600',
    fontSize: 14,
    marginLeft: 8,
    includeFontPadding: false,
  },
  clearBtn: {
    padding: 6,
  },

  animatedContentWrapper: {
    flex: 1,
    width: '100%',
  },

  // ── Card Grid ──
  cardGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  // Redesigned Category Cards: Full-bleed photo, bottom scattered gradient, bold writing on top
  categoryKioskCard: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: kioskColors.brandNavy,
    borderWidth: 0,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 6,
  },
  cardBoxFillWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    backgroundColor: '#0F172A',
    overflow: 'hidden',
    borderRadius: 14,
  },
  subCatCardWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
  },
  subCatImgArea: {
    flex: 1,
    width: '100%',
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  subCatImgContain: {
    width: '100%',
    height: '100%',
  },
  subCatBottomBar: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: kioskColors.surfaceBorder,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    zIndex: 3,
  },
  subCatBottomWriting: {
    width: '100%',
    backgroundColor: 'transparent',
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subCatCardTitle: {
    color: kioskColors.brandNavy,
    fontWeight: '700',
    letterSpacing: -0.15,
    includeFontPadding: false,
    textShadowColor: 'transparent',
  },
  cardActivePhotoOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    zIndex: 2,
  },
  cardGradientOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
    justifyContent: 'flex-end',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    zIndex: 3,
  },
  cardBottomWriting: {
    width: '100%',
    backgroundColor: 'transparent',
    paddingHorizontal: 12,
    paddingBottom: 13,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBottomTextCol: {
    flex: 1,
    marginRight: 8,
    justifyContent: 'center',
  },
  cardBottomTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.2,
    includeFontPadding: false,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  cardBottomTitleActive: {
    color: '#FFFFFF',
  },
  cardBottomArrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  cardBottomArrowCircleActive: {
    backgroundColor: kioskColors.brandGold,
    borderColor: kioskColors.brandGold,
  },
  cardActiveGlowBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: '#F4AD21',
    borderRadius: 14,
    zIndex: 10,
    pointerEvents: 'none',
  },
  cardArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#002581',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  cardArrowCircleActive: {
    backgroundColor: '#002581',
    transform: [{ scale: 1.08 }],
  },
  kioskCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: kioskColors.surfaceBorder,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 3,
  },
  cardTouchInner: {
    width: '100%',
    height: '100%',
    justifyContent: 'space-between',
    borderRadius: 14,
    overflow: 'hidden',
  },
  cardImgContainer: {
    flex: 1,
    width: '100%',
    minHeight: 110,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  card3DBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EEF1F8',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: kioskRadii.xs,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.5)',
    zIndex: 5,
  },
  card3DBadgeText: {
    color: '#002581',
    fontSize: 10,
    fontWeight: '800',
  },
  cardVideoBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: kioskRadii.xs,
    borderWidth: 1,
    borderColor: 'rgba(232, 106, 124, 0.5)',
    zIndex: 5,
  },
  cardVideoBadgeText: {
    color: '#C8102E',
    fontSize: 10,
    fontWeight: '800',
  },
  sheetMediaActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginVertical: 10,
    flexWrap: 'wrap',
  },
  sheet3DBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#002581',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: '#F4AD21',
    ...kioskShadows.subtle,
  },
  sheet3DBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sheetVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#C8102E',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: '#E86A7C',
  },
  sheetVideoBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cardImg: {
    width: '85%',
    height: '85%',
  },
  fallbackIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooterRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.06)',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  cardTitleText: {
    fontWeight: '700',
    color: kioskColors.brandNavy,
    letterSpacing: -0.15,
    includeFontPadding: false,
  },
  cardVariantsRow: {
    marginTop: 2,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    backgroundColor: 'rgba(0, 37, 129, 0.08)',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(0, 37, 129, 0.15)',
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  cardVariantsText: {
    color: '#002581',
    fontWeight: '600',
    includeFontPadding: false,
  },
  cardFooterTextCol: {
    flex: 1,
    marginRight: 6,
    justifyContent: 'center',
  },
  productSkuText: {
    fontSize: 12,
    fontWeight: '700',
    color: kioskColors.textMuted,
    marginTop: 2,
    includeFontPadding: false,
  },
  arrowCircleBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.16,
    shadowRadius: 2,
    elevation: 2,
  },

  // ── View 2: Category Products Screen ──
  categoryProductsView: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
  },
  catSubHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  catSubHeaderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginLeft: 8,
  },
  catHeaderTitle: {
    fontWeight: '800',
    fontSize: 15,
    color: kioskColors.brandNavy,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  productCountPill: {
    backgroundColor: kioskColors.badgeBackground,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: kioskColors.badgeBorder,
  },
  productCountPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: kioskColors.accentBlue,
    includeFontPadding: false,
  },
  headerPillBtnCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: kioskColors.badgeBackground,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: kioskColors.badgeBorder,
  },
  headerPillBtnCompactText: {
    color: kioskColors.accentBlue,
    fontSize: 12,
    fontWeight: '700',
    includeFontPadding: false,
  },
  productBadgePill: {
    position: 'absolute',
    top: 3,
    left: 3,
    backgroundColor: '#FEF08A',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  productBadgeText: {
    color: '#854D0E',
    fontWeight: '800',
    fontSize: 11,
    includeFontPadding: false,
  },
  catCountBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: kioskRadii.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  catCountBadgeText: {
    color: '#FFFFFF',
    fontWeight: '800',
    includeFontPadding: false,
  },
  quickFilterStrip: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 8,
  },
  quickFilterScroll: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  quickFilterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: kioskRadii.full,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickFilterPillActive: {
    backgroundColor: kioskColors.brandNavy,
    borderColor: kioskColors.brandNavy,
  },
  quickFilterText: {
    color: '#334155',
    fontWeight: '700',
    includeFontPadding: false,
  },
  quickFilterTextActive: {
    color: '#FFFFFF',
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  emptyStateText: {
    color: kioskColors.textLightMuted,
    fontWeight: '600',
    fontSize: 13.5,
    includeFontPadding: false,
  },

  // ── Fixed Bottom Ad Banner & Version Bar ──
  portraitVersionBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 2,
    backgroundColor: 'transparent',
  },
  portraitVersionText: {
    color: kioskColors.textLightMuted,
    fontWeight: '600',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  fixedBottomAdWrapper: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
  },
  fixedBottomAdImg: {
    width: '100%',
    height: 68,
  },

  // ── Modal Bottom Sheet ──
  modalBackdrop: {
    flex: 1,
    backgroundColor: kioskColors.overlay,
  },
  bottomSheetContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '84%',
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingBottom: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 18,
    display: 'flex',
    flexDirection: 'column',
  },
  sheetGrabberRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  dragHandleBar: {
    width: 44,
    height: 4.5,
    backgroundColor: '#CBD5E1',
    borderRadius: 3,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    width: '100%',
    zIndex: 100,
  },
  sheetHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sheetHeaderDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#002581',
  },
  sheetHeaderCategoryText: {
    color: '#334155',
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  closeBtnCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  sheetScrollFlex: {
    flex: 1,
    minHeight: 0,
  },
  sheetScroll: {
    gap: 14,
    paddingTop: 10,
    paddingBottom: 20,
  },
  sheetMainImgContainer: {
    width: '100%',
    height: 200,
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
  },
  sheetMainImg: {
    width: '90%',
    height: '90%',
  },
  sheetCatBadge: {
    backgroundColor: '#EEF1F8',
    borderWidth: 1,
    borderColor: '#CBD3EA',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
  },
  sheetCatBadgeText: {
    color: kioskColors.accentBlue,
    fontWeight: '700',
    fontSize: 11.5,
    includeFontPadding: false,
  },
  sheetProductTitle: {
    fontWeight: '800',
    color: kioskColors.textPrimary,
    letterSpacing: -0.2,
  },
  sheetProductDesc: {
    color: '#475569',
    marginTop: -2,
  },
  sheetInlineFullSpecsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EEF1F8',
    borderWidth: 1.5,
    borderColor: '#CBD3EA',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginVertical: 4,
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  sheetInlineLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  sheetInlineIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#DDE3F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetInlineTextBox: {
    flex: 1,
  },
  sheetInlineTitle: {
    color: '#0F172A',
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  sheetInlineSub: {
    color: '#002581',
    fontWeight: '600',
    marginTop: 1.5,
  },
  sheetInlineArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DDE3F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keySpecsContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
    marginTop: 4,
  },
  keySpecsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  keySpecsHeader: {
    fontWeight: '800',
    color: kioskColors.textPrimary,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  specRowEven: {
    backgroundColor: '#FFFFFF',
  },
  specRowOdd: {
    backgroundColor: 'transparent',
  },
  specKey: {
    color: kioskColors.textMuted,
    fontWeight: '600',
    flex: 1,
  },
  specVal: {
    color: kioskColors.textPrimary,
    fontWeight: '700',
    flex: 1.2,
    textAlign: 'right',
  },
  sheetFooter: {
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    width: '100%',
    zIndex: 50,
  },
  fullDetailHeroBtn: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 5,
  },
  fullDetailHeroGradient: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  fullDetailHeroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  fullDetailHeroIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullDetailHeroTextGroup: {
    flex: 1,
  },
  fullDetailHeroTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  fullDetailHeroSubtitle: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontWeight: '600',
    marginTop: 1,
  },
  fullDetailHeroArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
});
