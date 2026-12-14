import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Animated,
  Easing,
  Modal,
  TouchableWithoutFeedback,
  ImageBackground,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Search,
  ChevronRight,
  X,
  Info,
  Edit3,
  Home,
  Globe,
  ChevronDown,
  FileText,
  Zap,
  Box,
  Video,
  Layers,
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
import { getColorCombo } from '../constants/colorCombos';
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

// ── Interactive Spring Press Card ──
const AnimatedPressableCard: React.FC<{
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
      speed: 26,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    setIsPressed(false);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 22,
      bounciness: 6,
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
        {typeof children === 'function' ? children(active) : children}
      </TouchableOpacity>
    </Animated.View>
  );
};

// ── Interactive Spring Button ──
const AnimatedButton: React.FC<{
  onPress: () => void;
  style?: any;
  children: React.ReactNode;
  activeOpacity?: number;
}> = ({ onPress, style, children, activeOpacity = 0.88 }) => {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.93,
      useNativeDriver: true,
      speed: 28,
      bounciness: 3,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 22,
      bounciness: 6,
    }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        activeOpacity={activeOpacity}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={style}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
};

interface LandscapeKioskLayoutProps {
  metrics: KioskResponsiveMetrics;
  products: KioskProduct[];
  categories: KioskCategory[];
  selectedCategory: string;
  searchQuery: string;
  selectedProduct: KioskProduct | null;
  isScreensaverActive?: boolean;
  onSelectCategory: (catId: string) => void;
  onSearchChange: (query: string) => void;
  onSelectProduct: (product: KioskProduct | null) => void;
  onOpenFullDetail: (product: KioskProduct) => void;
  onOpenMediaViewer?: (product: KioskProduct, initialAssetId?: string) => void;
  onOpenLibrary?: () => void;
}

