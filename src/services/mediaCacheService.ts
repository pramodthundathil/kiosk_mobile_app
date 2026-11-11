import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { storageGetItem, storageSetItem } from '../utils/storage';
import { DEFAULT_OFFLINE_3D_MODEL_BASE64 } from '../assets/offline3DModel';

const MEDIA_CACHE_DIR_NAME = 'kiosk_offline_media/';
const MEDIA_CACHE_MAP_KEY = '@kiosk_media_offline_cache_map';

// In-memory cache map: remoteUrl -> localFileUri
let memoryCacheMap: Record<string, string> = {};
let isInitialized = false;

/**
 * Returns the local directory path dedicated to offline kiosk media.
 */
function getMediaDirectory(): string | null {
  if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
    return null;
  }
  return `${FileSystem.documentDirectory}${MEDIA_CACHE_DIR_NAME}`;
}

/**
 * Normalizes a URL or path to a stable path without protocol/host/port.
 * e.g. "http://192.168.1.10:8000/media/screensavers/abc.jpg" -> "/media/screensavers/abc.jpg"
 */
function getNormalizedPath(url: string): string {
  if (!url) return '';
  const clean = url.split('?')[0];
  const match = clean.match(/^https?:\/\/[^\/]+(\/.*)$/);
  if (match && match[1]) {
    return match[1];
  }
  return clean.startsWith('/') ? clean : `/${clean}`;
}

/**
 * Computes a deterministic safe local filename for a given URL.
 * Strips query parameters (such as AWS S3 presigned tokens/timestamps) and normalizes host/protocol
 * so the cache key is stable across offline reboots, dynamic IP changes, or server shifts.
 */
function getFilenameForUrl(url: string): string {
  if (!url) return 'media.jpg';

  const cleanUrl = url.split('?')[0];
  let ext = '.jpg';
  try {
    const match = cleanUrl.match(/\.([a-z0-9]{2,6})$/i);
    if (match) {
      ext = `.${match[1].toLowerCase()}`;
    }
  } catch {}

  const normalizedPath = getNormalizedPath(cleanUrl);

  let hash = 0;
  for (let i = 0; i < normalizedPath.length; i++) {
    hash = (hash << 5) - hash + normalizedPath.charCodeAt(i);
    hash |= 0;
  }
  const safeHash = Math.abs(hash).toString(36);
  const slug =
    normalizedPath
      .split('/')
      .pop()
      ?.replace(/\.[^/.]+$/, '') // remove extension before sanitizing
      ?.replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(-20) || 'media';

  return `${safeHash}_${slug}${ext}`;
}

class MediaCacheService {
  private diskFilenamesSet = new Set<string>();
  private cacheListeners: Set<(remoteUrl: string, localUri: string) => void> = new Set();
  private inFlightDownloads = new Map<string, Promise<string>>();

  /**
   * Subscribe to notifications whenever a remote media asset finishes downloading to local disk.
   */
  onMediaCached(listener: (remoteUrl: string, localUri: string) => void): () => void {
    this.cacheListeners.add(listener);
    return () => {
      this.cacheListeners.delete(listener);
    };
  }

  private notifyCacheListeners(remoteUrl: string, localUri: string) {
    this.cacheListeners.forEach((fn) => {
      try {
        fn(remoteUrl, localUri);
      } catch (e) {
        console.warn('[MediaCacheService] Listener error:', e);
      }
    });
  }

