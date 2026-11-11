import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { KioskProduct, KioskCategory, KioskScreensaver, MediaLibraryAsset, MediaLibraryCategory, MediaLibraryResponse } from '../types/kiosk';
import { MOCK_PRODUCTS } from '../mock/kioskData';
import { getDeviceMacAddress } from '../utils/deviceInfo';
import {
  shouldIdentifyLocation,
  identifyDeviceCoordinates,
  saveRecordedLocation,
  DeviceCoordinates,
} from '../utils/locationService';
import { mediaCacheService } from './mediaCacheService';

// Production backend server endpoint
export const PRODUCTION_SERVER_URL = 'https://excel.byteboot.in';
export const DEFAULT_SERVER_URL = PRODUCTION_SERVER_URL;

export interface KioskAuthResponse {
  access: string;
  refresh: string;
  kiosk_id?: string;
  device_id?: string;
  name?: string;
}

export const KIOSK_TOKEN_KEY = '@kiosk_jwt_token';
export const KIOSK_REFRESH_KEY = '@kiosk_jwt_refresh';
export const KIOSK_INFO_KEY = '@kiosk_device_info';
export const KIOSK_SERVER_URL_KEY = '@kiosk_server_url';
export const KIOSK_SCREENSAVERS_CACHE_KEY = '@kiosk_cached_screensavers';
export const KIOSK_CONTENT_VERSION_KEY = '@kiosk_content_version';
export const KIOSK_CACHED_PRODUCTS_KEY = '@kiosk_cached_products';
export const KIOSK_CACHED_CATEGORIES_KEY = '@kiosk_cached_categories';
export const KIOSK_LAST_SYNC_TIME_KEY = '@kiosk_last_sync_time';
export const KIOSK_IS_AUTHENTICATED_KEY = '@kiosk_is_authenticated';
export const KIOSK_SAVED_CREDENTIALS_KEY = '@kiosk_saved_credentials';
export const KIOSK_CACHED_MEDIA_LIBRARY_ITEMS_KEY = '@kiosk_cached_media_library_items';
export const KIOSK_CACHED_MEDIA_LIBRARY_CATEGORIES_KEY = '@kiosk_cached_media_library_categories';
export const KIOSK_MEDIA_LIBRARY_LAST_SYNC_KEY = '@kiosk_media_library_last_sync';

import { storageGetItem, storageSetItem, storageRemoveItem } from '../utils/storage';
export { storageGetItem, storageSetItem, storageRemoveItem };

export async function getSavedServerUrl(): Promise<string> {
  try {
    const saved = await storageGetItem(KIOSK_SERVER_URL_KEY);
    if (saved && typeof saved === 'string' && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {}
  return PRODUCTION_SERVER_URL;
}

export async function getCandidateServerUrls(): Promise<string[]> {
  const list: string[] = [];
  try {
    const saved = await storageGetItem(KIOSK_SERVER_URL_KEY);
    if (saved && typeof saved === 'string' && saved.trim()) {
      list.push(saved.trim().replace(/\/+$/, ''));
    }
  } catch {}
  if (!list.includes(PRODUCTION_SERVER_URL)) {
    list.push(PRODUCTION_SERVER_URL);
  }
  return list;
}

function sanitizeMediaUrl(url: string, activeBaseUrl: string = PRODUCTION_SERVER_URL): string {
  if (!url) return '';

  // Preserve Amazon S3 URLs or any remote absolute HTTPS URL
  if (url.startsWith('https://') && !url.includes('localhost') && !url.includes('127.0.0.1')) {
    return url;
  }

  let path = url;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    const match = url.match(/^https?:\/\/[^\/]+(\/.*)$/);
    if (match && match[1]) {
      path = match[1];
    }
  }

  if (!path.startsWith('/')) {
    path = `/${path}`;
  }

  const base = (activeBaseUrl || PRODUCTION_SERVER_URL).replace(/\/+$/, '');
  return `${base}${path}`;
}



async function tryFetchLogin(
  url: string,
  macAddress: string,
  deviceSecret: string
): Promise<{ ok: boolean; status: number; json: any }> {
  const cleanUrl = url.replace(/\/+$/, '');
  const endpoint = `${cleanUrl}/api/kiosk/auth/login/`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        mac_address: macAddress,
        device_secret: deviceSecret,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    let json: any = {};
    try {
      json = await response.json();
    } catch (e) {
      json = { error: `Server returned HTTP ${response.status}` };
    }

    return { ok: response.ok, status: response.status, json };
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === 'AbortError') {
      throw new Error('Connection timed out while reaching backend server (12s).');
    }
    throw err;
  }
}

export async function loginKioskDevice(
  macAddress: string,
  deviceSecret: string,
  serverUrl: string = DEFAULT_SERVER_URL
): Promise<{ success: boolean; data?: KioskAuthResponse; error?: string }> {
  const targetUrl = (serverUrl || PRODUCTION_SERVER_URL).replace(/\/+$/, '');

  try {
    const res = await tryFetchLogin(targetUrl, macAddress, deviceSecret);

    if (res.ok && res.json.access) {
      await storageSetItem(KIOSK_TOKEN_KEY, res.json.access);
      if (res.json.refresh) await storageSetItem(KIOSK_REFRESH_KEY, res.json.refresh);
      await storageSetItem(KIOSK_SERVER_URL_KEY, targetUrl);
      await storageSetItem(KIOSK_INFO_KEY, JSON.stringify(res.json));
      await storageSetItem(KIOSK_IS_AUTHENTICATED_KEY, 'true');
      await storageSetItem(
        KIOSK_SAVED_CREDENTIALS_KEY,
        JSON.stringify({ macAddress, deviceSecret, serverUrl: targetUrl })
      );

      return { success: true, data: res.json };
    } else {
      const errorMsg =
        res.json.error ||
        res.json.detail ||
        res.json.non_field_errors?.[0] ||
        `Backend Auth Error (HTTP ${res.status}).`;
      return { success: false, error: errorMsg };
    }
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || `Cannot connect to server at ${targetUrl}. Please check internet connection.`,
    };
  }
}

export async function getStoredKioskToken(): Promise<string | null> {
  try {
    const token = await storageGetItem(KIOSK_TOKEN_KEY);
    if (token && token.startsWith('local_session_')) {
      return null;
    }
    return token;
  } catch (e) {
    return null;
  }
}

/**
 * Returns whether the kiosk device is currently in an authenticated state.
 * Persists across device restarts, reboots, and crashes so the kiosk never drops to logout.
 */
export async function isKioskAuthenticated(): Promise<boolean> {
  try {
    const isAuth = await storageGetItem(KIOSK_IS_AUTHENTICATED_KEY);
    if (isAuth === 'true') return true;

    // Fallback: check if valid device info or token exists
    const info = await storageGetItem(KIOSK_INFO_KEY);
    if (info) {
      const parsed = JSON.parse(info);
      if (parsed.kiosk_id || parsed.device_id || parsed.access) {
        await storageSetItem(KIOSK_IS_AUTHENTICATED_KEY, 'true');
        return true;
      }
    }

    const token = await storageGetItem(KIOSK_TOKEN_KEY);
    if (token && !token.startsWith('local_session_')) {
      await storageSetItem(KIOSK_IS_AUTHENTICATED_KEY, 'true');
      return true;
    }

    const creds = await storageGetItem(KIOSK_SAVED_CREDENTIALS_KEY);
    if (creds) {
      const parsed = JSON.parse(creds);
      if (parsed.deviceSecret) {
        await storageSetItem(KIOSK_IS_AUTHENTICATED_KEY, 'true');
        return true;
      }
    }
  } catch (e) {}

  return false;
}

// ─── Kiosk Session Invalidation & State Listener ────────────────────────────

export type KioskAuthListener = (isAuthenticated: boolean, reason?: string) => void;
const authListeners = new Set<KioskAuthListener>();

export function onKioskAuthChange(listener: KioskAuthListener): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

export function notifyKioskAuthChange(isAuthenticated: boolean, reason?: string): void {
  authListeners.forEach((fn) => {
    try {
      fn(isAuthenticated, reason);
    } catch (e) {}
  });
}