export const LandscapeKioskLayout: React.FC<LandscapeKioskLayoutProps> = ({
  metrics,
  products,
  categories,
  selectedCategory,
  searchQuery,
  selectedProduct,
  isScreensaverActive,
  onSelectCategory,
  onSearchChange,
  onSelectProduct,
  onOpenFullDetail,
  onOpenMediaViewer,
  onOpenLibrary,
}) => {
  const { scaleFont, scaleSpacing, is4K, crispTextProps, width: screenWidth, height: screenHeight } = metrics;
  const { resetTimer } = useInactivityTimer();
  const appVersion = useAppVersion();
  const [isWhiteboardOpen, setIsWhiteboardOpen] = useState(false);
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

  const catHorizontalPadding = scaleSpacing(screenWidth >= 1200 ? 24 : 20);

  // ── Chrome dimensions (scale with the panel so text never outgrows its container) ──
  const headerHeight = scaleSpacing(60);
  const footerHeight = scaleSpacing(34);
  const controlHeight = scaleSpacing(40);

  // ── Adaptive card grid ──
  // Columns are chosen from the item count so rows are always balanced
  // (never a lone orphan card on the last row), and cards grow to use the panel.
  const catGridGap = scaleSpacing(16);
  const subCatGridGap = catGridGap;
  // Measured content area (falls back to window maths before first layout). Using the real
  // laid-out size keeps the grid exact on kiosk panels whose reported window size differs.
  const [contentLayout, setContentLayout] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const contentWidth = contentLayout.w > 0 ? contentLayout.w : screenWidth;
  const contentHeight = contentLayout.h > 0 ? contentLayout.h : screenHeight - headerHeight - footerHeight;
  // 2dp safety margin absorbs any remaining sub-pixel rounding.
  const gridMaxWidth = Math.min(contentWidth - catHorizontalPadding * 2 - 2, scaleSpacing(1240));
  const gridAvailableHeight = contentHeight - scaleSpacing(120);

  const computeGrid = (count: number) => {
    const maxCols = is4K || screenWidth >= 1500 ? 5 : 4;
    let cols: number;
    if (count <= maxCols) cols = Math.max(1, count);
    else if (count <= 6) cols = 3;
    else if (count % 4 === 0 || count === 7) cols = 4;
    else cols = maxCols;
    const rows = Math.ceil(Math.max(1, count) / cols);
    const width = Math.floor((gridMaxWidth - (cols - 1) * catGridGap) / cols);
    // Single-row layouts get tall, poster-like tiles; multi-row layouts get landscape tiles.
    const idealHeight = Math.round(width * (rows === 1 ? (cols <= 2 ? 0.62 : cols === 3 ? 0.95 : 1.2) : 0.7));
    const fitHeight = Math.floor((gridAvailableHeight - (Math.min(rows, 2) - 1) * catGridGap) / Math.min(rows, 2));
    const height = Math.max(scaleSpacing(150), Math.min(idealHeight, fitHeight));
    return { cols, width, height, gridWidth: cols * width + (cols - 1) * catGridGap, rows };
  };

  // Active category for home → product list navigation
  const [activeCategory, setActiveCategory] = useState<string | null>(
    selectedCategory === 'all' ? null : selectedCategory
  );
  // Active sub-category for category → sub-category → product list navigation
  const [activeSubCategory, setActiveSubCategory] = useState<string | null>(null);

  // Selected product for the detail modal
  const [selectedProductDetail, setSelectedProductDetail] = useState<KioskProduct | null>(
    selectedProduct
  );
  // Fullscreen media preview (3D or Video)
  const [previewMediaAsset, setPreviewMediaAsset] = useState<ProductMediaAsset | null>(null);

  // Keep in sync with external selectedProduct prop
  useEffect(() => {
    setSelectedProductDetail(selectedProduct);
  }, [selectedProduct]);

  // Keep active category and subcategory in sync with external selectedCategory prop
  useEffect(() => {
    if (selectedCategory === 'all') {
      setActiveCategory(null);
      setActiveSubCategory(null);
    } else {
      setActiveCategory(selectedCategory);
    }
  }, [selectedCategory]);

  // Immediately close modal and whiteboard if screensaver activates
  useEffect(() => {
    if (isScreensaverActive) {
      setSelectedProductDetail(null);
      setIsWhiteboardOpen(false);
    }
  }, [isScreensaverActive]);

  // Screen transition animation between category home, sub-category & product list
  const screenTransitionAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    screenTransitionAnim.setValue(0);
    Animated.timing(screenTransitionAnim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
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

  // Product Detail Side Drawer animations
  const sideDrawerAnim = useRef(new Animated.Value(650)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (selectedProductDetail) {
      sideDrawerAnim.setValue(650);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.timing(sideDrawerAnim, {
          toValue: 0,
          duration: 300,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [selectedProductDetail]);

  const handleOpenFullDetail = (prod: KioskProduct) => {
    setSelectedProductDetail(null);
    onOpenFullDetail(prod);
  };

  const closeSideDrawer = () => {
    Animated.parallel([
      Animated.timing(sideDrawerAnim, {
        toValue: 650,
        duration: 240,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setSelectedProductDetail(null);
      onSelectProduct(null);
    });
  };

  // Resolve specifications to ensure technical specs are always displayed
  const getProductSpecs = (prod: KioskProduct): Record<string, string> => {
    const baseSpecs: Record<string, string> = (prod.specifications && Object.keys(prod.specifications).length > 0)
      ? { ...prod.specifications }
      : {};
    if (prod.subCategoryName) {
      baseSpecs['Sub-Category'] = prod.subCategoryName;
    }
    return baseSpecs;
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

  // Filter products based on active category, active sub-category, and search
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

  // Live clock for footer
  const [currentTime, setCurrentTime] = useState(() => {
    const now = new Date();
    return now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  });
  const [currentDate, setCurrentDate] = useState(() => {
    const now = new Date();
    return now.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }));
      setCurrentDate(now.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' }));
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const displayCategories = categories.filter((c) => c.id !== 'all');

  const catGrid = computeGrid(displayCategories.length);
  const subCatGrid = computeGrid(activeCategoryObj?.subcategories?.length ?? 0);
  const categoryCardWidth = catGrid.width;
  const categoryCardHeight = catGrid.height;
  const subCategoryCardWidth = subCatGrid.width;
  const subCategoryCardHeight = subCatGrid.height;

  // Product grid: evenly filled rows of equal-width cards
  const productGridGap = scaleSpacing(14);
  const productGridWidth = Math.min(contentWidth - scaleSpacing(16) * 2 - 2, scaleSpacing(1400));
  const productCols = Math.max(2, Math.floor((productGridWidth + productGridGap) / (scaleSpacing(168) + productGridGap)));
  const productCardWidth = Math.floor((productGridWidth - (productCols - 1) * productGridGap) / productCols);
  const productCardHeight = Math.round(productCardWidth * 1.18);

  return (
    <View style={styles.rootContainer}>
      {/* Interactive Digital Whiteboard Modal */}
      <WhiteboardModal visible={isWhiteboardOpen} onClose={() => setIsWhiteboardOpen(false)} />

      {/* ── MAIN VIEW: Header + Content + Footer ── */}
      <View style={styles.rightPanel}>

        {/* TOP HEADER — Excel brand navy with gold signature stripe */}
        <LinearGradient
          colors={['#021663', '#002581']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.topHeader, { height: headerHeight, paddingHorizontal: catHorizontalPadding }]}
        >
          <View style={styles.logoSection}>
            <ExcelLogoSvg
              width={scaleSpacing(160)}
              height={scaleSpacing(42)}
            />
          </View>

          <View style={[styles.headerRight, { gap: scaleSpacing(10) }]}>
            {/* Standardized Home Button */}
            <AnimatedButton
              activeOpacity={0.88}
              onPress={() => {
                setActiveCategory(null);
                onSelectCategory('all');
              }}
              style={[styles.homeBtn, { width: controlHeight, height: controlHeight }]}
            >
              <Home size={scaleFont(18)} color={kioskColors.accentBlue} strokeWidth={2.2} />
            </AnimatedButton>

            {/* Standardized Global Search Bar */}
            <KioskGlobalSearchBar
              products={products}
              searchQuery={searchQuery}
              onSearchChange={onSearchChange}
              onSelectProduct={(p) => {
                if (onOpenFullDetail) {
                  onOpenFullDetail(p);
                } else if (onSelectProduct) {
                  onSelectProduct(p);
                }
              }}
              metrics={metrics}
              isLandscape={true}
            />

            {/* Standardized Whiteboard Action Pill */}
            <AnimatedButton
              activeOpacity={0.88}
              onPress={() => setIsWhiteboardOpen(true)}
              style={[styles.whiteboardBtn, { height: controlHeight, paddingHorizontal: scaleSpacing(16) }]}
            >
              <Edit3 size={scaleFont(15)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
              <Text style={[styles.whiteboardBtnText, { fontSize: scaleFont(13) }]} {...crispTextProps}>Whiteboard</Text>
            </AnimatedButton>

          </View>
        </LinearGradient>
        <LinearGradient
          colors={['#B9780C', '#F4AD21', '#FFBE55', '#F4AD21']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ height: scaleSpacing(3) }}
        />

        {/* MAIN CONTENT AREA */}
        <Animated.View
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (Math.abs(width - contentLayout.w) > 0.5 || Math.abs(height - contentLayout.h) > 0.5) {
              setContentLayout({ w: width, h: height });
            }
          }}
          style={[
            styles.contentArea,
            {
              opacity: screenTransitionAnim,
              transform: [
                {
                  translateY: screenTransitionAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [14, 0],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Clean neutral canvas (matches excelearthings.com grey) */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: kioskColors.background }]} />

          {/* ── VIEW 1: CATEGORY SELECTION SCREEN ── */}
          {!activeCategory && !searchQuery.trim() ? (
            <KioskScrollContainer
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[styles.categoryHomeContent, { paddingHorizontal: catHorizontalPadding, paddingVertical: scaleSpacing(18) }]}
            >
              <View style={[styles.sectionHeadRow, { width: catGrid.gridWidth, marginBottom: scaleSpacing(14) }]}>
                <View style={[styles.sectionHeadLeft, { gap: scaleSpacing(10) }]}>
                  <View style={[styles.sectionAccentBar, { height: scaleSpacing(30), width: scaleSpacing(4) }]} />
                  <View>
                    <Text style={[styles.sectionEyebrow, { fontSize: scaleFont(10.5) }]} {...crispTextProps}>EXCEL EARTHINGS · SINCE 2006</Text>
                    <Text style={[styles.sectionTitle, { fontSize: scaleFont(is4K ? 20 : 18) }]} {...crispTextProps}>Product Categories</Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSpacing(10) }}>
                  {onOpenLibrary && (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={onOpenLibrary}
                      style={[styles.secondaryCtaBtn, { height: controlHeight, paddingHorizontal: scaleSpacing(16), gap: scaleSpacing(7) }]}
                    >
                      <Layers size={scaleFont(14)} color={kioskColors.accentBlue} strokeWidth={2.2} />
                      <Text style={[styles.secondaryCtaBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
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
                      style={[styles.viewAllAssignedBtn, { height: controlHeight, paddingHorizontal: scaleSpacing(18), gap: scaleSpacing(7) }]}
                    >
                      <Text style={[styles.viewAllAssignedBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
                        View All Products
                      </Text>
                      <ChevronRight size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={[styles.categoryGrid, { width: catGrid.gridWidth, flexDirection: 'column', flexWrap: 'nowrap', rowGap: catGridGap, columnGap: 0, justifyContent: 'flex-start', alignItems: 'flex-start' }]}>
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
                    <AnimatedPressableCard
                      key={cat.id || idx}
                      onPress={() => {
                        setActiveCategory(cat.id);
                        onSelectCategory(cat.id);
                      }}
                      isActive={isCardSelected}
                      accessible={true}
                      accessibilityLabel={cat.name}
                      style={[
                        styles.categoryCard,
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
                            <View style={[styles.cardBottomWriting, { padding: scaleSpacing(16), paddingTop: scaleSpacing(10) }]}>
                              <View style={styles.cardBottomTextCol}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: scaleSpacing(8) }}>
                                  <View style={[styles.cardGoldRule, { width: scaleSpacing(26), height: scaleSpacing(3) }]} />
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
                                    {
                                      fontSize: scaleFont(categoryCardWidth > 260 ? 18 : 16),
                                      lineHeight: scaleFont(categoryCardWidth > 260 ? 23 : 20.5),
                                    },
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
                    </AnimatedPressableCard>
                  );
                }) ?? [], catGrid.cols, catGridGap, 'cat')}
              </View>
            </KioskScrollContainer>
          ) : activeCategory && activeCategory !== 'all' && !activeSubCategory && !searchQuery.trim() && (activeCategoryObj?.subcategories?.length ?? 0) > 0 ? (
            /* ── VIEW 2: SUB-CATEGORY SELECTION SCREEN ── */
            <KioskScrollContainer
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[styles.categoryHomeContent, { paddingHorizontal: catHorizontalPadding, paddingVertical: scaleSpacing(18) }]}
            >
              <View style={[styles.sectionHeadRow, { width: subCatGrid.gridWidth, marginBottom: scaleSpacing(14) }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSpacing(14), flexShrink: 1 }}>
                  <KioskBackButton
                    onPress={() => {
                      setActiveCategory(null);
                      setActiveSubCategory(null);
                      onSelectCategory('all');
                    }}
                    label="Categories"
                  />
                  <View style={[styles.sectionAccentBar, { height: scaleSpacing(30), width: scaleSpacing(4) }]} />
                  <View style={{ flexShrink: 1 }}>
                    <Text numberOfLines={1} style={[styles.sectionTitle, { fontSize: scaleFont(is4K ? 20 : 18) }]} {...crispTextProps}>
                      {activeCategoryObj?.name}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: scaleFont(11), color: kioskColors.textMuted, marginTop: 2 }} {...crispTextProps}>
                      Select a product range to explore specialised components
                    </Text>
                  </View>
                </View>

                {categoryProductsCount > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => {
                      setActiveSubCategory('all');
                    }}
                    style={[styles.viewAllAssignedBtn, { height: controlHeight, paddingHorizontal: scaleSpacing(18), gap: scaleSpacing(7) }]}
                  >
                    <Text numberOfLines={1} style={[styles.viewAllAssignedBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
                      View All {activeCategoryObj?.name}
                    </Text>
                    <ChevronRight size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={[styles.categoryGrid, { width: subCatGrid.gridWidth, flexDirection: 'column', flexWrap: 'nowrap', rowGap: subCatGridGap, columnGap: 0, justifyContent: 'flex-start', alignItems: 'flex-start' }]}>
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
                    <AnimatedPressableCard
                      key={subCat.id || idx}
                      onPress={() => {
                        setActiveSubCategory(subCat.id);
                      }}
                      isActive={isCardSelected}
                      accessible={true}
                      accessibilityLabel={subCat.name}
                      style={[
                        styles.categoryCard,
                        {
                          width: subCategoryCardWidth,
                          height: subCategoryCardHeight,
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
                            <View style={[styles.subCatBottomWriting, { paddingHorizontal: scaleSpacing(14), paddingVertical: scaleSpacing(12) }]}>
                              <View style={styles.cardBottomTextCol}>
                                <View style={[styles.cardGoldRule, { width: scaleSpacing(22), height: scaleSpacing(3), marginBottom: scaleSpacing(6) }]} />
                                <Text
                                  numberOfLines={2}
                                  style={[
                                    styles.subCatCardTitle,
                                    {
                                      fontSize: scaleFont(subCategoryCardWidth > 260 ? 15 : 14),
                                      lineHeight: scaleFont(subCategoryCardWidth > 260 ? 19.5 : 18.5),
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
                    </AnimatedPressableCard>
                  );
                }) ?? [], subCatGrid.cols, subCatGridGap, 'sub')}
              </View>
            </KioskScrollContainer>
          ) : (
            /* ── VIEW 3: PRODUCT LIST SCREEN ── */
            <View style={styles.productListView}>
              <View style={styles.productSubHeader}>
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

                <View style={styles.subHeaderDivider} />

                <View style={styles.productSubHeaderInfo}>
                  {activeSubCategoryObj ? (
                    <View>
                      <Text style={{ fontSize: scaleFont(is4K ? 11 : 9.5), color: kioskColors.textSecondary, fontWeight: '600', marginBottom: 1 }} {...crispTextProps}>
                        {activeCategoryObj?.name} ›
                      </Text>
                      <Text style={[styles.productSubHeaderTitle, { fontSize: scaleFont(is4K ? 17 : 14.5) }]} {...crispTextProps}>
                        {activeSubCategoryObj.name}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.productSubHeaderTitle, { fontSize: scaleFont(is4K ? 17 : 14.5) }]} {...crispTextProps}>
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
                          {...crispTextProps}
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
                              {...crispTextProps}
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
                          {...crispTextProps}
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
                              {...crispTextProps}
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

              <KioskScrollContainer
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.productHomeContent}
              >
                <View style={[styles.productGrid, { width: productGridWidth, flexDirection: 'column', flexWrap: 'nowrap', rowGap: productGridGap, columnGap: 0, justifyContent: 'flex-start' }]}>
                  {renderGridRows(filteredProducts.map((item, idx) => {
                    const combo = getColorCombo(item.id || item.name, idx);
                    return (
                      <AnimatedPressableCard
                        key={item.id || idx}
                        onPress={() => setSelectedProductDetail(item)}
                        accessible={true}
                        accessibilityLabel={item.name}
                        style={[
                          styles.productCard,
                          {
                            width: productCardWidth,
                            height: productCardHeight,
                            backgroundColor: combo.bg,
                            borderColor: combo.borderColor,
                          },
                        ]}
                      >
                        <View style={styles.productImgWrapper}>
                          {item.image ? (
                            <Image
                              source={{ uri: item.image }}
                              style={styles.productImg}
                              resizeMode="contain"
                            />
                          ) : (
                            <View style={styles.fallbackIconCircle}>
                              <Zap size={scaleFont(26)} color={combo.arrowBg} strokeWidth={kioskIcons.strokeWidth} />
                            </View>
                          )}
                        </View>
                        <View style={styles.productCardFooter}>
                          <View style={styles.productCardTextCol}>
                            <Text
                              numberOfLines={3}
                              style={[
                                styles.productCardTitle,
                                {
                                  color: combo.textColor,
                                  fontSize: scaleFont(13),
                                  lineHeight: Math.round(scaleFont(13) * 1.3),
                                },
                              ]}
                              {...crispTextProps}
                            >
                              {item.name}
                            </Text>
                          </View>
                          <View style={[styles.arrowCircle, { backgroundColor: combo.arrowBg, width: scaleSpacing(26), height: scaleSpacing(26), borderRadius: scaleSpacing(13) }]}>
                            <ChevronRight size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.6} />
                          </View>
                        </View>
                      </AnimatedPressableCard>
                    );
                  }) ?? [], productCols, productGridGap, 'prod')}
                  {filteredProducts.length === 0 && (
                    <View style={styles.emptyState}>
                      <Text style={[styles.emptyStateText, { fontSize: scaleFont(14) }]} {...crispTextProps}>No products found matching this filter</Text>
                    </View>
                  )}
                </View>
              </KioskScrollContainer>
            </View>
          )}
        </Animated.View>

        {/* BOTTOM FOOTER */}
        <View style={[styles.bottomFooter, { height: footerHeight, paddingHorizontal: catHorizontalPadding }]}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: scaleSpacing(8) }}>
            <View style={[styles.footerBrandDot, { width: scaleSpacing(6), height: scaleSpacing(6), borderRadius: scaleSpacing(3) }]} />
            <Text numberOfLines={1} style={[styles.footerBrandText, { fontSize: scaleFont(11) }]} {...crispTextProps}>
              Excel Earthings Pvt. Ltd.  ·  Earthing & Lightning Protection Solutions
            </Text>
          </View>

          {/* Right side of screen: Date + App Version */}
          <View style={styles.footerRightRow}>
            <View style={styles.clockSection}>
              <Text style={[styles.clockDate, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>{currentDate}</Text>
            </View>

            <View style={styles.clockDivider} />

            {/* App Version / Force Sync on the Right Side of Screen */}
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleForceSync}
              style={styles.footerVersionContainer}
            >
              <Text style={[styles.footerVersionText, { fontSize: scaleFont(11.5) }]} {...crispTextProps}>
                {syncMessage || (appVersion.startsWith('v') ? appVersion : `v${appVersion}`)}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

      </View>

      {/* ── PRODUCT DETAIL SIDE DRAWER MODAL ── */}
      <Modal supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        visible={!!selectedProductDetail}
        transparent
        animationType="none"
        statusBarTranslucent={true}
        onRequestClose={closeSideDrawer}
      >
        <View style={styles.modalOverlay}>
          <TouchableWithoutFeedback onPress={closeSideDrawer}>
            <Animated.View
              style={[
                styles.modalBackdrop,
                { opacity: backdropAnim },
              ]}
            />
          </TouchableWithoutFeedback>

          <Animated.View
            style={[
              styles.sideDrawer,
              {
                transform: [{ translateX: sideDrawerAnim }],
              },
            ]}
          >
            {selectedProductDetail && (
              <View style={styles.sideDrawerInner}>
                {/* Side Drawer Header */}
                <View style={styles.sideDrawerHeader}>
                  <View style={styles.sideDrawerHeaderLeft}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 2 }}>
                      <View style={styles.drawerCategoryBadge}>
                        <Text style={[styles.drawerCategoryBadgeText, { fontSize: scaleFont(11.5) }]} {...crispTextProps}>
                          {selectedProductDetail.categoryName || activeCategoryObj?.name || 'Catalog'}
                        </Text>
                      </View>
                      {(selectedProductDetail.subCategoryName || activeSubCategoryObj?.name) && (
                        <View style={[styles.drawerCategoryBadge, { backgroundColor: kioskColors.lightningGoldLight, borderColor: '#F6D58E' }]}>
                          <Text style={[styles.drawerCategoryBadgeText, { color: '#8A5A06', fontSize: scaleFont(11.5) }]} {...crispTextProps}>
                            {selectedProductDetail.subCategoryName || activeSubCategoryObj?.name}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text numberOfLines={1} style={[styles.drawerHeaderTitle, { fontSize: scaleFont(16) }]} {...crispTextProps}>
                      {selectedProductDetail.name}
                    </Text>
                  </View>

                  <View style={styles.sideDrawerHeaderRight}>
                    
                    <AnimatedButton onPress={closeSideDrawer} style={styles.drawerCloseCircle}>
                      <X size={scaleFont(15)} color={kioskColors.textSecondary} strokeWidth={2.4} />
                    </AnimatedButton>
                  </View>
                </View>

                {/* Side Drawer Scroll Body */}
                <KioskScrollContainer
                  style={styles.sideDrawerScroll}
                  contentContainerStyle={styles.sideDrawerContent}
                  showsVerticalScrollIndicator={false}
                >
                  {/* Top Media & Info Row */}
                  <View style={styles.drawerTopMediaRow}>
                    <View style={styles.drawerMainImgCard}>
                      <Image
                        source={{ uri: selectedProductDetail.image }}
                        style={styles.drawerMainImg}
                        resizeMode="contain"
                      />
                    </View>

                    <View style={styles.drawerQuickInfoBox}>
                      <Text numberOfLines={1} style={[styles.drawerProductSubtitle, { fontSize: scaleFont(13.5) }]} {...crispTextProps}>
                        {selectedProductDetail.subtitle || 'Industrial Grade Component'}
                      </Text>
                      <Text numberOfLines={3} style={[styles.drawerProductDesc, { fontSize: scaleFont(12.5), lineHeight: scaleFont(17.5) }]} {...crispTextProps}>
                        {selectedProductDetail.description || 'Certified earthing component engineered for maximum safety, durability, and conductivity.'}
                      </Text>

                      <View style={styles.drawerMediaActions}>
                        {selectedProductDetail.mediaAssets?.find(
                          (a) =>
                            (a.asset_type === 'THREE_D' ||
                              a.file_url?.toLowerCase().endsWith('.glb') ||
                              a.file_url?.toLowerCase().endsWith('.gltf')) &&
                            typeof a.file_url === 'string' &&
                            a.file_url.trim().length > 0
                        ) && (
                          <TouchableOpacity
                            style={styles.drawer3DBtn}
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
                                setSelectedProductDetail(null);
                                onSelectProduct(null);
                                onOpenMediaViewer(selectedProductDetail, a?.id);
                              } else if (a) {
                                setPreviewMediaAsset(a);
                              }
                            }}
                            activeOpacity={0.85}
                          >
                            <Box size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.4} />
                            <Text style={[styles.drawer3DBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
                              Explore 3D
                            </Text>
                          </TouchableOpacity>
                        )}
                        {selectedProductDetail.mediaAssets?.find((a) => a.asset_type === 'VIDEO') && (
                          <TouchableOpacity
                            style={styles.drawerVideoBtn}
                            onPress={() => {
                              const a = selectedProductDetail.mediaAssets?.find((m) => m.asset_type === 'VIDEO');
                              if (onOpenMediaViewer) {
                                setSelectedProductDetail(null);
                                onSelectProduct(null);
                                onOpenMediaViewer(selectedProductDetail, a?.id);
                              } else if (a) {
                                setPreviewMediaAsset(a);
                              }
                            }}
                            activeOpacity={0.85}
                          >
                            <Video size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.4} />
                            <Text style={[styles.drawerVideoBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>
                              Video
                            </Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={styles.drawerPdfBtn}
                          onPress={() => {
                            const pdf = selectedProductDetail.mediaAssets?.find(
                              (m) => m.asset_type === 'PDF_BROCHURE' || m.asset_type === 'TECH_SHEET'
                            );
                            if (onOpenMediaViewer && (pdf || selectedProductDetail.brochureUrl || selectedProductDetail.techSheetUrl)) {
                              setSelectedProductDetail(null);
                              onSelectProduct(null);
                              onOpenMediaViewer(selectedProductDetail, pdf?.id);
                            } else {
                              handleOpenFullDetail(selectedProductDetail);
                            }
                          }}
                          activeOpacity={0.85}
                        >
                          <FileText size={scaleFont(13)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                          <Text style={[styles.drawerPdfBtnText, { fontSize: scaleFont(12.5) }]} {...crispTextProps}>Data Sheet</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  {/* Technical Specifications Grid */}
                  <View style={styles.drawerSpecsCard}>
                    <View style={styles.drawerSpecsHeaderRow}>
                      <Info size={scaleFont(14)} color={kioskColors.accentBlue} strokeWidth={kioskIcons.strokeWidth} />
                      <Text style={[styles.drawerSpecsTitle, { fontSize: scaleFont(14) }]} {...crispTextProps}>Technical Specifications</Text>
                    </View>
                    {Object.entries(getProductSpecs(selectedProductDetail))
                      .slice(0, 8)
                      .map(([key, val], idx) => (
                        <View
                          key={idx}
                          style={[
                            styles.drawerSpecRow,
                            idx % 2 === 0 ? styles.drawerSpecRowEven : styles.drawerSpecRowOdd,
                          ]}
                        >
                          <Text style={[styles.drawerSpecKey, { fontSize: scaleFont(12) }]} {...crispTextProps}>{key}</Text>
                          <Text style={[styles.drawerSpecVal, { fontSize: scaleFont(12) }]} {...crispTextProps}>{val}</Text>
                        </View>
                      ))}
                  </View>
                </KioskScrollContainer>

                {/* Side Drawer Footer */}
                <View style={styles.sideDrawerFooter}>
                  <Text numberOfLines={1} style={[styles.drawerFooterHint, { fontSize: scaleFont(12) }]} {...crispTextProps}>
                    Detailed electrical & mechanical ratings
                  </Text>
                  <AnimatedButton
                    activeOpacity={0.88}
                    onPress={() => handleOpenFullDetail(selectedProductDetail)}
                    style={styles.drawerFullDetailBtn}
                  >
                    <Text style={[styles.drawerFullDetailBtnText, { fontSize: scaleFont(13) }]} {...crispTextProps}>Full Specifications</Text>
                    <ChevronRight size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.4} />
                  </AnimatedButton>
                </View>
              </View>
            )}
          </Animated.View>
        </View>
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
    flexDirection: 'column',
    backgroundColor: '#F8FAFC',
  },

  // ── MAIN PANEL ──
  rightPanel: {
    flex: 1,
    width: '100%',
    flexDirection: 'column',
    backgroundColor: '#F8FAFC',
  },

  // ── TOP HEADER ──
  topHeader: {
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
  topHeaderBgImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  logoSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoImg: {
    width: 142,
    height: 38,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: kioskRadii.md,
    paddingHorizontal: 10,
    height: 36,
    width: 230,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    color: kioskColors.textPrimary,
    fontWeight: '600',
    fontSize: 13,
    marginLeft: 6,
    includeFontPadding: false,
  },
  clearBtn: {
    padding: 3,
  },
  whiteboardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    height: 36,
    borderRadius: kioskRadii.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 3,
  },
  whiteboardBtnText: {
    color: kioskColors.brandNavy,
    fontSize: 13,
    fontWeight: '700',
    includeFontPadding: false,
  },
  libraryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: kioskColors.accentBlue,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: kioskRadii.md,
    shadowColor: kioskColors.accentBlue,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.28,
    shadowRadius: 3,
    elevation: 3,
  },
  libraryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    includeFontPadding: false,
  },

  contentArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    overflow: 'hidden',
  },

  // ── CATEGORY SELECTION VIEW ──
  categoryHomeContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    width: '100%',
    paddingHorizontal: 6,
  },
  sectionHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  viewAllAssignedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: kioskColors.brandNavy,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: kioskRadii.sm,
    shadowColor: kioskColors.brandNavy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 3,
  },
  viewAllAssignedBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: 0.2,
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
    fontWeight: '800',
    fontSize: 16,
    color: kioskColors.brandNavy,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  sectionBadge: {
    backgroundColor: kioskColors.badgeBackground,
    borderRadius: kioskRadii.full,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderWidth: 1,
    borderColor: kioskColors.badgeBorder,
  },
  sectionBadgeText: {
    color: kioskColors.accentBlue,
    fontWeight: '700',
    fontSize: 12,
    includeFontPadding: false,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    paddingVertical: 8,
  },
  // Redesigned Category Cards: Full-bleed photo, bottom scattered gradient, bold writing on top
  categoryCard: {
    backgroundColor: kioskColors.brandNavy,
    borderRadius: 14,
    borderWidth: 0,
    overflow: 'hidden',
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
    backgroundColor: kioskColors.brandNavy,
    overflow: 'hidden',
    borderRadius: 14,
    padding: 0,
  },
  subCatCardWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: kioskColors.surfaceBorder,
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
  subCatArrowCircle: {
    backgroundColor: kioskColors.accentBlue,
    alignItems: 'center',
    justifyContent: 'center',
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
    paddingBottom: 12,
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
    width: 26,
    height: 26,
    borderRadius: 13,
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
    borderWidth: 3,
    borderColor: '#F4AD21',
    borderRadius: 14,
    zIndex: 10,
    pointerEvents: 'none',
  },
  cardArrowCircleActive: {
    backgroundColor: '#002581',
    transform: [{ scale: 1.08 }],
  },
  categoryImgContainer: {
    height: 105,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    position: 'relative',
  },
  categoryImg: {
    width: '88%',
    height: '88%',
  },
  fallbackIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EEF1F8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catCountBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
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
  categoryCardFooter: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.04)',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  categoryCardTitle: {
    fontWeight: '700',
    fontSize: 13,
    color: kioskColors.textPrimary,
    lineHeight: 17,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },

  // ── QUICK CATEGORY FILTER STRIP ──
  quickFilterStrip: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 7,
  },
  quickFilterScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  quickFilterPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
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

  // ── PRODUCT LIST VIEW ──
  productListView: {
    flex: 1,
  },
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
  productSubHeaderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  productSubHeaderTitle: {
    fontWeight: '800',
    fontSize: 16,
    color: kioskColors.textPrimary,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  productCountPill: {
    backgroundColor: kioskColors.badgeBackground,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: kioskRadii.full,
    borderWidth: 1,
    borderColor: kioskColors.badgeBorder,
  },
  productCountPillText: {
    color: kioskColors.accentBlue,
    fontWeight: '700',
    fontSize: 12,
    includeFontPadding: false,
  },
  productHomeContent: {
    padding: 16,
    paddingBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    width: '100%',
  },
  productCard: {
    width: 185,
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: kioskColors.surfaceBorder,
    minHeight: 205,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
    justifyContent: 'space-between',
  },
  productImgWrapper: {
    flex: 1,
    minHeight: 115,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    position: 'relative',
    borderTopLeftRadius: kioskRadii.md,
    borderTopRightRadius: kioskRadii.md,
    overflow: 'hidden',
  },
  productImg: {
    width: '90%',
    height: '90%',
  },
  productBadgePill: {
    position: 'absolute',
    top: 4,
    left: 4,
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
  productCardFooter: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingBottom: 8,
    paddingTop: 6,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderBottomLeftRadius: kioskRadii.md,
    borderBottomRightRadius: kioskRadii.md,
  },
  productCardTextCol: {
    flex: 1,
    marginRight: 4,
    justifyContent: 'center',
  },
  productCardTitle: {
    fontWeight: '700',
    color: kioskColors.brandNavy,
    letterSpacing: -0.15,
    includeFontPadding: false,
  },
  productCardSku: {
    fontSize: 11,
    fontWeight: '600',
    color: kioskColors.textMuted,
    marginTop: 1,
    includeFontPadding: false,
  },
  cardVariantsRow: {
    marginTop: 3,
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
  arrowCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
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

  // ── BOTTOM FOOTER ──
  bottomFooter: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: kioskColors.surfaceBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    height: 32,
  },
  footerBrandDot: {
    backgroundColor: kioskColors.brandGold,
  },
  footerBrandText: {
    color: kioskColors.textMuted,
    fontWeight: '600',
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  footerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  footerVersionContainer: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  footerVersionText: {
    color: '#64748B',
    fontWeight: '600',
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  languageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: kioskRadii.xs,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  languageBtnText: {
    color: kioskColors.textSecondary,
    fontWeight: '600',
    fontSize: 12,
    includeFontPadding: false,
  },
  clockSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clockTime: {
    fontWeight: '700',
    fontSize: 13,
    color: kioskColors.textPrimary,
    includeFontPadding: false,
  },
  clockDivider: {
    width: 1,
    height: 12,
    backgroundColor: '#CBD5E1',
  },
  clockDate: {
    fontWeight: '600',
    fontSize: 12.5,
    color: kioskColors.textMuted,
    includeFontPadding: false,
  },

  // ── PRODUCT DETAIL SIDE DRAWER MODAL ──
  modalOverlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: kioskColors.overlay,
  },
  sideDrawer: {
    width: 520,
    maxWidth: '68%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: kioskRadii.lg,
    borderBottomLeftRadius: 0,
    shadowColor: '#000',
    shadowOffset: { width: -8, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 24,
    zIndex: 100,
  },
  sideDrawerInner: {
    flex: 1,
    flexDirection: 'column',
    height: '100%',
  },
  sideDrawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: kioskRadii.lg,
    minHeight: 50,
  },
  sideDrawerHeaderLeft: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
    flex: 1,
    paddingRight: 8,
  },
  drawerCategoryBadge: {
    backgroundColor: kioskColors.badgeBackground,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: kioskRadii.xs,
    borderWidth: 1,
    borderColor: kioskColors.badgeBorder,
  },
  drawerCategoryBadgeText: {
    color: kioskColors.accentBlue,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  drawerHeaderTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: kioskColors.brandNavy,
    alignSelf: 'stretch',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  sideDrawerHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drawerSkuPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: kioskRadii.xs,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  drawerSkuBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    color: kioskColors.textMuted,
    includeFontPadding: false,
  },
  drawerCloseCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  sideDrawerScroll: {
    flex: 1,
  },
  sideDrawerContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 18,
  },
  drawerTopMediaRow: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  drawerMainImgCard: {
    width: 140,
    height: 130,
    backgroundColor: '#F8FAFC',
    borderRadius: kioskRadii.sm,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  drawerMainImg: {
    width: '88%',
    height: '88%',
  },
  drawerImgBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    backgroundColor: '#FEF08A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  drawerImgBadgeText: {
    color: '#854D0E',
    fontWeight: '800',
    fontSize: 10.5,
    includeFontPadding: false,
  },
  drawerQuickInfoBox: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  drawerProductSubtitle: {
    fontSize: 13,
    color: kioskColors.accentBlue,
    fontWeight: '700',
    letterSpacing: -0.1,
    includeFontPadding: false,
  },
  drawerProductDesc: {
    color: kioskColors.textSecondary,
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 4,
    includeFontPadding: false,
  },
  drawerMediaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  drawer3DBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: kioskRadii.sm,
    backgroundColor: '#002581',
    borderWidth: 1,
    borderColor: '#F4AD21',
    ...kioskShadows.subtle,
  },
  drawer3DBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12.5,
    includeFontPadding: false,
  },
  drawerVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: kioskRadii.sm,
    backgroundColor: '#C8102E',
    borderWidth: 1,
    borderColor: '#E86A7C',
  },
  drawerVideoBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12.5,
    includeFontPadding: false,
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
  drawerPdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: kioskRadii.sm,
    borderWidth: 1.5,
    borderColor: kioskColors.accentBlue,
    backgroundColor: kioskColors.badgeBackground,
  },
  drawerPdfBtnText: {
    color: kioskColors.accentBlue,
    fontWeight: '800',
    fontSize: 12,
    includeFontPadding: false,
  },
  drawerSpecsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  drawerSpecsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  drawerSpecsTitle: {
    fontWeight: '800',
    fontSize: 14,
    color: kioskColors.textPrimary,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  drawerSpecRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 5,
  },
  drawerSpecRowEven: {
    backgroundColor: '#F8FAFC',
  },
  drawerSpecRowOdd: {
    backgroundColor: 'transparent',
  },
  drawerSpecKey: {
    color: kioskColors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    includeFontPadding: false,
  },
  drawerSpecVal: {
    color: kioskColors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
    flex: 1.3,
    textAlign: 'right',
    includeFontPadding: false,
  },
  sideDrawerFooter: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 46,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  drawerFooterHint: {
    fontSize: 11.5,
    fontWeight: '600',
    color: kioskColors.textMuted,
    flex: 1,
    marginRight: 8,
    includeFontPadding: false,
  },
  drawerFullDetailBtn: {
    backgroundColor: kioskColors.accentBlue,
    borderRadius: kioskRadii.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 14,
    shadowColor: kioskColors.accentBlue,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  drawerFullDetailBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12.5,
    letterSpacing: -0.1,
    includeFontPadding: false,
  },
});
