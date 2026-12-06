import { extractAlphaContours } from '../engine/pngContourTracer.js';

/**
 * Browser-only PNG/Image Upload Processor:
 * Resizes oversized uploads while preserving alpha transparency, exports an optimized
 * transparent DataURL (WebP with PNG fallback), and traces die-cut 3D alpha contours.
 */

const TRACE_MAX_EDGE_PX = 900;

function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if (typeof url === 'string' && !url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้ กรุณาลองไฟล์ PNG อื่น'));
    img.src = url;
  });
}

function encodeTransparentDataUrl(canvas) {
  try {
    const webp = canvas.toDataURL('image/webp', 0.92);
    if (webp && webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fall back to PNG below
  }
  return canvas.toDataURL('image/png');
}

/**
 * Processes an uploaded transparent PNG/image File for use on a 3D die-cut board.
 *
 * @param {File|Blob} file
 * @param {{ maxEdgePx?: number, alphaThreshold?: number }} [options]
 * @returns {Promise<{
 *   dataUrl: string,
 *   pixelWidth: number,
 *   pixelHeight: number,
 *   aspectRatio: number,
 *   outerPolygons: Array<Array<[number, number]>>,
 *   holePolygons: Array<Array<[number, number]>>,
 *   contourVersion: number,
 *   fileName: string,
 *   byteSize: number,
 * }>}
 */
export async function processUploadedPngFile(file, { maxEdgePx = 2048, alphaThreshold = 115 } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('การประมวลผลรูปภาพต้องทำงานบนเบราว์เซอร์เท่านั้น');
  }

  if (!file) {
    throw new Error('ไม่พบไฟล์รูปภาพที่อัปโหลด');
  }

  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('รองรับเฉพาะไฟล์รูปภาพเท่านั้น (แนะนำไฟล์ PNG พื้นหลังโปร่งใส)');
  }

  const objectUrl = URL.createObjectURL(file);
  let mainCanvas = null;
  let traceCanvas = null;

  try {
    const img = await loadImageFromUrl(objectUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    if (!natW || !natH) {
      throw new Error('ขนาดรูปภาพไม่ถูกต้อง');
    }

    // Scale down proportionally if the longer edge exceeds maxEdgePx
    const longerEdge = Math.max(natW, natH);
    const limit = Math.max(64, Number(maxEdgePx) || 2048);
    const scale = longerEdge > limit ? limit / longerEdge : 1;
    const pixelWidth = Math.max(1, Math.round(natW * scale));
    const pixelHeight = Math.max(1, Math.round(natH * scale));

    mainCanvas = document.createElement('canvas');
    mainCanvas.width = pixelWidth;
    mainCanvas.height = pixelHeight;
    const mainCtx = mainCanvas.getContext('2d');
    if (!mainCtx) {
      throw new Error('เบราว์เซอร์ไม่รองรับ Canvas 2D');
    }
    mainCtx.clearRect(0, 0, pixelWidth, pixelHeight);
    mainCtx.imageSmoothingEnabled = true;
    mainCtx.imageSmoothingQuality = 'high';
    mainCtx.drawImage(img, 0, 0, pixelWidth, pixelHeight);

    const dataUrl = encodeTransparentDataUrl(mainCanvas);

    // Downsample to max TRACE_MAX_EDGE_PX for fast, smooth alpha contour extraction
    const traceScale = Math.min(1, TRACE_MAX_EDGE_PX / Math.max(pixelWidth, pixelHeight));
    const traceW = Math.max(2, Math.round(pixelWidth * traceScale));
    const traceH = Math.max(2, Math.round(pixelHeight * traceScale));

    traceCanvas = document.createElement('canvas');
    traceCanvas.width = traceW;
    traceCanvas.height = traceH;
    const traceCtx = traceCanvas.getContext('2d', { willReadFrequently: true });
    if (!traceCtx) {
      throw new Error('ไม่สามารถอ่านข้อมูลพิกเซลสำหรับไดคัทได้');
    }
    traceCtx.clearRect(0, 0, traceW, traceH);
    traceCtx.imageSmoothingEnabled = true;
    traceCtx.drawImage(mainCanvas, 0, 0, traceW, traceH);

    const imageData = traceCtx.getImageData(0, 0, traceW, traceH);
    const { outerPolygons, holePolygons } = extractAlphaContours(
      imageData.data,
      traceW,
      traceH,
      { alphaThreshold }
    );

    return {
      dataUrl,
      pixelWidth,
      pixelHeight,
      aspectRatio: pixelWidth / pixelHeight,
      outerPolygons,
      holePolygons,
      contourVersion: 3,
      fileName: file.name || 'uploaded.png',
      byteSize: Number(file.size) || 0,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    if (traceCanvas) {
      traceCanvas.width = 0;
      traceCanvas.height = 0;
    }
    if (mainCanvas) {
      mainCanvas.width = 0;
      mainCanvas.height = 0;
    }
  }
}

/**
 * Retraces alpha contours from an existing image DataURL or URL using the v3 high-resolution tracer.
 *
 * @param {string} dataUrl
 * @param {{ alphaThreshold?: number }} [options]
 * @returns {Promise<{
 *   outerPolygons: Array<Array<[number, number]>>,
 *   holePolygons: Array<Array<[number, number]>>,
 *   contourVersion: number,
 * }>}
 */
export async function retraceDataUrlContours(dataUrl, { alphaThreshold = 115 } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('การประมวลผลรูปภาพต้องทำงานบนเบราว์เซอร์เท่านั้น');
  }
  if (!dataUrl) {
    throw new Error('ไม่พบข้อมูลรูปภาพสำหรับไดคัท');
  }

  let traceCanvas = null;
  try {
    const img = await loadImageFromUrl(dataUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    if (!natW || !natH) {
      throw new Error('ขนาดรูปภาพไม่ถูกต้อง');
    }

    const traceScale = Math.min(1, TRACE_MAX_EDGE_PX / Math.max(natW, natH));
    const traceW = Math.max(2, Math.round(natW * traceScale));
    const traceH = Math.max(2, Math.round(natH * traceScale));

    traceCanvas = document.createElement('canvas');
    traceCanvas.width = traceW;
    traceCanvas.height = traceH;
    const traceCtx = traceCanvas.getContext('2d', { willReadFrequently: true });
    if (!traceCtx) {
      throw new Error('ไม่สามารถอ่านข้อมูลพิกเซลสำหรับไดคัทได้');
    }
    traceCtx.clearRect(0, 0, traceW, traceH);
    traceCtx.imageSmoothingEnabled = true;
    traceCtx.imageSmoothingQuality = 'high';
    traceCtx.drawImage(img, 0, 0, traceW, traceH);

    const imageData = traceCtx.getImageData(0, 0, traceW, traceH);
    const { outerPolygons, holePolygons } = extractAlphaContours(
      imageData.data,
      traceW,
      traceH,
      { alphaThreshold }
    );

    return {
      outerPolygons,
      holePolygons,
      contourVersion: 3,
    };
  } finally {
    if (traceCanvas) {
      traceCanvas.width = 0;
      traceCanvas.height = 0;
    }
  }
}

/**
 * Processes an uploaded image File for use as a surface texture (skips alpha contour tracing).
 *
 * @param {File|Blob} file
 * @param {{ maxEdgePx?: number }} [options]
 * @returns {Promise<{
 *   dataUrl: string,
 *   pixelWidth: number,
 *   pixelHeight: number,
 *   aspectRatio: number,
 *   fileName: string,
 *   byteSize: number,
 * }>}
 */
export async function processSurfaceTextureFile(file, { maxEdgePx = 2048 } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('การประมวลผลรูปภาพต้องทำงานบนเบราว์เซอร์เท่านั้น');
  }

  if (!file) {
    throw new Error('ไม่พบไฟล์รูปภาพที่อัปโหลด');
  }

  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('รองรับเฉพาะไฟล์รูปภาพเท่านั้น (PNG, JPG, WebP)');
  }

  const objectUrl = URL.createObjectURL(file);
  let mainCanvas = null;

  try {
    const img = await loadImageFromUrl(objectUrl);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    if (!natW || !natH) {
      throw new Error('ขนาดรูปภาพไม่ถูกต้อง');
    }

    const longerEdge = Math.max(natW, natH);
    const limit = Math.max(64, Number(maxEdgePx) || 2048);
    const scale = longerEdge > limit ? limit / longerEdge : 1;
    const pixelWidth = Math.max(1, Math.round(natW * scale));
    const pixelHeight = Math.max(1, Math.round(natH * scale));

    mainCanvas = document.createElement('canvas');
    mainCanvas.width = pixelWidth;
    mainCanvas.height = pixelHeight;
    const mainCtx = mainCanvas.getContext('2d');
    if (!mainCtx) {
      throw new Error('เบราว์เซอร์ไม่รองรับ Canvas 2D');
    }
    mainCtx.clearRect(0, 0, pixelWidth, pixelHeight);
    mainCtx.imageSmoothingEnabled = true;
    mainCtx.imageSmoothingQuality = 'high';
    mainCtx.drawImage(img, 0, 0, pixelWidth, pixelHeight);

    const dataUrl = encodeTransparentDataUrl(mainCanvas);

    return {
      dataUrl,
      pixelWidth,
      pixelHeight,
      aspectRatio: pixelWidth / pixelHeight,
      fileName: file.name || 'texture.png',
      byteSize: Number(file.size) || 0,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    if (mainCanvas) {
      mainCanvas.width = 0;
      mainCanvas.height = 0;
    }
  }
}