export interface KioskVerificationResult {
  available: boolean;
  active: boolean;
  authenticated: boolean;
  status?: string;
  deviceId?: string;
  kioskName?: string;
  message?: string;
  action: 'OK' | 'LOGOUT' | 'LOGIN_REQUIRED';
  offline?: boolean;
}

/**
 * Hits the backend to check if this kiosk's MAC ID is registered, available, and active.
 * Used during kiosk startup and runtime checks.
 *
 * If the backend says the kiosk MAC is not available (deleted) or deactivated/disabled:
 * Returns action="LOGOUT".
 */
export async function verifyKioskStatus(explicitMac?: string): Promise<KioskVerificationResult> {
  try {
    const macAddress = explicitMac || (await getDeviceMacAddress());
    const token = await getStoredKioskToken();
    const serverUrl = await getSavedServerUrl();
    const cleanUrl = serverUrl.replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/api/kiosk/verify/?mac_address=${encodeURIComponent(macAddress)}`;

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Device-MAC': macAddress,
      'X-Device-Id': macAddress,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.status === 404) {
      // Backend MAC ID is not available / kiosk deleted by admin
      return {
        available: false,
        active: false,
        authenticated: false,
        action: 'LOGOUT',
        message: 'Kiosk MAC ID is not available or was deleted by an administrator.',
      };
    }

    if (res.status === 403) {
      // Kiosk deactivated or disabled by admin
      return {
        available: true,
        active: false,
        authenticated: false,
        action: 'LOGOUT',
        message: 'Kiosk has been deactivated or disabled by an administrator.',
      };
    }

    if (res.status === 401) {
      // Token rejected or credential revoked or device deleted
      return {
        available: false,
        active: false,
        authenticated: false,
        action: 'LOGOUT',
        message: 'Kiosk authentication failed or device registration revoked.',
      };
    }

    if (res.ok) {
      const data = await res.json();
      if (data.action === 'LOGOUT' || data.available === false || data.active === false) {
        return {
          available: !!data.available,
          active: !!data.active,
          authenticated: false,
          status: data.status,
          action: 'LOGOUT',
          message: data.error || data.message || 'Kiosk invalidated by backend.',
        };
      }
      return {
        available: true,
        active: true,
        authenticated: !!data.authenticated,
        status: data.status,
        deviceId: data.device_id,
        kioskName: data.name,
        action: data.action || (data.authenticated ? 'OK' : 'LOGIN_REQUIRED'),
      };
    }

    return {
      available: true,
      active: true,
      authenticated: false,
      action: 'LOGIN_REQUIRED',
      message: `Backend returned HTTP ${res.status}`,
    };
  } catch (err: any) {
    console.warn('[verifyKioskStatus] Network offline or unreachable:', err?.message);
    // Device is offline or network error: return offline=true
    return {
      available: true,
      active: true,
      authenticated: true,
      action: 'OK',
      offline: true,
    };
  }
}

/**
 * Verifies and refreshes the kiosk session in the background when network is available.
 * If offline or server unreachable, KEEPS the authenticated state intact so the kiosk can run offline.
 * BUT if server explicitly rejects with 401/403/404 (deleted or deactivated), logs out immediately.
 */
export async function ensureKioskSessionValid(): Promise<boolean> {
  try {
    const token = await storageGetItem(KIOSK_TOKEN_KEY);
    const refreshToken = await storageGetItem(KIOSK_REFRESH_KEY);
    const serverUrl = await getSavedServerUrl();
    const cleanUrl = serverUrl.replace(/\/+$/, '');

    let needRefresh = false;
    if (token) {
      const payload = parseJwtPayload(token);
      // Refresh if expired or expiring within 15 minutes
      if (payload && payload.exp && Date.now() >= (payload.exp - 900) * 1000) {
        needRefresh = true;
      }
    } else {
      needRefresh = true;
    }

    if (!needRefresh) {
      return true;
    }

    // Attempt token refresh via refresh endpoint
    if (refreshToken) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const refreshRes = await fetch(`${cleanUrl}/api/token/refresh/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ refresh: refreshToken }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (refreshRes.ok) {
          const json = await refreshRes.json();
          if (json.access) {
            await storageSetItem(KIOSK_TOKEN_KEY, json.access);
            if (json.refresh) await storageSetItem(KIOSK_REFRESH_KEY, json.refresh);
            console.log('[ensureKioskSessionValid] JWT access token refreshed successfully.');
            return true;
          }
        }
      } catch (refErr) {
        // Network offline or failed - stay authenticated offline
      }
    }

    // Fallback: auto re-authenticate using saved credentials if available
    const savedCredsRaw = await storageGetItem(KIOSK_SAVED_CREDENTIALS_KEY);
    if (savedCredsRaw) {
      try {
        const creds = JSON.parse(savedCredsRaw);
        if (creds.macAddress && creds.deviceSecret) {
          const loginRes = await tryFetchLogin(creds.serverUrl || cleanUrl, creds.macAddress, creds.deviceSecret);
          if (loginRes.ok && loginRes.json.access) {
            await storageSetItem(KIOSK_TOKEN_KEY, loginRes.json.access);
            if (loginRes.json.refresh) await storageSetItem(KIOSK_REFRESH_KEY, loginRes.json.refresh);
            await storageSetItem(KIOSK_INFO_KEY, JSON.stringify(loginRes.json));
            console.log('[ensureKioskSessionValid] Auto re-authentication successful via saved credentials.');
            return true;
          }

          // If backend actively rejected credentials because device was deleted or deactivated
          if (!loginRes.ok && (loginRes.status === 401 || loginRes.status === 403 || loginRes.status === 404)) {
            console.warn('[ensureKioskSessionValid] Device deleted or deactivated on backend. Logging out.');
            await logoutKioskDevice();
            notifyKioskAuthChange(false, 'Kiosk device was deleted or deactivated by an administrator.');
            return false;
          }
        }
      } catch (authErr) {
        // Network offline or failed - stay authenticated offline
      }
    }

    // Always maintain authenticated state for physical kiosk even if offline
    return true;
  } catch (err) {
    console.warn('[ensureKioskSessionValid] Notice:', err);
    return true;
  }
}

function safeBase64Decode(str: string): string {
  if (typeof atob === 'function') {
    try {
      return atob(str);
    } catch (e) {}
  }
  const b64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let o1: number, o2: number, o3: number, h1: number, h2: number, h3: number, h4: number, bits: number;
  let i = 0, ac = 0;
  const tmp_arr: string[] = [];
  if (!str) return '';
  do {
    h1 = b64.indexOf(str.charAt(i++));
    h2 = b64.indexOf(str.charAt(i++));
    h3 = b64.indexOf(str.charAt(i++));
    h4 = b64.indexOf(str.charAt(i++));
    bits = (h1 << 18) | (h2 << 12) | (h3 << 6) | h4;
    o1 = (bits >> 16) & 0xff;
    o2 = (bits >> 8) & 0xff;
    o3 = bits & 0xff;
    if (h3 === 64) {
      tmp_arr[ac++] = String.fromCharCode(o1);
    } else if (h4 === 64) {
      tmp_arr[ac++] = String.fromCharCode(o1, o2);
    } else {
      tmp_arr[ac++] = String.fromCharCode(o1, o2, o3);
    }
  } while (i < str.length);
  return tmp_arr.join('');
}

export function parseJwtPayload(token: string): any {
  try {
    if (!token || !token.includes('.')) return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const decoded = safeBase64Decode(base64);
    if (!decoded) return null;
    return JSON.parse(decoded);
  } catch (e) {
    return null;
  }
}

export interface ActiveKioskIdentity {
  kiosk_id?: string;
  device_id?: string;
  name?: string;
}

