import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Dimensions,
  Animated,
  Linking,
  Image,
} from 'react-native';
import {
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCw,
  QrCode,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  Check,
  Maximize2,
  X,
  Smartphone,
} from 'lucide-react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { kioskColors, kioskRadii, kioskShadows } from '../theme/kioskTheme';
import { mediaCacheService } from '../services/mediaCacheService';
import { PDFJS_SCRIPT, PDFJS_WORKER_SCRIPT } from '../assets/pdfJsBundle';
import { useInactivityTimer } from './InactivityTracker';

/** Base64 chunk size streamed into the WebView per injectJavaScript call (fallback path only). */
const PDF_CHUNK_SIZE = 256 * 1024;
/** Abort a download that makes no progress for this long. */
const DOWNLOAD_STALL_TIMEOUT_MS = 30000;

const PDF_DIR = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}kiosk_pdf/` : null;
// Bump the version suffix whenever the viewer HTML changes so kiosks rewrite it.
const VIEWER_FILE = PDF_DIR ? `${PDF_DIR}pdf_viewer_v3.html` : null;

function pdfLog(...args: any[]) {
  console.log('[InAppPdfViewer]', ...args);
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out +=
      B64_ALPHABET[b0 >> 2] +
      B64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)] +
      (i + 1 < bytes.length ? B64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)] : '=') +
      (i + 2 < bytes.length ? B64_ALPHABET[b2 & 63] : '=');
    if (out.length >= 65536) {
      parts.push(out);
      out = '';
    }
  }
  parts.push(out);
  return parts.join('');
}

/** Stable local filename for a remote PDF (ignores S3 signature query strings). */
function pdfFileNameFor(url: string): string {
  const clean = url.split('?')[0];
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  return `doc_${Math.abs(hash).toString(36)}.pdf`;
}

let viewerFilePromise: Promise<string | null> | null = null;
/** Writes the offline PDF.js viewer page to disk once and returns its file:// path. */
function ensureViewerFile(): Promise<string | null> {
  if (!PDF_DIR || !VIEWER_FILE) return Promise.resolve(null);
  if (!viewerFilePromise) {
    viewerFilePromise = (async () => {
      await FileSystem.makeDirectoryAsync(PDF_DIR, { intermediates: true }).catch(() => {});
      const info = await FileSystem.getInfoAsync(VIEWER_FILE);
      if (!info.exists || !(info as any).size) {
        await FileSystem.writeAsStringAsync(VIEWER_FILE, getPdfViewerHtml());
        pdfLog('viewer page written to disk');
      }
      return VIEWER_FILE;
    })().catch((e) => {
      console.warn('[InAppPdfViewer] could not write viewer page:', e);
      viewerFilePromise = null;
      return null;
    });
  }
  return viewerFilePromise;
}

/**
 * Returns a local file:// copy of the PDF: the sync cache if present, else our PDF cache,
 * else downloads it (with progress and a stall timeout) into our PDF cache.
 */
async function resolveLocalPdf(
  pdfUrl: string,
  onProgress: (percent: number | null) => void,
  isCancelled: () => boolean
): Promise<string> {
  if (pdfUrl.startsWith('file://')) return pdfUrl;

  const synced = mediaCacheService.resolveCachedImageUri(pdfUrl);
  if (synced.startsWith('file://')) {
    const info = await FileSystem.getInfoAsync(synced).catch(() => null);
    if (info && info.exists && (info as any).size > 0) return synced;
  }
  if (!PDF_DIR) throw new Error('No local storage available');

  await FileSystem.makeDirectoryAsync(PDF_DIR, { intermediates: true }).catch(() => {});
  const target = `${PDF_DIR}${pdfFileNameFor(pdfUrl)}`;
  const existing = await FileSystem.getInfoAsync(target).catch(() => null);
  if (existing && existing.exists && (existing as any).size > 0) return target;

  const part = `${target}.part`;
  let lastProgressAt = Date.now();
  const download = FileSystem.createDownloadResumable(pdfUrl, part, {}, (p) => {
    lastProgressAt = Date.now();
    onProgress(
      p.totalBytesExpectedToWrite > 0
        ? Math.min(100, Math.round((100 * p.totalBytesWritten) / p.totalBytesExpectedToWrite))
        : null
    );
  });

  let stallTimer: ReturnType<typeof setInterval> | null = null;
  const stalled = new Promise<never>((_, reject) => {
    stallTimer = setInterval(() => {
      if (isCancelled()) {
        download.cancelAsync().catch(() => {});
        reject(new Error('cancelled'));
      } else if (Date.now() - lastProgressAt > DOWNLOAD_STALL_TIMEOUT_MS) {
        download.cancelAsync().catch(() => {});
        reject(new Error('Download stalled - check the network connection'));
      }
    }, 1000);
  });

  try {
    const res = await Promise.race([download.downloadAsync(), stalled]);
    if (!res || (typeof res.status === 'number' && res.status >= 400)) {
      throw new Error(`Server returned HTTP ${res ? res.status : '?'}`);
    }
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    await FileSystem.moveAsync({ from: part, to: target });
    return target;
  } catch (e) {
    await FileSystem.deleteAsync(part, { idempotent: true }).catch(() => {});
    throw e;
  } finally {
    if (stallTimer) clearInterval(stallTimer);
  }
}

/** Fallback: PDF bytes as base64 (used only if the WebView cannot read the local file). */
async function loadPdfAsBase64(localUri: string, pdfUrl: string): Promise<string> {
  if (localUri.startsWith('file://')) {
    try {
      return await FileSystem.readAsStringAsync(localUri, { encoding: 'base64' as any });
    } catch (e) {
      console.warn('[InAppPdfViewer] local read failed, fetching remotely:', e);
    }
  }
  const res = await fetch(pdfUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return arrayBufferToBase64(await res.arrayBuffer());
}

let cachedPdfViewerHtml: string | null = null;
/**
 * Offline PDF viewer page with PDF.js inlined (built once).
 * Modes: `#file=<file:// url>` loads a local file directly; otherwise bytes are streamed in.
 * Pages render lazily near the viewport and are released when far away, so long brochures
 * never exhaust TV WebView memory. Touch/scroll activity is reported to keep the kiosk awake.
 */
