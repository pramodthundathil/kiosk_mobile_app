export type KioskOrientation = 'LANDSCAPE' | 'PORTRAIT';
export type KioskHardwareType = 'LANDSCAPE_22' | 'PORTRAIT_43' | 'DYNAMIC_TABLET' | 'DYNAMIC_MOBILE';

export interface KioskResponsiveMetrics {
  width: number;
  height: number;
  isLandscape: boolean;
  isPortrait: boolean;
  aspectRatio: number;
  kioskType: KioskHardwareType;
  gridColumns: number;
  scaleFont: (size: number, minSize?: number) => number;
  scaleSpacing: (size: number) => number;
  is4K: boolean;
  pixelRatio: number;
  crispTextProps: {
    includeFontPadding: boolean;
    textBreakStrategy: 'simple';
  };
}

export interface KioskSubCategory {
  id: string;
  name: string;
  code: string;
  description?: string;
  image?: string;
  categoryId: string;
  categoryName?: string;
  categoryCode?: string;
  productsCount?: number;
}

export interface KioskCategory {
  id: string;
  name: string;
  code: string;
  icon: string;
  description?: string;
  color?: string;
  image?: string; // Optional category image URL from backend
  subcategories?: KioskSubCategory[];
  subcategoriesCount?: number;
  productsCount?: number;
}

export interface ProductMediaAsset {
  id: string;
  title: string;
  asset_type: 'IMAGE' | 'VIDEO' | 'PDF_BROCHURE' | 'TECH_SHEET' | 'THREE_D';
  asset_type_display?: string;
  file_url?: string;
  description?: string;
  variantId?: string;
}

export interface MediaLibraryCategory {
  id: string; // 'ALL' | 'IMAGE' | 'PDF_BROCHURE' | 'THREE_D' | 'TECH_SHEET' | 'VIDEO'
  name: string;
  icon?: string;
  count: number;
}

export interface MediaLibraryAsset {
  id: string;
  title: string;
  asset_type: 'IMAGE' | 'VIDEO' | 'PDF_BROCHURE' | 'TECH_SHEET' | 'THREE_D';
  asset_type_display?: string;
  file?: string;
  file_url: string;
  thumbnail_url?: string;
  external_url?: string;
  file_size_mb?: number;
  description?: string;
  product_id?: string;
  product_name?: string;
  product_sku?: string;
  category_id?: string;
  category_name?: string;
  category_code?: string;
  sub_category_name?: string;
  /** Set when the asset belongs to a sub-product (variant); product_name then holds the sub-product name. */
  variant_id?: string;
  variant_name?: string;
  parent_product_id?: string;
  parent_product_name?: string;
  created_at?: string;
  updated_at?: string;
}

export interface MediaLibraryResponse {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
  categories: MediaLibraryCategory[];
  results: MediaLibraryAsset[];
}

export interface FeaturePointItem {
  point: string;
  sub_points?: string[];
}

export interface CertificationPointItem {
  title: string;
  sub_points?: string[];
}

export interface InHouseTestPointItem {
  title: string;
  sub_points?: string[];
}

export interface KioskProductVariant {
  id: string;
  productId?: string;
  name: string;
  sku?: string;
  price?: number;
  stock?: number;
  image?: string;
  description?: string;
  specifications?: Record<string, string>;
  features?: (FeaturePointItem | string)[];
  certifications?: (CertificationPointItem | string)[];
  inHouseTests?: (InHouseTestPointItem | string)[];
  applicableAreas?: string[];
  displayOrder?: number;
  isActive?: boolean;
  mediaAssets?: ProductMediaAsset[];
  brochureUrl?: string;
  techSheetUrl?: string;
}

export interface KioskProduct {
  id: string;
  name: string;
  sku: string;
  subtitle?: string;
  category: string;
  categoryId?: string;
  categoryCode?: string;
  categoryName?: string;
  subCategory?: string;
  subCategoryId?: string;
  subCategoryCode?: string;
  subCategoryName?: string;
  parentId?: string;
  description: string;
  image: string;
  specifications: Record<string, string>;
  features?: (FeaturePointItem | string)[];
  certifications?: (CertificationPointItem | string)[];
  inHouseTests?: (InHouseTestPointItem | string)[];
  applicableAreas?: string[];
  applications?: string[]; // Backwards compatibility alias
  standards?: string[];    // Backwards compatibility alias
  variants?: KioskProductVariant[];
  badge?: string;
  price?: number; // Optional reference price if provided by API
  stock?: number;
  mediaAssets?: ProductMediaAsset[];
  brochureUrl?: string;
  techSheetUrl?: string;
  isPopular?: boolean;
}



export interface KioskScreensaver {
  id: string;
  title: string;
  image: string;
  image_url: string;
  orientation: 'LANDSCAPE' | 'PORTRAIT' | 'BOTH';
  orientation_display?: string;
  duration_seconds: number;
  display_order: number;
  caption?: string;
  description?: string;
  is_active: boolean;
  localAsset?: any;
}