export async function getActiveKioskIdentity(): Promise<ActiveKioskIdentity> {
  const identity: ActiveKioskIdentity = {};

  try {
    const raw = await storageGetItem(KIOSK_INFO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.kiosk_id) identity.kiosk_id = parsed.kiosk_id;
      if (parsed.device_id) identity.device_id = parsed.device_id;
      if (parsed.name) identity.name = parsed.name;
    }
  } catch (e) {}

  // Fallback: decode claims from JWT access token payload
  if (!identity.kiosk_id || !identity.device_id) {
    try {
      const token = await getStoredKioskToken();
      if (token) {
        const payload = parseJwtPayload(token);
        if (payload) {
          if (payload.kiosk_id && !identity.kiosk_id) identity.kiosk_id = payload.kiosk_id;
          if (payload.device_id && !identity.device_id) identity.device_id = payload.device_id;
        }
      }
    } catch (e) {}
  }

  return identity;
}

export async function getCachedCatalogProducts(): Promise<KioskProduct[]> {
  try {
    const raw = await storageGetItem(KIOSK_CACHED_PRODUCTS_KEY);
    if (raw !== null && raw !== undefined) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const mainOnly = parsed.filter((p: KioskProduct) => !p.parentId);
        const listToReturn = mainOnly.length > 0 ? mainOnly : parsed;
        return listToReturn.map((p: KioskProduct) => ({
          ...p,
          image: mediaCacheService.resolveCachedImageUri(p.image),
          mediaAssets: Array.isArray(p.mediaAssets)
            ? p.mediaAssets.map((m) => ({
                ...m,
                file_url: mediaCacheService.resolveCachedImageUri(m.file_url),
              }))
            : [],
        }));
      }
    }
  } catch (e) {
    console.warn('[api] getCachedCatalogProducts parse notice:', e);
  }
  return [];
}

export async function getCachedCatalogCategories(): Promise<KioskCategory[]> {
  try {
    const raw = await storageGetItem(KIOSK_CACHED_CATEGORIES_KEY);
    if (raw !== null && raw !== undefined) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((c: KioskCategory) => ({
          ...c,
          image: c.image ? mediaCacheService.resolveCachedImageUri(c.image) : undefined,
          subcategories: Array.isArray(c.subcategories)
            ? c.subcategories.map((sc) => ({
                ...sc,
                image: sc.image ? mediaCacheService.resolveCachedImageUri(sc.image) : undefined,
              }))
            : [],
        }));
      }
    }
  } catch (e) {
    console.warn('[api] getCachedCatalogCategories parse notice:', e);
  }
  return [];
}

export async function getCachedMediaLibrary(): Promise<{
  results: MediaLibraryAsset[];
  categories: MediaLibraryCategory[];
} | null> {
  try {
    const rawItems = await storageGetItem(KIOSK_CACHED_MEDIA_LIBRARY_ITEMS_KEY);
    const rawCategories = await storageGetItem(KIOSK_CACHED_MEDIA_LIBRARY_CATEGORIES_KEY);

    if (rawItems) {
      const items: MediaLibraryAsset[] = JSON.parse(rawItems);
      const categories: MediaLibraryCategory[] = rawCategories ? JSON.parse(rawCategories) : [];

      const resolvedItems = items.map((item) => ({
        ...item,
        file_url: mediaCacheService.resolveCachedImageUri(item.file_url) || item.file_url,
        thumbnail_url: item.thumbnail_url
          ? mediaCacheService.resolveCachedImageUri(item.thumbnail_url) || item.thumbnail_url
          : undefined,
      }));

      return {
        results: resolvedItems,
        categories,
      };
    }
  } catch (e) {
    console.warn('[api] getCachedMediaLibrary parse notice:', e);
  }
  return null;
}

export async function saveCachedMediaLibrary(
  items: MediaLibraryAsset[],
  categories?: MediaLibraryCategory[]
): Promise<void> {
  try {
    if (items) {
      await storageSetItem(KIOSK_CACHED_MEDIA_LIBRARY_ITEMS_KEY, JSON.stringify(items));
      await storageSetItem(KIOSK_MEDIA_LIBRARY_LAST_SYNC_KEY, String(Date.now()));
    }
    if (categories && categories.length > 0) {
      await storageSetItem(KIOSK_CACHED_MEDIA_LIBRARY_CATEGORIES_KEY, JSON.stringify(categories));
    }
  } catch (e) {
    console.warn('[api] saveCachedMediaLibrary notice:', e);
  }
}

/**
 * Extracts all valid visual media assets (product images, variant images, gallery media, brochures)
 * from KioskProduct objects while strictly excluding 3D model assets.
 */
export function extractMediaAssetsFromProducts(products: KioskProduct[]): MediaLibraryAsset[] {
  const assets: MediaLibraryAsset[] = [];
  const seenUrls = new Set<string>();

  if (!Array.isArray(products)) return assets;

  for (const product of products) {
    if (!product) continue;

    const prodCategory = product.categoryId || product.category || 'general';
    const prodCategoryName = product.categoryName || product.category || 'General';

    // 1. Primary Product Image
    if (product.image && typeof product.image === 'string' && product.image.trim()) {
      const cleanUrl = product.image.trim();
      const lower = cleanUrl.toLowerCase();
      const is3D = lower.endsWith('.glb') || lower.endsWith('.gltf');
      if (!is3D && !seenUrls.has(cleanUrl)) {
        seenUrls.add(cleanUrl);
        assets.push({
          id: `prod-img-${product.id}`,
          title: product.name,
          asset_type: 'IMAGE',
          asset_type_display: 'Image',
          file_url: cleanUrl,
          thumbnail_url: cleanUrl,
          product_id: product.id,
          product_name: product.name,
          product_sku: product.sku,
          category_id: prodCategory,
          category_name: prodCategoryName,
          category_code: product.categoryCode,
          sub_category_name: product.subCategoryName || product.subCategory,
          description: product.description,
        });
      }
    }

    // 2. Product Gallery Media Assets
    if (Array.isArray(product.mediaAssets)) {
      for (let i = 0; i < product.mediaAssets.length; i++) {
        const m = product.mediaAssets[i];
        if (!m || !m.file_url || typeof m.file_url !== 'string') continue;
        const cleanUrl = m.file_url.trim();
        const lower = cleanUrl.toLowerCase();
        const is3D = m.asset_type === 'THREE_D' || lower.endsWith('.glb') || lower.endsWith('.gltf');
        if (is3D || seenUrls.has(cleanUrl)) continue;

        seenUrls.add(cleanUrl);
        const isPdf = m.asset_type === 'PDF_BROCHURE' || m.asset_type === 'TECH_SHEET' || lower.endsWith('.pdf');
        assets.push({
          id: m.id || `prod-media-${product.id}-${i}`,
          title: m.title || product.name,
          asset_type: isPdf ? 'PDF_BROCHURE' : 'IMAGE',
          asset_type_display: isPdf ? 'Brochure' : 'Image',
          file_url: cleanUrl,
          thumbnail_url: isPdf ? undefined : cleanUrl,
          product_id: product.id,
          product_name: product.name,
          product_sku: product.sku,
          category_id: prodCategory,
          category_name: prodCategoryName,
          category_code: product.categoryCode,
          description: m.description || product.description,
        });
      }
    }

    // 3. Product Brochure & Tech Sheet URLs
    if (product.brochureUrl && typeof product.brochureUrl === 'string' && product.brochureUrl.trim()) {
      const cleanUrl = product.brochureUrl.trim();
      if (!seenUrls.has(cleanUrl)) {
        seenUrls.add(cleanUrl);
        assets.push({
          id: `prod-brochure-${product.id}`,
          title: `${product.name} - Brochure`,
          asset_type: 'PDF_BROCHURE',
          asset_type_display: 'Brochure',
          file_url: cleanUrl,
          product_id: product.id,
          product_name: product.name,
          product_sku: product.sku,
          category_id: prodCategory,
          category_name: prodCategoryName,
          category_code: product.categoryCode,
          description: product.description,
        });
      }
    }

    if (product.techSheetUrl && typeof product.techSheetUrl === 'string' && product.techSheetUrl.trim()) {
      const cleanUrl = product.techSheetUrl.trim();
      if (!seenUrls.has(cleanUrl)) {
        seenUrls.add(cleanUrl);
        assets.push({
          id: `prod-techsheet-${product.id}`,
          title: `${product.name} - Technical Data Sheet`,
          asset_type: 'PDF_BROCHURE',
          asset_type_display: 'Technical Sheet',
          file_url: cleanUrl,
          product_id: product.id,
          product_name: product.name,
          product_sku: product.sku,
          category_id: prodCategory,
          category_name: prodCategoryName,
          category_code: product.categoryCode,
          description: product.description,
        });
      }
    }

    // 4. Product Variants
    if (Array.isArray(product.variants)) {
      for (let vIdx = 0; vIdx < product.variants.length; vIdx++) {
        const variant = product.variants[vIdx];
        if (!variant) continue;

        if (variant.image && typeof variant.image === 'string' && variant.image.trim()) {
          const cleanUrl = variant.image.trim();
          const lower = cleanUrl.toLowerCase();
          const is3D = lower.endsWith('.glb') || lower.endsWith('.gltf');
          if (!is3D && !seenUrls.has(cleanUrl)) {
            seenUrls.add(cleanUrl);
            assets.push({
              id: `variant-img-${variant.id || `${product.id}-${vIdx}`}`,
              title: `${product.name} - ${variant.name}`,
              asset_type: 'IMAGE',
              asset_type_display: 'Image',
              file_url: cleanUrl,
              thumbnail_url: cleanUrl,
              product_id: product.id,
              product_name: product.name,
              product_sku: variant.sku || product.sku,
              category_id: prodCategory,
              category_name: prodCategoryName,
              category_code: product.categoryCode,
              description: variant.description || product.description,
            });
          }
        }

        if (Array.isArray(variant.mediaAssets)) {
          for (let mIdx = 0; mIdx < variant.mediaAssets.length; mIdx++) {
            const vm = variant.mediaAssets[mIdx];
            if (!vm || !vm.file_url || typeof vm.file_url !== 'string') continue;
            const cleanUrl = vm.file_url.trim();
            const lower = cleanUrl.toLowerCase();
            const is3D = vm.asset_type === 'THREE_D' || lower.endsWith('.glb') || lower.endsWith('.gltf');
            if (is3D || seenUrls.has(cleanUrl)) continue;

            seenUrls.add(cleanUrl);
            const isPdf = vm.asset_type === 'PDF_BROCHURE' || vm.asset_type === 'TECH_SHEET' || lower.endsWith('.pdf');
            assets.push({
              id: vm.id || `variant-media-${variant.id || vIdx}-${mIdx}`,
              title: vm.title || `${product.name} - ${variant.name}`,
              asset_type: isPdf ? 'PDF_BROCHURE' : 'IMAGE',
              asset_type_display: isPdf ? 'Brochure' : 'Image',
              file_url: cleanUrl,
              thumbnail_url: isPdf ? undefined : cleanUrl,
              product_id: product.id,
              product_name: product.name,
              product_sku: variant.sku || product.sku,
              category_id: prodCategory,
              category_name: prodCategoryName,
              category_code: product.categoryCode,
              description: vm.description || variant.description || product.description,
            });
          }
        }
      }
    }
  }

  return assets;
}