function getPdfViewerHtml(): string {
  if (cachedPdfViewerHtml) return cachedPdfViewerHtml;
  const workerLiteral = JSON.stringify(PDFJS_WORKER_SCRIPT).replace(/<\//g, '<\\/');
  cachedPdfViewerHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #E9ECF2; }
  body { font-family: -apple-system, Roboto, 'Segoe UI', sans-serif; overflow-x: hidden; }
  #container { display: flex; flex-direction: column; align-items: center; width: 100%; padding: 16px 12px 32px; }
  .page-card { width: 100%; max-width: 1100px; margin-bottom: 16px; background: #FFF;
    box-shadow: 0 4px 18px rgba(2, 22, 99, 0.16); border-radius: 4px; overflow: hidden; }
  canvas { display: block; width: 100%; height: auto; }
</style>
<script>${PDFJS_SCRIPT}</script>
</head>
<body>
<div id="container"></div>
<script>
(function () {
  function post(o) { try { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
  window.onerror = function (m) { post({ type: 'LOG', message: 'onerror: ' + m }); };

  // Report touch / scroll activity (throttled) so the kiosk screensaver does not interrupt reading.
  var lastActivity = 0;
  function activity() { var t = Date.now(); if (t - lastActivity > 2000) { lastActivity = t; post({ type: 'ACTIVITY' }); } }
  ['touchstart', 'touchmove', 'wheel', 'mousedown'].forEach(function (ev) { document.addEventListener(ev, activity, { passive: true, capture: true }); });
  window.addEventListener('scroll', activity, { passive: true });

  try {
    var workerBlob = new Blob([${workerLiteral}], { type: 'application/javascript' });
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(workerBlob);
  } catch (e) { post({ type: 'LOG', message: 'worker setup failed: ' + e }); }

  var container = document.getElementById('container');
  var pdfDoc = null, cards = [], rendered = {}, queue = [], busy = false;

  function cssWidth() { return Math.min((container.clientWidth || window.innerWidth) - 24, 1100); }

  var observer = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var n = +e.target.getAttribute('data-page');
      if (e.isIntersecting) enqueue(n); else release(n);
    });
  }, { rootMargin: '1500px 0px' }) : null;

  function enqueue(n) { if (!rendered[n] && queue.indexOf(n) < 0) { queue.push(n); pump(); } }
  function release(n) {
    var card = cards[n];
    if (!rendered[n] || !card) return;
    card.style.height = card.offsetHeight + 'px';
    card.innerHTML = '';
    delete rendered[n];
  }

  function pump() {
    if (busy || !queue.length || !pdfDoc) return;
    busy = true;
    var n = queue.shift();
    var card = cards[n];
    pdfDoc.getPage(n).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var px = Math.min(cssWidth() * dpr, 1800);
      var vp = page.getViewport({ scale: px / base.width });
      var canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise.then(function () {
        card.innerHTML = '';
        card.appendChild(canvas);
        card.style.height = 'auto';
        rendered[n] = true;
        page.cleanup();
        if (n === 1) post({ type: 'LOADED', pages: pdfDoc.numPages });
      });
    }).catch(function (e) {
      if (n === 1) post({ type: 'ERROR', message: 'render: ' + e });
    }).then(function () { busy = false; pump(); });
  }

  function openDoc(src) {
    post({ type: 'STAGE', stage: 'parsing' });
    var params = { isEvalSupported: false, disableRange: true, disableStream: true, disableAutoFetch: true };
    for (var k in src) params[k] = src[k];
    pdfjsLib.getDocument(params).promise.then(function (pdf) {
      pdfDoc = pdf;
      return pdf.getPage(1);
    }).then(function (first) {
      var vp = first.getViewport({ scale: 1 });
      var h = cssWidth() * (vp.height / vp.width);
      container.innerHTML = '';
      cards = [];
      for (var n = 1; n <= pdfDoc.numPages; n++) {
        var card = document.createElement('div');
        card.className = 'page-card';
        card.setAttribute('data-page', n);
        card.style.height = h + 'px';
        container.appendChild(card);
        cards[n] = card;
        if (observer) observer.observe(card);
      }
      enqueue(1);
      if (!observer) { for (var m = 2; m <= pdfDoc.numPages; m++) enqueue(m); }
    }).catch(function (e) { post({ type: 'ERROR', message: 'open: ' + (e && e.message ? e.message : e) }); });
  }

  // Byte-stream fallback API (used by the app when direct file access is unavailable)
  var chunks = [];
  window.__pdfBegin = function () { chunks = []; };
  window.__pdfChunk = function (c) { chunks.push(c); };
  window.__pdfDone = function () {
    try {
      var raw = atob(chunks.join(''));
      chunks = [];
      var bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      openDoc({ data: bytes });
    } catch (e) { post({ type: 'ERROR', message: 'decode: ' + e }); }
  };

  var m = /[#&]file=([^&]+)/.exec(location.hash || '');
  if (m) {
    openDoc({ url: decodeURIComponent(m[1]) });
    post({ type: 'READY', mode: 'file' });
  } else {
    post({ type: 'READY', mode: 'bytes' });
  }
})();
</script>
</body>
</html>`;
  return cachedPdfViewerHtml;
}

// Conditionally require react-native-webview safely for web and native
let NativeWebView: any = null;
if (Platform.OS !== 'web') {
  try {
    NativeWebView = require('react-native-webview').WebView;
  } catch (e) {
    console.warn('[InAppPdfViewer] react-native-webview not available:', e);
  }
}

export interface InAppPdfViewerProps {
  pdfUrl: string;
  title?: string;
  subtitle?: string;
  scaleFont?: (size: number, min?: number) => number;
  scaleSpacing?: (size: number) => number;
}

export const InAppPdfViewer: React.FC<InAppPdfViewerProps> = ({
  pdfUrl,
  title = 'Technical Document',
  subtitle,
  scaleFont = (s) => s,
  scaleSpacing = (s) => s,
}) => {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(100); // 75%, 100%, 125%, 150%, 175%, 200%
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);
  const [viewerKey, setViewerKey] = useState(0); // For forced reloads

  const webViewRef = useRef<any>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setIsLoading(true);
    setLoadError(false);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 350,
      useNativeDriver: true,
    }).start();
  }, [pdfUrl, viewerKey]);

  // Handle Zoom change by injecting CSS zoom into WebView
  const handleZoomIn = () => {
    const nextZoom = Math.min(zoomLevel + 25, 200);
    setZoomLevel(nextZoom);
    injectZoom(nextZoom);
  };

  const handleZoomOut = () => {
    const nextZoom = Math.max(zoomLevel - 25, 75);
    setZoomLevel(nextZoom);
    injectZoom(nextZoom);
  };

  const handleResetZoom = () => {
    setZoomLevel(100);
    injectZoom(100);
  };

  const injectZoom = (zoomPct: number) => {
    const script = `
      try {
        document.body.style.zoom = '${zoomPct}%';
        document.body.style.transformOrigin = '0 0';
      } catch (e) {}
      true;
    `;
    if (webViewRef.current) {
      if (Platform.OS === 'web') {
        try {
          const iframe = webViewRef.current as HTMLIFrameElement;
          if (iframe && iframe.contentWindow) {
            iframe.contentWindow.document.body.style.zoom = `${zoomPct}%`;
          }
        } catch (e) {}
      } else {
        webViewRef.current.injectJavaScript(script);
      }
    }
  };

  const handleReload = () => {
    setIsLoading(true);
    setLoadError(false);
    setViewerKey((k) => k + 1);
  };

  const handleOpenExternal = () => {
    if (pdfUrl) {
      Linking.openURL(pdfUrl).catch(() => {});
    }
  };

  // QR code URL for kiosk visitors to download directly to smartphone
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=12&data=${encodeURIComponent(
    pdfUrl || 'https://excel.byteboot.in'
  )}`;

  // ── Native PDF pipeline ──
  // 1. Download the PDF once to local disk (progress + stall timeout; instant on repeat).
  // 2. Load the offline PDF.js page from disk and let it read the local PDF directly.
  // 3. Fallback: stream the bytes into the page if direct file access is unavailable.
  const { resetTimer } = useInactivityTimer();
  const [stage, setStage] = useState<'preparing' | 'downloading' | 'rendering'>('preparing');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [webSource, setWebSource] = useState<any>(null);
  const localPdfRef = useRef<string | null>(null);
  const modeRef = useRef<'file' | 'bytes'>('file');
  const bytesSentRef = useRef(false);

  const failWith = (message: string) => {
    console.warn('[InAppPdfViewer] failed:', message);
    setErrorDetail(message);
    setIsLoading(false);
    setLoadError(true);
  };

  useEffect(() => {
    if (Platform.OS === 'web' || !pdfUrl) return;
    let cancelled = false;
    const started = Date.now();
    setWebSource(null);
    setStage('preparing');
    setDownloadPercent(null);
    setErrorDetail(null);
    localPdfRef.current = null;
    bytesSentRef.current = false;
    modeRef.current = 'file';

    (async () => {
      try {
        const [viewerPath, localPdf] = await Promise.all([
          ensureViewerFile(),
          resolveLocalPdf(
            pdfUrl,
            (pct) => {
              if (!cancelled) {
                setStage('downloading');
                setDownloadPercent(pct);
              }
            },
            () => cancelled
          ),
        ]);
        if (cancelled) return;
        localPdfRef.current = localPdf;
        pdfLog('local pdf ready in', Date.now() - started, 'ms:', localPdf);
        setStage('rendering');
        if (viewerPath) {
          modeRef.current = 'file';
          setWebSource({ uri: `${viewerPath}#file=${encodeURIComponent(localPdf)}` });
        } else {
          modeRef.current = 'bytes';
          setWebSource({ html: getPdfViewerHtml(), baseUrl: 'https://localhost' });
        }
      } catch (e: any) {
        if (!cancelled) failWith(e?.message || String(e));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfUrl, viewerKey]);

  // Keep the kiosk awake while a document is downloading / rendering.
  useEffect(() => {
    if (!isLoading || loadError) return;
    resetTimer();
    const t = setInterval(() => resetTimer(), 10000);
    return () => clearInterval(t);
  }, [isLoading, loadError, resetTimer]);

  const sendBytesToWebView = async () => {
    if (bytesSentRef.current || !webViewRef.current) return;
    bytesSentRef.current = true;
    try {
      const b64 = await loadPdfAsBase64(localPdfRef.current || pdfUrl, pdfUrl);
      const wv = webViewRef.current;
      if (!wv) return;
      wv.injectJavaScript('window.__pdfBegin && window.__pdfBegin(); true;');
      for (let i = 0; i < b64.length; i += PDF_CHUNK_SIZE) {
        wv.injectJavaScript(`window.__pdfChunk(${JSON.stringify(b64.slice(i, i + PDF_CHUNK_SIZE))}); true;`);
      }
      wv.injectJavaScript('window.__pdfDone(); true;');
    } catch (e: any) {
      failWith(e?.message || String(e));
    }
  };

  const handleWebViewMessage = (event: any) => {
    let data: any;
    try {
      data = JSON.parse(event.nativeEvent.data);
    } catch (e) {
      return;
    }
    switch (data.type) {
      case 'READY':
        pdfLog('viewer ready, mode =', data.mode);
        if (data.mode === 'bytes') sendBytesToWebView();
        break;
      case 'LOADED':
        pdfLog('first page rendered; pages =', data.pages);
        setIsLoading(false);
        if (zoomLevel !== 100) injectZoom(zoomLevel);
        break;
      case 'ACTIVITY':
        resetTimer();
        break;
      case 'STAGE':
      case 'LOG':
        pdfLog('webview:', data.stage || data.message);
        break;
      case 'ERROR':
        if (modeRef.current === 'file') {
          // Direct file access failed on this WebView: fall back to streaming the bytes in.
          console.warn('[InAppPdfViewer] file mode failed, switching to byte stream:', data.message);
          modeRef.current = 'bytes';
          bytesSentRef.current = false;
          setWebSource({ html: getPdfViewerHtml(), baseUrl: 'https://localhost' });
        } else {
          failWith(data.message || 'Render error');
        }
        break;
    }
  };

  // Web build: the browser renders PDFs natively inside an iframe.
  const resolvedViewerUrl = pdfUrl;

  return (
    <View style={styles.container}>
      {/* Top Document Toolbar */}
      <View style={styles.toolbar}>
        <View style={styles.docMetaBox}>
          <View style={styles.titleWrapper}>
            <Text numberOfLines={1} style={[styles.docTitleText, { fontSize: scaleFont(14) }]}>
              {title}
            </Text>
            {subtitle ? (
              <Text numberOfLines={1} style={[styles.docSubtitleText, { fontSize: scaleFont(11.5) }]}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Action Controls: Zoom Controls, Reload, QR Code */}
        <View style={styles.actionsCluster}>
          {/* Zoom In & Out */}
          <View style={styles.zoomControlGroup}>
            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={handleZoomOut}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <ZoomOut size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.zoomLevelBtn}
              onPress={handleResetZoom}
              activeOpacity={0.8}
            >
              <Text style={[styles.zoomLevelText, { fontSize: scaleFont(11.5) }]}>
                {zoomLevel}%
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={handleZoomIn}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <ZoomIn size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          {/* Refresh/Reload Button */}
          <TouchableOpacity
            style={styles.iconActionBtn}
            onPress={handleReload}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <RefreshCw size={scaleFont(14)} color="#94A3B8" strokeWidth={2.2} />
          </TouchableOpacity>

          {/* Scan to Phone / QR Code Action */}
          <TouchableOpacity
            style={styles.qrActionBtn}
            onPress={() => setShowQrModal(true)}
            activeOpacity={0.85}
          >
            <Smartphone size={scaleFont(13)} color="#FFFFFF" strokeWidth={2.4} />
            <Text style={[styles.qrActionText, { fontSize: scaleFont(12) }]}>
              Send to Phone
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main WebView Content Area */}
      <View style={styles.webviewWrapper}>
        {/* Loading Indicator */}
        {isLoading && !loadError && (
          <View style={styles.loadingOverlay}>
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#002581" />
              <Text style={[styles.loadingTitle, { fontSize: scaleFont(14) }]}>
                {stage === 'downloading'
                  ? `Downloading Document${downloadPercent !== null ? `  ${downloadPercent}%` : '...'}`
                  : stage === 'rendering'
                  ? 'Opening Document...'
                  : 'Preparing Document...'}
              </Text>
              <Text style={[styles.loadingSub, { fontSize: scaleFont(11.5) }]}>
                {stage === 'downloading'
                  ? 'Saved on this kiosk after the first view for instant access'
                  : 'Rendering high-resolution technical pages'}
              </Text>
            </View>
          </View>
        )}

        {/* Error State */}
        {loadError && (
          <View style={styles.errorOverlay}>
            <View style={styles.errorCard}>
              <AlertTriangle size={scaleFont(38)} color="#F59E0B" strokeWidth={2} />
              <Text style={[styles.errorTitle, { fontSize: scaleFont(16) }]}>
                Document Preview Unavailable
              </Text>
              <Text style={[styles.errorSub, { fontSize: scaleFont(12.5) }]}>
                The PDF could not be loaded directly on screen. You can scan the QR code to open it on your smartphone or retry.
              </Text>
              {errorDetail ? (
                <Text style={[styles.errorSub, { fontSize: scaleFont(11), opacity: 0.7, marginTop: 4 }]}>
                  Reason: {errorDetail}
                </Text>
              ) : null}

              <View style={styles.errorActionsRow}>
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={handleReload}
                  activeOpacity={0.85}
                >
                  <RefreshCw size={scaleFont(14)} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={[styles.retryBtnText, { fontSize: scaleFont(13) }]}>Retry</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.errorQrBtn}
                  onPress={() => setShowQrModal(true)}
                  activeOpacity={0.85}
                >
                  <QrCode size={scaleFont(14)} color="#002581" strokeWidth={2.2} />
                  <Text style={[styles.errorQrBtnText, { fontSize: scaleFont(13) }]}>Scan QR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.openExternalBtn}
                  onPress={handleOpenExternal}
                  activeOpacity={0.85}
                >
                  <ExternalLink size={scaleFont(14)} color="#64748B" strokeWidth={2.2} />
                  <Text style={[styles.openExternalBtnText, { fontSize: scaleFont(13) }]}>Open Link</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* WebView Execution */}
        {Platform.OS === 'web' ? (
          <iframe
            ref={webViewRef}
            src={resolvedViewerUrl}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              backgroundColor: '#FFFFFF',
            }}
            title={title}
            onLoad={() => setIsLoading(false)}
            onError={() => {
              setIsLoading(false);
              setLoadError(true);
            }}
          />
        ) : NativeWebView ? (
          webSource ? (
            <NativeWebView
              key={`${pdfUrl}-${viewerKey}-${webSource.uri ? 'file' : 'bytes'}`}
              ref={webViewRef}
              source={webSource}
              style={styles.nativeWebView}
              originWhitelist={['*']}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              allowFileAccess={true}
              allowFileAccessFromFileURLs={true}
              allowUniversalAccessFromFileURLs={true}
              mixedContentMode="always"
              startInLoadingState={false}
              cacheEnabled={true}
              setSupportMultipleWindows={false}
              onMessage={handleWebViewMessage}
              onError={(e: any) => {
                console.warn('[InAppPdfViewer] Native WebView error:', e?.nativeEvent);
                if (modeRef.current === 'file') {
                  modeRef.current = 'bytes';
                  bytesSentRef.current = false;
                  setWebSource({ html: getPdfViewerHtml(), baseUrl: 'https://localhost' });
                } else {
                  failWith(e?.nativeEvent?.description || 'WebView error');
                }
              }}
            />
          ) : null
        ) : (
          <View style={styles.unsupportedContainer}>
            <Text style={{ color: '#FFFFFF' }}>WebView not available</Text>
          </View>
        )}
      </View>

      {/* QR Code Modal for Kiosk Visitor Phone Download */}
      {showQrModal && (
        <View style={styles.qrModalBackdrop}>
          <View style={styles.qrModalBox}>
            <View style={styles.qrModalHeader}>
              <View style={styles.qrModalTitleRow}>
                <Smartphone size={scaleFont(18)} color="#002581" strokeWidth={2.4} />
                <Text style={[styles.qrModalTitle, { fontSize: scaleFont(16) }]}>
                  Download Document to Phone
                </Text>
              </View>
              <TouchableOpacity
                style={styles.qrModalCloseBtn}
                onPress={() => setShowQrModal(false)}
                activeOpacity={0.8}
              >
                <X size={scaleFont(18)} color="#64748B" strokeWidth={2.4} />
              </TouchableOpacity>
            </View>

            <View style={styles.qrModalBody}>
              <View style={styles.qrFrame}>
                <Image
                  source={{ uri: qrCodeUrl }}
                  style={styles.qrImage}
                  resizeMode="contain"
                />
              </View>

              <Text style={[styles.qrHeadline, { fontSize: scaleFont(14) }]}>
                Point Camera to Open PDF
              </Text>
              <Text style={[styles.qrInstruction, { fontSize: scaleFont(12) }]}>
                Scan this QR code with any smartphone camera or QR reader to view and save this official Excel Earthing engineering specification.
              </Text>

              <TouchableOpacity
                style={styles.qrDismissBtn}
                onPress={() => setShowQrModal(false)}
                activeOpacity={0.85}
              >
                <Text style={[styles.qrDismissBtnText, { fontSize: scaleFont(13) }]}>
                  Close
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#070A11',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
  },
  toolbar: {
    height: 58,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    zIndex: 10,
  },
  docMetaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 12,
  },
  docBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: kioskRadii.xs,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  docBadgeText: {
    color: '#10B981',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  titleWrapper: {
    flex: 1,
  },
  docTitleText: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  docSubtitleText: {
    color: '#94A3B8',
    marginTop: 2,
  },
  actionsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  zoomControlGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: kioskRadii.sm,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  zoomBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  zoomLevelBtn: {
    paddingHorizontal: 10,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  zoomLevelText: {
    color: '#E2E8F0',
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: kioskRadii.sm,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#002581',
    paddingHorizontal: 14,
    height: 36,
    borderRadius: kioskRadii.sm,
    shadowColor: '#002581',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  qrActionText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  webviewWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#1E293B',
    position: 'relative',
  },
  nativeWebView: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(7, 10, 17, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  loadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
    paddingVertical: 28,
    paddingHorizontal: 36,
    borderRadius: kioskRadii.lg,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.25)',
    gap: 12,
  },
  loadingTitle: {
    color: '#F8FAFC',
    fontWeight: '800',
  },
  loadingSub: {
    color: '#94A3B8',
    textAlign: 'center',
  },
  errorOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#070A11',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 6,
  },
  errorCard: {
    backgroundColor: '#0F172A',
    borderRadius: kioskRadii.xl,
    padding: 28,
    maxWidth: 540,
    width: '100%',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    gap: 12,
  },
  errorTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    marginTop: 4,
  },
  errorSub: {
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#002581',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: kioskRadii.md,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  errorQrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF1F8',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: kioskRadii.md,
  },
  errorQrBtnText: {
    color: '#002581',
    fontWeight: '700',
  },
  openExternalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E293B',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: kioskRadii.md,
    borderWidth: 1,
    borderColor: '#334155',
  },
  openExternalBtnText: {
    color: '#E2E8F0',
    fontWeight: '600',
  },
  unsupportedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
  },
  qrModalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99,
    padding: 20,
  },
  qrModalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.xl,
    width: '100%',
    maxWidth: 420,
    overflow: 'hidden',
    ...kioskShadows.modal,
  },
  qrModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  qrModalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qrModalTitle: {
    color: '#0F172A',
    fontWeight: '800',
  },
  qrModalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrModalBody: {
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  qrFrame: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: kioskRadii.lg,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    ...kioskShadows.card,
  },
  qrImage: {
    width: 200,
    height: 200,
  },
  qrHeadline: {
    color: '#0F172A',
    fontWeight: '800',
    marginTop: 4,
  },
  qrInstruction: {
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  qrDismissBtn: {
    width: '100%',
    backgroundColor: '#002581',
    paddingVertical: 12,
    borderRadius: kioskRadii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  qrDismissBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});