  /**
   * Initializes the media cache directory and loads persisted cache mapping into memory.
   */
  async initMediaCache(): Promise<void> {
    if (isInitialized) return;

    try {
      const dir = getMediaDirectory();
      if (dir) {
        const dirInfo = await FileSystem.getInfoAsync(dir);
        if (!dirInfo.exists) {
          await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        } else {
          try {
            const files = await FileSystem.readDirectoryAsync(dir);
            files.forEach((f) => this.diskFilenamesSet.add(f));
          } catch {}
        }

        // Pre-seed offline 3D model (copper bonded earth rod) into persistent disk storage
        const bundledModelPath = `${dir}copper-bonded-earth-rod_JPxKz56.glb`;
        try {
          const bundledModelInfo = await FileSystem.getInfoAsync(bundledModelPath);
          if (!bundledModelInfo.exists) {
            await FileSystem.writeAsStringAsync(
              bundledModelPath,
              DEFAULT_OFFLINE_3D_MODEL_BASE64,
              { encoding: FileSystem.EncodingType.Base64 }
            );
          }
          this.diskFilenamesSet.add('copper-bonded-earth-rod_JPxKz56.glb');
        } catch (e) {}

        const s3ModelUrl = 'https://s3.ap-south-1.amazonaws.com/excelearthing-437377029279-ap-south-1-an/media/media_assets/copper-bonded-earth-rod_JPxKz56.glb';
        if (!memoryCacheMap[s3ModelUrl]) {
          memoryCacheMap[s3ModelUrl] = bundledModelPath;
        }
      }

      const storedMap = await storageGetItem(MEDIA_CACHE_MAP_KEY);
      if (storedMap) {
        memoryCacheMap = { ...memoryCacheMap, ...JSON.parse(storedMap) };
      }
      isInitialized = true;
    } catch (e) {
      console.warn('[MediaCacheService] Init notice:', e);
      isInitialized = true;
    }
  }

  /**
   * Synchronously resolves a media URL to its local offline cached file:// URI if available.
   * If not cached or on web, returns the original URL.
   */
  resolveCachedImageUri(url?: string | null): string {
    if (!url) return '';
    if (url.startsWith('file://') || url.startsWith('data:') || url.startsWith('content://')) {
      return url;
    }

    const cleanUrl = url.split('?')[0];
    const normPath = getNormalizedPath(cleanUrl);

    // 1. Check exact URL, clean URL, and normalized relative path in memory map
    if (memoryCacheMap[url]) return memoryCacheMap[url];
    if (memoryCacheMap[cleanUrl]) return memoryCacheMap[cleanUrl];
    if (normPath && memoryCacheMap[normPath]) return memoryCacheMap[normPath];

    // 2. Check alternate protocol (http vs https)
    const altUrl = url.startsWith('https://')
      ? url.replace('https://', 'http://')
      : url.startsWith('http://')
      ? url.replace('http://', 'https://')
      : null;
    if (altUrl) {
      if (memoryCacheMap[altUrl]) return memoryCacheMap[altUrl];
      const altClean = altUrl.split('?')[0];
      if (memoryCacheMap[altClean]) return memoryCacheMap[altClean];
    }

    // 3. Check by deterministic safe filename on local disk
    const dir = getMediaDirectory();
    if (dir) {
      const filename = getFilenameForUrl(url);
      if (this.diskFilenamesSet.has(filename)) {
        const localPath = `${dir}${filename}`;
        memoryCacheMap[url] = localPath;
        memoryCacheMap[cleanUrl] = localPath;
        if (normPath) memoryCacheMap[normPath] = localPath;
        return localPath;
      }
    }

    return url;
  }

  /**
   * Returns true if the media asset is guaranteed to exist as a local file:// on device storage.
   */
  isLocallyCached(url?: string | null): boolean {
    if (!url) return false;
    if (url.startsWith('file://')) return true;
    const resolved = this.resolveCachedImageUri(url);
    return Boolean(resolved && resolved.startsWith('file://'));
  }

  /**
   * Downloads a single remote media URL to local device disk storage and updates cache map.
   * Returns the local file:// URI on success or already cached, or original URL on failure.
   */
  async cacheImage(url: string): Promise<string> {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('file://') || url.startsWith('data:') || url.startsWith('content://')) {
      return url;
    }

    await this.initMediaCache();
    const dir = getMediaDirectory();
    if (!dir) return url;

    const cleanUrl = url.split('?')[0];
    const normPath = getNormalizedPath(cleanUrl);

    // Check if already in map and file actually exists on disk
    const existingLocalUri = memoryCacheMap[url] || memoryCacheMap[cleanUrl] || (normPath ? memoryCacheMap[normPath] : null);
    if (existingLocalUri) {
      try {
        const fileInfo = await FileSystem.getInfoAsync(existingLocalUri);
        if (fileInfo.exists && (fileInfo as any).size > 0) {
          memoryCacheMap[url] = existingLocalUri;
          memoryCacheMap[cleanUrl] = existingLocalUri;
          if (normPath) memoryCacheMap[normPath] = existingLocalUri;
          return existingLocalUri;
        }
      } catch {}
    }