export async function fetchMediaLibraryItems(params?: {
  page?: number;
  pageSize?: number;
  assetType?: string;
  categoryId?: string;
  search?: string;
  targetKioskId?: string;
  targetDeviceId?: string;
  allProducts?: KioskProduct[];
}): Promise<MediaLibraryResponse> {
  const page = params?.page || 1;
  const pageSize = params?.pageSize || 24;
  const assetType = params?.assetType;
  const categoryId = params?.categoryId;
  const search = params?.search;

  // 1. Gather all product assets from passed products, cached products, or fallback mock
  let products = params?.allProducts;
  if (!products || products.length === 0) {
    try {
      products = await getCachedCatalogProducts();
    } catch {
      products = [];
    }
  }
  if (!products || products.length === 0) {
    products = MOCK_PRODUCTS;
  }
  const productAssets = extractMediaAssetsFromProducts(products);

  // 2. Fetch backend items if available
  let serverItems: MediaLibraryAsset[] = [];
  try {
    const serverUrl = await getSavedServerUrl();
    const token = await getStoredKioskToken();
    const cleanUrl = serverUrl.replace(/\/+$/, '');

    let kioskId = params?.targetKioskId;
    let deviceId = params?.targetDeviceId;

    if (!kioskId || !deviceId) {
      const activeIdentity = await getActiveKioskIdentity();
      if (!kioskId && activeIdentity.kiosk_id) kioskId = activeIdentity.kiosk_id;
      if (!deviceId && activeIdentity.device_id) deviceId = activeIdentity.device_id;
    }

    const queryParts: string[] = ['page=1', 'page_size=100'];
    if (kioskId) queryParts.push(`kiosk_id=${encodeURIComponent(kioskId)}`);
    if (deviceId) queryParts.push(`device_id=${encodeURIComponent(deviceId)}`);

    const endpoint = `${cleanUrl}/api/media-library/?${queryParts.join('&')}`;
    const headers: Record<string, string> = { Accept: 'application/json' };

    let canSendToken = false;
    if (token) {
      const payload = parseJwtPayload(token);
      if (payload && payload.exp) {
        const isExpired = Date.now() >= payload.exp * 1000;
        if (!isExpired) canSendToken = true;
      } else {
        canSendToken = true;
      }
    }
    if (canSendToken && token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(endpoint, { headers, signal: controller.signal });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data: MediaLibraryResponse = await response.json();
      if (Array.isArray(data.results)) {
        serverItems = data.results.map((item) => ({
          ...item,
          file_url: sanitizeMediaUrl(item.file_url),
          thumbnail_url: item.thumbnail_url ? sanitizeMediaUrl(item.thumbnail_url) : undefined,
        }));
      }
    }
  } catch (error) {
    console.warn('[api] fetchMediaLibraryItems network notice, using local assets:', error);
  }

  // 3. Combine server items and product assets, strictly excluding 3D assets
  const combinedPool: MediaLibraryAsset[] = [];
  const seenUrls = new Set<string>();

  // Add backend items first
  for (const item of serverItems) {
    if (!item || !item.file_url) continue;
    const lower = item.file_url.toLowerCase();
    if (item.asset_type === 'THREE_D' || lower.endsWith('.glb') || lower.endsWith('.gltf')) continue;
    if (seenUrls.has(item.file_url)) continue;
    seenUrls.add(item.file_url);
    combinedPool.push(item);
  }

  // Add all product assets
  for (const item of productAssets) {
    if (!item || !item.file_url) continue;
    const lower = item.file_url.toLowerCase();
    if (item.asset_type === 'THREE_D' || lower.endsWith('.glb') || lower.endsWith('.gltf')) continue;
    if (seenUrls.has(item.file_url)) continue;
    seenUrls.add(item.file_url);
    combinedPool.push(item);
  }

  // Calculate accurate category counts
  const totalImageCount = combinedPool.filter((i) => i.asset_type === 'IMAGE').length;
  const totalBrochureCount = combinedPool.filter(
    (i) => i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET'
  ).length;

  const categories: MediaLibraryCategory[] = [
    { id: 'IMAGE', name: 'Images', icon: 'image', count: totalImageCount },
    { id: 'PDF_BROCHURE', name: 'Brochures', icon: 'file-text', count: totalBrochureCount },
  ];

  // Save the full pool in persistent local cache
  await saveCachedMediaLibrary(combinedPool, categories).catch(() => {});

  // 4. Apply filters (assetType, categoryId, search)
  let filtered = combinedPool;
  if (assetType && assetType !== 'ALL') {
    if (assetType === 'PDF_BROCHURE') {
      filtered = filtered.filter(
        (i) => i.asset_type === 'PDF_BROCHURE' || i.asset_type === 'TECH_SHEET'
      );
    } else {
      filtered = filtered.filter((i) => i.asset_type === assetType);
    }
  }

  if (categoryId && categoryId !== 'all') {
    filtered = filtered.filter(
      (i) => i.category_id === categoryId || i.category_code === categoryId
    );
  }

  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    filtered = filtered.filter(
      (i) =>
        i.title.toLowerCase().includes(s) ||
        (i.product_name && i.product_name.toLowerCase().includes(s)) ||
        (i.product_sku && i.product_sku.toLowerCase().includes(s))
    );
  }

  // 5. Paginate
  const totalItems = filtered.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const start = (page - 1) * pageSize;
  const pageResults = filtered.slice(start, start + pageSize);

  return {
    count: totalItems,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    has_next: page < totalPages,
    has_previous: page > 1,
    categories,
    results: pageResults,
  };
}

