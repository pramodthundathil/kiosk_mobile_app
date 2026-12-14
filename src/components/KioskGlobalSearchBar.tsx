import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TouchableWithoutFeedback,
  Keyboard,
  StyleProp,
  ViewStyle,
  TextStyle,
  Platform,
  DimensionValue,
} from 'react-native';
import { Search, X, ChevronRight } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { kioskColors, kioskRadii, kioskShadows, kioskIcons } from '../theme/kioskTheme';
import { KioskProduct, KioskResponsiveMetrics } from '../types/kiosk';
import { analyticsService } from '../services/analyticsService';

export interface KioskGlobalSearchBarProps {
  products: KioskProduct[];
  onSelectProduct: (product: KioskProduct) => void;
  metrics: KioskResponsiveMetrics;
  isLandscape: boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  placeholder?: string;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  dropdownWidth?: DimensionValue;
  autoFocus?: boolean;
  onClose?: () => void;
}

export const KioskGlobalSearchBar: React.FC<KioskGlobalSearchBarProps> = ({
  products,
  onSelectProduct,
  metrics,
  isLandscape,
  searchQuery: externalSearchQuery,
  onSearchChange: externalOnSearchChange,
  placeholder,
  containerStyle,
  inputStyle,
  dropdownWidth,
  autoFocus = false,
  onClose,
}) => {
  const { scaleFont, scaleSpacing, crispTextProps } = metrics;
  const [internalQuery, setInternalQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const query = externalSearchQuery !== undefined ? externalSearchQuery : internalQuery;
  const setQuery = useCallback(
    (text: string) => {
      if (externalOnSearchChange) {
        externalOnSearchChange(text);
      } else {
        setInternalQuery(text);
      }
    },
    [externalOnSearchChange]
  );

  // Search logic is strictly with the heading/title of the product
  const filteredProducts = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return [];

    return products.filter((p) => {
      // Exclude child variants so only main products are shown
      if (p.parentId) return false;
      // Match only with the heading/title of the product
      return p.name.toLowerCase().includes(cleanQuery);
    });
  }, [products, query]);

  const handleSelectItem = (item: KioskProduct) => {
    Haptics.selectionAsync().catch(() => {});
    analyticsService.trackSearch(query, filteredProducts.length);
    setIsFocused(false);
    setQuery('');
    Keyboard.dismiss();
    onSelectProduct(item);
    if (onClose) onClose();
  };

  const handleClear = () => {
    setQuery('');
    setIsFocused(false);
    Keyboard.dismiss();
    if (onClose) onClose();
  };

  const isDropdownVisible = query.trim().length > 0;

  return (
    <View style={[styles.wrapper, isLandscape ? [styles.wrapperLandscape, { width: scaleSpacing(250) }] : styles.wrapperPortrait]}>

      {/* Input Container */}
      <View
        style={[
          styles.searchContainer,
          isLandscape ? styles.searchContainerLandscape : styles.searchContainerPortrait,
          { height: scaleSpacing(isLandscape ? 40 : 46), paddingHorizontal: scaleSpacing(12) },
          isFocused && styles.searchContainerFocused,
          containerStyle,
        ]}
      >
        <Search
          size={scaleFont(isLandscape ? 14 : 15)}
          color={kioskColors.textMuted}
          strokeWidth={kioskIcons.strokeWidth}
        />

        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={(val) => {
            setQuery(val);
            if (!isFocused) setIsFocused(true);
          }}
          onFocus={() => setIsFocused(true)}
          placeholder={placeholder || (isLandscape ? 'Search products...' : 'Search earthing products...')}
          placeholderTextColor={kioskColors.textLightMuted}
          autoFocus={autoFocus}
          style={[
            styles.input,
            { fontSize: scaleFont(isLandscape ? 13 : 13.5) },
            inputStyle,
          ]}
          returnKeyType="search"
        />

        {query.length > 0 ? (
          <TouchableOpacity
            onPress={handleClear}
            style={styles.clearBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Clear search"
          >
            <X
              size={scaleFont(isLandscape ? 13 : 14)}
              color={kioskColors.textMuted}
              strokeWidth={kioskIcons.strokeWidth}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Instant Dropdown: Shows matching items ONLY with title */}
      {isDropdownVisible && (
        <View
          style={[
            styles.dropdownCard,
            isLandscape ? styles.dropdownLandscape : styles.dropdownPortrait,
            dropdownWidth ? { width: dropdownWidth } : undefined,
          ]}
        >
          {filteredProducts.length > 0 ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              style={styles.dropdownScroll}
              contentContainerStyle={styles.dropdownContent}
            >
              <View style={styles.dropdownHeader}>
                <Text
                  style={[styles.dropdownHeaderText, { fontSize: scaleFont(11) }]}
                  {...crispTextProps}
                >
                  MATCHING PRODUCTS
                </Text>
              </View>

              {filteredProducts.map((prod, idx) => (
                <TouchableOpacity
                  key={prod.id || idx}
                  activeOpacity={0.7}
                  onPress={() => handleSelectItem(prod)}
                  style={[
                    styles.resultRow,
                    idx === filteredProducts.length - 1 && styles.resultRowLast,
                  ]}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                >
                  <Text
                    numberOfLines={2}
                    style={[styles.resultTitleText, { fontSize: scaleFont(13) }]}
                    {...crispTextProps}
                  >
                    {prod.name}
                  </Text>
                  <ChevronRight
                    size={scaleFont(13)}
                    color={kioskColors.textMuted}
                    strokeWidth={2}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.emptyContainer}>
              <Text
                style={[styles.emptyText, { fontSize: scaleFont(12.5) }]}
                {...crispTextProps}
              >
                No products found matching "{query}"
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    zIndex: 9999,
  },
  wrapperLandscape: {
    width: 230,
  },
  wrapperPortrait: {
    width: '100%',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: kioskColors.surfaceBorder,
    borderRadius: kioskRadii.sm,
    zIndex: 9999,
  },
  searchContainerLandscape: {
    paddingHorizontal: 10,
    height: 36,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  searchContainerFocused: {
    borderColor: kioskColors.brandGold,
    borderWidth: 2,
  },
  searchContainerPortrait: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    height: 42,
    width: '100%',
  },
  input: {
    flex: 1,
    color: kioskColors.textPrimary,
    fontWeight: '600',
    marginLeft: 8,
    paddingVertical: 0,
    includeFontPadding: false,
  },
  clearBtn: {
    padding: 6,
  },
  dropdownCard: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    ...kioskShadows.card,
    shadowColor: '#0F172A',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 25,
    maxHeight: 280,
    overflow: 'hidden',
    zIndex: 10000,
  },
  dropdownLandscape: {
    top: 42,
    right: 0,
    width: 330,
  },
  dropdownPortrait: {
    top: 48,
    left: 0,
    right: 0,
  },
  dropdownScroll: {
    maxHeight: 280,
  },
  dropdownContent: {
    paddingVertical: 4,
  },
  dropdownHeader: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownHeaderText: {
    fontWeight: '700',
    color: kioskColors.textMuted,
    letterSpacing: 0.8,
  },
  resultRow: {
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  resultRowLast: {
    borderBottomWidth: 0,
  },
  resultTitleText: {
    flex: 1,
    fontWeight: '700',
    color: kioskColors.textPrimary,
    paddingRight: 10,
  },
  emptyContainer: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: kioskColors.textMuted,
    fontWeight: '600',
    textAlign: 'center',
  },
});