/**
 * Generates an opaque, color-bled canvas texture from a transparent PNG image.
 * Extends outer artwork ink colors radially across the transparent margin so opaque
 * 3D die-cut board faces never show black/white halos or alphaTest slits along curved rims.
 *
 * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} image
 * @param {string} [edgeColor='#f8fafc']
 * @returns {HTMLCanvasElement|null}
 */
export function createBledOpaqueTextureCanvas(image, edgeColor = '#f8fafc') {
  if (typeof document === 'undefined' || !image) return null;

  const rawW = image.naturalWidth || image.width || 0;
  const rawH = image.naturalHeight || image.height || 0;
  if (!rawW || !rawH) return null;

  const scale = Math.min(1, 2048 / Math.max(rawW, rawH));
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Solid base matching the board edge color
  ctx.fillStyle = edgeColor || '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  // Fast 8-direction radial edge color bleed (outer -> inner so nearest ink color dominates)
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.707, 0.707],
    [-0.707, 0.707],
    [0.707, -0.707],
    [-0.707, -0.707],
  ];
  const radii = [5, 3, 1.5];
  for (let rIdx = 0; rIdx < radii.length; rIdx += 1) {
    const r = radii[rIdx];
    for (let dIdx = 0; dIdx < dirs.length; dIdx += 1) {
      const [dx, dy] = dirs[dIdx];
      ctx.drawImage(image, dx * r, dy * r, w, h);
    }
  }

  // Draw crisp untouched original artwork cleanly centered on top
  ctx.drawImage(image, 0, 0, w, h);
  return canvas;
}