export async function fetchCatalogProducts(targetKioskId?: string, targetDeviceId?: string): Promise<KioskProduct[]> {
  try {
    const serverUrl = await getSavedServerUrl();
    const token = await getStoredKioskToken();
    const cleanUrl = serverUrl.replace(/\/+$/, '');

    // Resolve kiosk identification for device-specific product filtering
    let kioskId = targetKioskId;
    let deviceId = targetDeviceId;

    if (!kioskId || !deviceId) {
      const activeIdentity = await getActiveKioskIdentity();
      if (!kioskId && activeIdentity.kiosk_id) kioskId = activeIdentity.kiosk_id;
      if (!deviceId && activeIdentity.device_id) deviceId = activeIdentity.device_id;
    }

    const queryParams: string[] = [];
    if (kioskId) queryParams.push(`kiosk_id=${encodeURIComponent(kioskId)}`);
    if (deviceId) queryParams.push(`device_id=${encodeURIComponent(deviceId)}`);
    const qs = queryParams.length > 0 ? `?${queryParams.join('&')}` : '';
    const endpoint = `${cleanUrl}/api/products/${qs}`;

    const headers: Record<string, string> = {
      'Accept': 'application/json',
    };

    // Check if token is expired before sending to prevent 403 Token is expired errors
    let canSendToken = false;
    if (token) {
      const payload = parseJwtPayload(token);
      if (payload && payload.exp) {
        const isExpired = Date.now() >= payload.exp * 1000;
        if (!isExpired) {
          canSendToken = true;
        }
      } else {
        canSendToken = true;
      }
    }

    if (canSendToken && token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    let response = await fetch(endpoint, { headers, signal: controller.signal });
    clearTimeout(timeoutId);

    // If server rejected the Kiosk JWT token (401 or 403), retry without Authorization header using query params
    if ((response.status === 401 || response.status === 403) && headers['Authorization']) {
      const retryController = new AbortController();
      const retryTimeout = setTimeout(() => retryController.abort(), 4000);
      response = await fetch(endpoint, {
        headers: { 'Accept': 'application/json' },
        signal: retryController.signal,
      });
      clearTimeout(retryTimeout);
    }

    if (!response.ok) {
      return await getCachedCatalogProducts();
    }

    const json = await response.json();
    if (!Array.isArray(json)) return await getCachedCatalogProducts();

    // Group flat child products by parent id for catalogs that return variants in the flat list
    const childVariantsMap = new Map<string, any[]>();
    json.forEach((item: any) => {
      const pId = item.parent_id ?? item.parent?.id ?? item.parent;
      if (pId != null) {
        const key = String(pId);
        if (!childVariantsMap.has(key)) {
          childVariantsMap.set(key, []);
        }
        childVariantsMap.get(key)!.push(item);
      }
    });

    const mainProducts = json.filter((p: any) => !p.parent_id && !p.parent);
    const mapped: KioskProduct[] = mainProducts.map((p: any) => {
      const rawImg = p.image_url || p.image || '';
      const fixedImg = rawImg ? sanitizeMediaUrl(rawImg, cleanUrl) : '';

      // Parse specifications safely if provided as JSON string or object
      let specs: Record<string, string> = {};
      if (typeof p.specifications === 'string') {
        try {
          specs = JSON.parse(p.specifications);
        } catch (e) {}
      } else if (p.specifications && typeof p.specifications === 'object') {
        specs = p.specifications;
      }

      // Map media assets and sanitize URLs
      const rawAssets = Array.isArray(p.media_assets)
        ? p.media_assets
        : Array.isArray(p.mediaAssets)
        ? p.mediaAssets
        : [];

      const mappedAssets = rawAssets.map((m: any) => {
        let rawType = String(m.asset_type || '').toUpperCase();
        const fileUrl = m.file_url
          ? sanitizeMediaUrl(m.file_url, cleanUrl)
          : m.file
          ? sanitizeMediaUrl(m.file, cleanUrl)
          : m.external_url || '';

        if (rawType.includes('3D') || rawType.includes('THREE_D') || fileUrl.toLowerCase().endsWith('.glb') || fileUrl.toLowerCase().endsWith('.gltf')) {
          rawType = 'THREE_D';
        } else if (rawType.includes('PDF') || rawType.includes('BROCHURE') || fileUrl.toLowerCase().endsWith('.pdf')) {
          rawType = 'PDF_BROCHURE';
        } else if (rawType.includes('TECH') || rawType.includes('SHEET')) {
          rawType = 'TECH_SHEET';
        } else if (rawType.includes('VIDEO') || fileUrl.toLowerCase().endsWith('.mp4') || fileUrl.toLowerCase().endsWith('.mov')) {
          rawType = 'VIDEO';
        } else {
          rawType = 'IMAGE';
        }

        const rawVId =
          m.variant_id ??
          (typeof m.variant === 'object' && m.variant !== null ? m.variant.id : m.variant) ??
          m.product_variant_id ??
          m.variantId;
        const variantId =
          rawVId !== undefined && rawVId !== null && String(rawVId).trim() !== ''
            ? String(rawVId)
            : undefined;

        const defaultTitle =
          rawType === 'TECH_SHEET'
            ? 'Technical Data Sheet'
            : rawType === 'PDF_BROCHURE'
            ? 'Product Brochure'
            : 'Media Asset';

        return {
          id: String(m.id || Math.random()),
          title: m.title && m.title.trim().length > 0 ? m.title : defaultTitle,
          asset_type: rawType,
          asset_type_display: m.asset_type_display || '',
          file_url: fileUrl,
          description: m.description || '',
          variantId,
        };
      });

      // Extract brochure and tech sheet URLs
      const brochureAsset = mappedAssets.find((a: any) => a.asset_type === 'PDF_BROCHURE');
      const techSheetAsset = mappedAssets.find((a: any) => a.asset_type === 'TECH_SHEET');

      // Category extraction
      const catCode = p.category?.code ? p.category.code.toLowerCase() : '';
      const catId = p.category?.id ? String(p.category.id) : '';
      const catName = p.category?.name || 'General Product';
      const categoryKey = catCode || catId || 'all';

      // Sub-Category extraction
      const subCatCode = p.sub_category?.code ? p.sub_category.code.toLowerCase() : '';
      const subCatId = p.sub_category?.id ? String(p.sub_category.id) : (p.sub_category_id ? String(p.sub_category_id) : '');
      const subCatName = p.sub_category?.name || '';
      const subCategoryKey = subCatCode || subCatId || '';

      // Parse features safely with fallback aliases
      const rawFeatures = p.features ?? p.engineering_highlights ?? p.highlights;
      let parsedFeatures: any[] = [];
      if (typeof rawFeatures === 'string') {
        try { parsedFeatures = JSON.parse(rawFeatures); } catch (e) {
          parsedFeatures = rawFeatures.split('\n').filter((l: string) => l.trim().length > 0);
        }
      } else if (Array.isArray(rawFeatures)) {
        parsedFeatures = rawFeatures;
      }

      // Parse certifications safely with fallback aliases
      const rawCerts = p.certifications ?? p.certificates ?? p.standards;
      let parsedCerts: any[] = [];
      if (typeof rawCerts === 'string') {
        try { parsedCerts = JSON.parse(rawCerts); } catch (e) {
          parsedCerts = rawCerts.split('\n').filter((l: string) => l.trim().length > 0);
        }
      } else if (Array.isArray(rawCerts)) {
        parsedCerts = rawCerts;
      }

      // Parse in-house tests safely with fallback aliases
      const rawTests = p.in_house_tests ?? p.inHouseTests ?? p.tests ?? p.testing;
      let parsedTests: any[] = [];
      if (typeof rawTests === 'string') {
        try { parsedTests = JSON.parse(rawTests); } catch (e) {
          parsedTests = rawTests.split('\n').filter((l: string) => l.trim().length > 0);
        }
      } else if (Array.isArray(rawTests)) {
        parsedTests = rawTests;
      }

      // Parse applicable areas safely with fallback aliases
      const rawAreas = p.applicable_areas ?? p.applicableAreas ?? p.applications ?? p.application;
      let parsedAreas: any[] = [];
      if (typeof rawAreas === 'string') {
        try { parsedAreas = JSON.parse(rawAreas); } catch (e) {
          parsedAreas = rawAreas.split('\n').filter((l: string) => l.trim().length > 0);
        }
      } else if (Array.isArray(rawAreas)) {
        parsedAreas = rawAreas;
      }

      // Fallback image if product image is empty
      const finalImage =
        fixedImg ||
        (p.category?.image_url
          ? sanitizeMediaUrl(p.category.image_url, cleanUrl)
          : 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80');

      // Map product variants across all possible backend alias keys & flat child products
      const rawVariantsList: any[] =
        (Array.isArray(p.variants) && p.variants.length > 0)
          ? p.variants
          : (Array.isArray(p.sub_products) && p.sub_products.length > 0)
          ? p.sub_products
          : (Array.isArray(p.child_variants) && p.child_variants.length > 0)
          ? p.child_variants
          : (Array.isArray(p.direct_variants) && p.direct_variants.length > 0)
          ? p.direct_variants
          : (Array.isArray(p.children) && p.children.length > 0)
          ? p.children
          : childVariantsMap.get(String(p.id)) || [];

      const mappedVariants = rawVariantsList.map((v: any) => {
            const vRawImg = v.image_url || v.image || '';
            const vFixedImg = vRawImg ? sanitizeMediaUrl(vRawImg, cleanUrl) : '';

            let vSpecs: Record<string, string> = {};
            if (typeof v.specifications === 'string') {
              try { vSpecs = JSON.parse(v.specifications); } catch (e) {}
            } else if (v.specifications && typeof v.specifications === 'object') {
              vSpecs = v.specifications;
            }

            const rawVFeatures = v.features ?? v.engineering_highlights ?? v.highlights;
            let vFeatures: any[] = [];
            if (typeof rawVFeatures === 'string') {
              try { vFeatures = JSON.parse(rawVFeatures); } catch (e) {
                vFeatures = rawVFeatures.split('\n').filter((l: string) => l.trim().length > 0);
              }
            } else if (Array.isArray(rawVFeatures)) {
              vFeatures = rawVFeatures;
            }

            const rawVCerts = v.certifications ?? v.certificates ?? v.standards;
            let vCerts: any[] = [];
            if (typeof rawVCerts === 'string') {
              try { vCerts = JSON.parse(rawVCerts); } catch (e) {
                vCerts = rawVCerts.split('\n').filter((l: string) => l.trim().length > 0);
              }
            } else if (Array.isArray(rawVCerts)) {
              vCerts = rawVCerts;
            }

            const rawVTests = v.in_house_tests ?? v.inHouseTests ?? v.tests ?? v.testing;
            let vTests: any[] = [];
            if (typeof rawVTests === 'string') {
              try { vTests = JSON.parse(rawVTests); } catch (e) {
                vTests = rawVTests.split('\n').filter((l: string) => l.trim().length > 0);
              }
            } else if (Array.isArray(rawVTests)) {
              vTests = rawVTests;
            }

            const rawVAreas = v.applicable_areas ?? v.applicableAreas ?? v.applications ?? v.application;
            let vAreas: any[] = [];
            if (typeof rawVAreas === 'string') {
              try { vAreas = JSON.parse(rawVAreas); } catch (e) {
                vAreas = rawVAreas.split('\n').filter((l: string) => l.trim().length > 0);
              }
            } else if (Array.isArray(rawVAreas)) {
              vAreas = rawVAreas;
            }

            const rawVAssets = Array.isArray(v.media_assets)
              ? v.media_assets
              : Array.isArray(v.mediaAssets)
              ? v.mediaAssets
              : [];
            const mappedVAssets = rawVAssets.map((vm: any) => {
              let vRawType = String(vm.asset_type || '').toUpperCase();
              const vFileUrl = vm.file_url ? sanitizeMediaUrl(vm.file_url, cleanUrl) : vm.file ? sanitizeMediaUrl(vm.file, cleanUrl) : vm.external_url || '';
              if (vRawType.includes('3D') || vRawType.includes('THREE_D') || vFileUrl.toLowerCase().endsWith('.glb') || vFileUrl.toLowerCase().endsWith('.gltf')) {
                vRawType = 'THREE_D';
              } else if (vRawType.includes('PDF') || vRawType.includes('BROCHURE') || vFileUrl.toLowerCase().endsWith('.pdf')) {
                vRawType = 'PDF_BROCHURE';
              } else if (vRawType.includes('TECH') || vRawType.includes('SHEET')) {
                vRawType = 'TECH_SHEET';
              } else if (vRawType.includes('VIDEO') || vFileUrl.toLowerCase().endsWith('.mp4') || vFileUrl.toLowerCase().endsWith('.mov')) {
                vRawType = 'VIDEO';
              } else {
                vRawType = 'IMAGE';
              }
              return {
                id: String(vm.id || Math.random()),
                title: vm.title || 'Variant Media Asset',
                asset_type: vRawType,
                asset_type_display: vm.asset_type_display || '',
                file_url: vFileUrl,
                description: vm.description || '',
                variantId: String(v.id),
              };
            });

            return {
              id: String(v.id || Math.random()),
              productId: String(p.id),
              name: v.name || 'Variant',
              sku: v.sku || '',
              price: parseFloat(v.price) || 0,
              stock: typeof v.stock === 'number' ? v.stock : 100,
              image: vFixedImg || finalImage,
              description: v.description || '',
              specifications: vSpecs,
              features: vFeatures,
              certifications: vCerts,
              inHouseTests: vTests,
              applicableAreas: vAreas,
              displayOrder: v.display_order || 0,
              isActive: v.is_active !== false,
              mediaAssets: mappedVAssets,
            };
          });

      return {
        id: String(p.id || Math.random()),
        name: p.name || 'Excel Product',
        sku: p.sku || 'EX-ITEM',
        subtitle: p.description
          ? p.description.length > 80
            ? p.description.slice(0, 80) + '...'
            : p.description
          : 'Industrial Earthing Product',
        category: categoryKey,
        categoryId: catId,
        categoryCode: p.category?.code || '',
        categoryName: catName,
        subCategory: subCategoryKey,
        subCategoryId: subCatId,
        subCategoryCode: subCatCode,
        subCategoryName: subCatName,
        parentId: p.parent_id ? String(p.parent_id) : undefined,
        description: p.description || '',
        image: finalImage,
        specifications: specs,
        features: parsedFeatures,
        certifications: parsedCerts,
        inHouseTests: parsedTests,
        applicableAreas: parsedAreas,
        applications: parsedAreas, // Backwards compatibility
        standards: parsedCerts.map((c: any) => typeof c === 'string' ? c : (c.title || '')), // Backwards compatibility
        variants: mappedVariants,
        price: parseFloat(p.price) || 0,
        stock: typeof p.stock === 'number' ? p.stock : 100,
        mediaAssets: mappedAssets,
        brochureUrl: brochureAsset?.file_url,
        techSheetUrl: techSheetAsset?.file_url,
      };
    });


    if (mapped.length > 0) {
      // Resolve any available offline cached media URIs
      const resolved = mapped.map((p) => ({
        ...p,
        image: mediaCacheService.resolveCachedImageUri(p.image),
        mediaAssets: Array.isArray(p.mediaAssets)
          ? p.mediaAssets.map((m) => ({
              ...m,
              file_url: mediaCacheService.resolveCachedImageUri(m.file_url),
            }))
          : [],
      }));

      // Cache all product images to local disk storage in background
      const imgUrls: string[] = [];
      mapped.forEach((p) => {
        if (p.image) imgUrls.push(p.image);
        if (Array.isArray(p.mediaAssets)) {
          p.mediaAssets.forEach((m) => {
            if (m.file_url) imgUrls.push(m.file_url);
          });
        }
      });
      mediaCacheService.cacheBatchImages(imgUrls).catch(() => {});

      await storageSetItem(KIOSK_CACHED_PRODUCTS_KEY, JSON.stringify(resolved));
      return resolved;
    }
    return mapped;
  } catch (err) {
    console.warn('Failed fetching live products from backend, falling back to cache:', err);
    return await getCachedCatalogProducts();
  }
}

export async function fetchCatalogCategories(): Promise<KioskCategory[]> {
  try {
    const serverUrl = await getSavedServerUrl();
    const cleanUrl = serverUrl.replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/api/products/categories/`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const response = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) return await getCachedCatalogCategories();

    const json = await response.json();
    if (!Array.isArray(json)) return await getCachedCatalogCategories();

    const mappedCats: KioskCategory[] = json.map((c: any) => {
      const catKey = c.code ? c.code.toLowerCase() : String(c.id);

      const mappedSubs = Array.isArray(c.subcategories)
        ? c.subcategories.map((s: any) => ({
            id: s.code ? s.code.toLowerCase() : String(s.id),
            name: s.name || 'Sub-Category',
            code: s.code || 'SUBCAT',
            description: s.description || '',
            image: s.image_url ? sanitizeMediaUrl(s.image_url, cleanUrl) : undefined,
            categoryId: catKey,
            categoryName: c.name || '',
            categoryCode: c.code || '',
            productsCount: s.products_count || 0,
          }))
        : [];

      return {
        id: catKey,
        name: c.name || 'Category',
        code: c.code || 'CAT',
        icon: 'grid',
        description: c.description || '',
        image: c.image_url ? sanitizeMediaUrl(c.image_url, cleanUrl) : undefined,
        subcategories: mappedSubs,
        subcategoriesCount: mappedSubs.length,
        productsCount: c.products_count || 0,
      };
    });

    if (mappedCats.length > 0) {
      const resolved = mappedCats.map((c) => ({
        ...c,
        image: c.image ? mediaCacheService.resolveCachedImageUri(c.image) : undefined,
        subcategories: Array.isArray(c.subcategories)
          ? c.subcategories.map((s) => ({
              ...s,
              image: s.image ? mediaCacheService.resolveCachedImageUri(s.image) : undefined,
            }))
          : [],
      }));

      const catImgs: string[] = [];
      mappedCats.forEach((c) => {
        if (c.image) catImgs.push(c.image);
        if (Array.isArray(c.subcategories)) {
          c.subcategories.forEach((s) => {
            if (s.image) catImgs.push(s.image);
          });
        }
      });
      mediaCacheService.cacheBatchImages(catImgs).catch(() => {});
      await storageSetItem(KIOSK_CACHED_CATEGORIES_KEY, JSON.stringify(resolved));
      return resolved;
    }
    return mappedCats;
  } catch (err) {
    return await getCachedCatalogCategories();
  }
}


export async function logoutKioskDevice(): Promise<void> {
  try {
    stopHeartbeatRunner();
    await storageRemoveItem(KIOSK_TOKEN_KEY);
    await storageRemoveItem(KIOSK_REFRESH_KEY);
    await storageRemoveItem(KIOSK_INFO_KEY);
    await storageRemoveItem(KIOSK_IS_AUTHENTICATED_KEY);
    await storageRemoveItem(KIOSK_SAVED_CREDENTIALS_KEY);
  } catch (e) {}
}


export async function getCachedScreensavers(orientation?: string): Promise<KioskScreensaver[]> {
  try {
    await mediaCacheService.initMediaCache().catch(() => {});
    const targetOri = orientation ? orientation.toUpperCase() : '';
    const orientationCacheKey = targetOri
      ? `${KIOSK_SCREENSAVERS_CACHE_KEY}_${targetOri}`
      : KIOSK_SCREENSAVERS_CACHE_KEY;

    let raw = await storageGetItem(orientationCacheKey);
    // If specific orientation cache is empty, check general cache
    if (!raw && targetOri) {
      raw = await storageGetItem(KIOSK_SCREENSAVERS_CACHE_KEY);
    }

    const candidateUrls = await getCandidateServerUrls();
    const activeBaseUrl = candidateUrls[0] || DEFAULT_SERVER_URL;

    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        let items: KioskScreensaver[] = parsed.map((item: any) => {
          const rawImg = item.image_url || item.image || '';
          let fixedImg = rawImg;
          if (rawImg && !rawImg.startsWith('file://')) {
            const cachedLocal = mediaCacheService.resolveCachedImageUri(rawImg);
            fixedImg = cachedLocal || sanitizeMediaUrl(rawImg, activeBaseUrl);
          }
          return {
            ...item,
            image: fixedImg,
            image_url: fixedImg,
          };
        });

        if (targetOri) {
          const filtered = items.filter((s) => {
            const ori = (s.orientation || '').toUpperCase();
            return ori === targetOri || ori === 'BOTH';
          });
          return filtered;
        }
        return items;
      }
    }
  } catch (e) {}
  return [];
}

export const KIOSK_SCREENSAVERS_LAST_FETCHED_KEY = '@kiosk_screensavers_last_fetched_time';

export async function fetchScreensavers(orientation?: string): Promise<KioskScreensaver[]> {
  const targetOri = orientation ? orientation.toUpperCase() : '';
  const orientationCacheKey = targetOri
    ? `${KIOSK_SCREENSAVERS_CACHE_KEY}_${targetOri}`
    : KIOSK_SCREENSAVERS_CACHE_KEY;

  // Retrieve cached screensavers as instant fallback if network is unreachable
  const cached: KioskScreensaver[] = await getCachedScreensavers(targetOri);

  const candidateUrls = await getCandidateServerUrls();
  const token = await getStoredKioskToken();
  const macAddress = await getDeviceMacAddress();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (macAddress) {
    headers['X-Device-MAC'] = macAddress;
    headers['X-Device-Id'] = macAddress;
  }

  // Endpoints: first try orientation-specific query, then universal query
  const orientationQuery = targetOri ? `?orientation=${encodeURIComponent(targetOri)}` : '';

  for (const baseUrl of candidateUrls) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const endpointsToTry: string[] = [];
    if (orientationQuery) {
      endpointsToTry.push(`${cleanBase}/api/kiosk/screensavers/${orientationQuery}`);
    }
    endpointsToTry.push(`${cleanBase}/api/kiosk/screensavers/`);

    for (const endpoint of endpointsToTry) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      try {
        const response = await fetch(endpoint, {
          headers,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          const json = await response.json();
          const screensaversList = Array.isArray(json) ? json : json.screensavers || [];
          if (Array.isArray(screensaversList) && screensaversList.length > 0) {
            await storageSetItem(KIOSK_SERVER_URL_KEY, cleanBase);

            let mapped: KioskScreensaver[] = screensaversList.map((item: any) => {
              const rawImg = item.image_url || item.image || '';
              const fixedImg = sanitizeMediaUrl(rawImg, cleanBase);
              const rawOri = (item.orientation || 'BOTH').toUpperCase();
              const validOri: 'LANDSCAPE' | 'PORTRAIT' | 'BOTH' =
                rawOri === 'LANDSCAPE' || rawOri === 'PORTRAIT' ? rawOri : 'BOTH';

              return {
                id: String(item.id),
                title: item.title || 'Excel Earthing Showcase',
                image: fixedImg,
                image_url: fixedImg,
                orientation: validOri,
                orientation_display: item.orientation_display || '',
                duration_seconds: item.duration_seconds || 10,
                display_order: item.display_order || 0,
                caption: item.caption || '',
                description: item.description || '',
                is_active: item.is_active ?? true,
              };
            });

            // Filter by orientation if requested
            if (targetOri) {
              const filtered = mapped.filter((s) => {
                const ori = (s.orientation || '').toUpperCase();
                return ori === targetOri || ori === 'BOTH';
              });
              if (filtered.length > 0) {
                mapped = filtered;
              }
            }

            // Download media assets to persistent local disk storage
            await mediaCacheService.initMediaCache().catch(() => {});
            const ssImgs = mapped.map((s) => s.image_url || s.image).filter(Boolean);
            await mediaCacheService.cacheBatchImages(ssImgs, 3).catch(() => {});

            // Resolve local file:// URIs after caching
            const resolved: KioskScreensaver[] = mapped.map((s) => {
              const resImg = mediaCacheService.resolveCachedImageUri(s.image) || s.image;
              return {
                ...s,
                image: resImg,
                image_url: resImg,
              };
            });

            // Persist to orientation-specific cache
            await storageSetItem(orientationCacheKey, JSON.stringify(resolved));

            // Partition and store orientation caches
            const landscapeItems = resolved.filter((s) => s.orientation === 'LANDSCAPE' || s.orientation === 'BOTH');
            const portraitItems = resolved.filter((s) => s.orientation === 'PORTRAIT' || s.orientation === 'BOTH');
            if (landscapeItems.length > 0) {
              await storageSetItem(`${KIOSK_SCREENSAVERS_CACHE_KEY}_LANDSCAPE`, JSON.stringify(landscapeItems));
            }
            if (portraitItems.length > 0) {
              await storageSetItem(`${KIOSK_SCREENSAVERS_CACHE_KEY}_PORTRAIT`, JSON.stringify(portraitItems));
            }
            if (!targetOri) {
              await storageSetItem(KIOSK_SCREENSAVERS_CACHE_KEY, JSON.stringify(resolved));
            }

            await storageSetItem(KIOSK_SCREENSAVERS_LAST_FETCHED_KEY, String(Date.now()));
            console.log(`[fetchScreensavers] Successfully fetched and cached ${resolved.length} real screensavers from ${cleanBase}`);

            return resolved;
          }
        }
      } catch (err) {
        clearTimeout(timeoutId);
      }
    }
  }

  // Network fetch failed or device is offline: return cached screensavers for this orientation
  return cached;
}

// ─── 10-Second Kiosk Heartbeat Runner ──────────────────────────────────────────

let heartbeatTimerId: any = null;

export interface KioskTelemetryPayload {
  mac_address?: string;
  device_id?: string;
  is_authenticated?: boolean;
  app_version?: string;
  app_version_code?: number;
  update_status?: string;
  android_version?: string;
  device_model?: string;
  manufacturer?: string;
  battery_percentage?: number | null;
  network_type?: string;
  screen_on?: boolean;
  app_running?: boolean;
  current_content_version?: string;
  last_error?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export async function sendKioskHeartbeat(
  customData?: KioskTelemetryPayload
): Promise<{ success: boolean; data?: any }> {
  try {
    const macAddress = await getDeviceMacAddress();
    const token = await getStoredKioskToken();

    // Check if location coordinates need to be recorded:
    // If not recorded yet: identify and record immediately (skips 24h check).
    // If already recorded: only check and update once every 24 hours.
    let locationToSend: DeviceCoordinates | null = null;
    try {
      const needLocation = await shouldIdentifyLocation();
      if (needLocation) {
        locationToSend = await identifyDeviceCoordinates();
      }
    } catch (locErr) {
      console.warn('[Heartbeat] Location identification notice:', locErr);
    }

    const serverUrl = await getSavedServerUrl();
    const cleanUrl = serverUrl.replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/api/kiosk/heartbeat/`;

    // Retrieve active local content version
    let currentVersion = '1';
    try {
      const storedVer = await storageGetItem(KIOSK_CONTENT_VERSION_KEY);
      if (storedVer && storedVer.trim()) currentVersion = storedVer.trim();
    } catch (e) {}

    let currentAppVersion = 'v1.0.8';
    let currentAppCode = 8;
    let currentUpdateStatus: string | undefined = undefined;
    try {
      const { updateService } = await import('./updateService');
      const vInfo = await updateService.getAppVersionInfo();
      const cleanName = vInfo.versionName.replace(/^v/i, '').trim();
      currentAppVersion = `v${cleanName}`;
      currentAppCode = vInfo.versionCode;
      currentUpdateStatus = updateService.getState();
    } catch (e) {}

    const payload: KioskTelemetryPayload = {
      mac_address: macAddress,
      device_id: macAddress,
      is_authenticated: !!token,
      app_version: currentAppVersion,
      app_version_code: currentAppCode,
      update_status: currentUpdateStatus,
      android_version: Platform.OS === 'android' ? 'Android TV / OS' : Platform.OS,
      device_model: Platform.OS === 'android' ? 'Android Kiosk Display' : 'Web Display',
      manufacturer: 'Excel Electronics',
      battery_percentage: 100,
      network_type: 'WIFI (Dynamic DHCP)',
      screen_on: true,
      app_running: true,
      current_content_version: currentVersion,
      ...(locationToSend ? { latitude: locationToSend.latitude, longitude: locationToSend.longitude } : {}),
      ...customData,
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-Device-MAC': macAddress,
      'X-Device-Id': macAddress,
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();

      // Check if server explicitly commanded terminal logout
      if (data.action === 'LOGOUT' || data.logout === true) {
        console.warn('[Heartbeat] Server commanded kiosk logout.');
        await logoutKioskDevice();
        notifyKioskAuthChange(false, 'Kiosk device was deleted or deactivated by an administrator.');
        return { success: false };
      }

      // If coordinates were submitted, record timestamp to enforce the 24-hour gap
      if (locationToSend) {
        await saveRecordedLocation(locationToSend);
      }

      // Check if backend signaled a content synchronization requirement
      const syncRequired = !!data.sync_required;
      const desiredVer = data.desired_content_version ? String(data.desired_content_version).trim() : null;
      const hasSyncCommand = Array.isArray(data.commands) && data.commands.some((c: any) => c.command === 'SYNC_CONTENT');

      if (syncRequired || hasSyncCommand || (desiredVer && desiredVer !== currentVersion)) {
        const targetV = desiredVer || String(Number(currentVersion || '1') + 1);
        console.log(`[Heartbeat] Server requested sync: Target v${targetV}, Current v${currentVersion}`);
        import('./syncService').then(({ syncService }) => {
          syncService.performFullContentSync(targetV).catch((syncErr) => {
            console.error('[Heartbeat] Content sync execution error:', syncErr);
          });
        });
      }

      // Check if backend signaled an App Update command
      const hasUpdateCheck = Array.isArray(data.commands) && data.commands.some((c: any) => c.command === 'CHECK_APP_UPDATE');
      const hasForceUpdate = Array.isArray(data.commands) && data.commands.some((c: any) => c.command === 'FORCE_APP_UPDATE');

      if (hasUpdateCheck || hasForceUpdate) {
        console.log(`[Heartbeat] Server requested remote app update check (force: ${hasForceUpdate})`);
        import('./updateService').then(({ updateService }) => {
          updateService.checkForUpdate(true).catch((upErr) => {
            console.error('[Heartbeat] App update check error:', upErr);
          });
        });
      }

      return { success: true, data };

    } else {
      // If server returned 401 Unauthorized, 403 Forbidden, or 404 Not Found (deleted or deactivated)
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        console.warn(`[Heartbeat] Server returned HTTP ${res.status}: Kiosk device was deleted or deactivated. Logging out.`);
        await logoutKioskDevice();
        notifyKioskAuthChange(false, 'Kiosk device was deleted or deactivated by an administrator.');
      }
      return { success: false };
    }
  } catch (e) {
    return { success: false };
  }
}



export function startHeartbeatRunner(intervalMs: number = 10000): void {
  stopHeartbeatRunner();
  // Fire once immediately
  sendKioskHeartbeat().catch(() => {});
  // Then periodically every 10 seconds (10,000 ms)
  heartbeatTimerId = setInterval(() => {
    sendKioskHeartbeat().catch(() => {});
  }, intervalMs);
}

export function stopHeartbeatRunner(): void {
  if (heartbeatTimerId) {
    clearInterval(heartbeatTimerId);
    heartbeatTimerId = null;
  }
}