    const filename = getFilenameForUrl(url);
    const targetFileUri = `${dir}${filename}`;

    const existingFlight = this.inFlightDownloads.get(filename);
    if (existingFlight) {
      return existingFlight;
    }

    const downloadPromise = (async (): Promise<string> => {
      const tempPartUri = `${targetFileUri}.part`;
      try {
        // Check if file is already on disk (e.g. from previous app run)
        const checkInfo = await FileSystem.getInfoAsync(targetFileUri);
        if (checkInfo.exists && (checkInfo as any).size > 0) {
          this.diskFilenamesSet.add(filename);
          memoryCacheMap[url] = targetFileUri;
          memoryCacheMap[cleanUrl] = targetFileUri;
          if (normPath) memoryCacheMap[normPath] = targetFileUri;
          this.saveCacheMapDebounced();
          this.notifyCacheListeners(url, targetFileUri);
          return targetFileUri;
        }

        // Download atomically to temp path before moving into final persistent file
        const downloadRes = await FileSystem.downloadAsync(url, tempPartUri);
        if (downloadRes && downloadRes.status === 200) {
          await FileSystem.deleteAsync(targetFileUri, { idempotent: true }).catch(() => {});
          await FileSystem.moveAsync({ from: tempPartUri, to: targetFileUri });
          this.diskFilenamesSet.add(filename);
          memoryCacheMap[url] = targetFileUri;
          memoryCacheMap[cleanUrl] = targetFileUri;
          if (normPath) memoryCacheMap[normPath] = targetFileUri;
          this.saveCacheMapDebounced();
          this.notifyCacheListeners(url, targetFileUri);
          return targetFileUri;
        } else {
          await FileSystem.deleteAsync(tempPartUri, { idempotent: true }).catch(() => {});
          return url;
        }
      } catch (err) {
        await FileSystem.deleteAsync(tempPartUri, { idempotent: true }).catch(() => {});
        // Network failure or offline
        return existingLocalUri || url;
      } finally {
        this.inFlightDownloads.delete(filename);
      }
    })();

    this.inFlightDownloads.set(filename, downloadPromise);
    return downloadPromise;
  }

  /**
   * Downloads a batch of media URLs concurrently (with batching) to populate offline disk cache.
   */
  async cacheBatchImages(urls: (string | undefined | null)[], concurrency = 4): Promise<Record<string, string>> {
    await this.initMediaCache();

    const validUrls = Array.from(
      new Set(
        urls.filter(
          (u): u is string =>
            !!u &&
            typeof u === 'string' &&
            u.startsWith('http')
        )
      )
    );

    if (validUrls.length === 0) return memoryCacheMap;

    console.log(`[MediaCacheService] Caching ${validUrls.length} media assets to local disk storage...`);

    // Process in batches to prevent network and I/O saturation on low-end kiosks/TV boxes
    for (let i = 0; i < validUrls.length; i += concurrency) {
      const chunk = validUrls.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (u) => {
          try {
            await this.cacheImage(u);
          } catch {}
        })
      );
    }

    await this.persistCacheMap();
    console.log(`[MediaCacheService] Media batch caching completed. Total cached entries: ${Object.keys(memoryCacheMap).length}`);
    return memoryCacheMap;
  }

  private saveTimeout: any = null;
  private saveCacheMapDebounced() {
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      this.persistCacheMap().catch(() => {});
    }, 1500);
  }

  private async persistCacheMap(): Promise<void> {
    try {
      await storageSetItem(MEDIA_CACHE_MAP_KEY, JSON.stringify(memoryCacheMap));
    } catch (e) {
      console.warn('[MediaCacheService] Failed persisting cache map:', e);
    }
  }

  /**
   * Returns a copy of current memory cache map.
   */
  getCacheMap(): Record<string, string> {
    return { ...memoryCacheMap };
  }
}

export const mediaCacheService = new MediaCacheService();
