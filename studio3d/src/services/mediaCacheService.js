import { getStudioDb } from './studioDb.js';

export const MAX_MEDIA_CACHE_BYTES = 250 * 1024 * 1024;

const RAW_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{15,}$/;
const FOLDER_ID_RE = /^[a-zA-Z0-9_-]{8,}$/;
const REQUEST_TIMEOUT_MS = 60000;
const ASSET_BATCH_SIZE = 4;

/**
 * Extracts a Google Drive file ID from a raw ID or Drive/lh3 URL.
 * Pure & Node-safe. Returns `''` when invalid.
 */
export function extractDriveFileId(input) {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  if (RAW_DRIVE_ID_RE.test(trimmed)) {
    return trimmed;
  }

  const filePathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]{15,})/);
  if (filePathMatch && filePathMatch[1]) {
    return filePathMatch[1];
  }

  const lh3Match = trimmed.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{15,})/);
  if (lh3Match && lh3Match[1]) {
    return lh3Match[1];
  }

  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  return '';
}

/**
 * Extracts a Google Drive folder ID from a raw ID or Drive folder URL.
 * Pure & Node-safe. Returns `''` when empty.
 */
export function extractDriveFolderId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) return idMatch[1];
  return raw;
}

/**
 * Validates an Apps Script Web App URL (`https://script.google.com/.../exec`)
 * or a custom HTTPS proxy/Cloudflare Worker endpoint.
 * Rejects `javascript:`, `http:`, `data:`, `blob:`, and malformed URLs.
 */
export function validateAppsScriptUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/^(javascript:|data:|blob:|file:)/i.test(trimmed)) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) return false;

  if (host === 'script.google.com') {
    return parsed.pathname.endsWith('/exec');
  }

  if (host === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    return false;
  }

  return true;
}

/**
 * Builds the canonical Google Drive display image URL for a file ID.
 */
export function buildDriveDisplayUrl(fileId) {
  const id = extractDriveFileId(fileId);
  return id ? `https://lh3.googleusercontent.com/d/${id}` : '';
}

function parseDataUrlMeta(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:([^;,]+);base64,(.*)$/s);
  if (!match) return null;
  return {
    mimeType: match[1].trim() || 'application/octet-stream',
    base64: match[2],
  };
}

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fallbackHexHash(bytes) {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    bytes.length.toString(16).padStart(8, '0')
  );
}

/**
 * Computes SHA-256 hex digest from an ArrayBuffer, Uint8Array, or Blob.
 */
export async function computeSha256Hex(arrayBuffer) {
  let buffer = arrayBuffer;
  if (typeof Blob !== 'undefined' && arrayBuffer instanceof Blob) {
    buffer = await arrayBuffer.arrayBuffer();
  } else if (ArrayBuffer.isView(arrayBuffer)) {
    buffer = arrayBuffer.buffer.slice(
      arrayBuffer.byteOffset,
      arrayBuffer.byteOffset + arrayBuffer.byteLength
    );
  }

  if (!(buffer instanceof ArrayBuffer)) {
    return '';
  }

  try {
    if (globalThis.crypto?.subtle?.digest) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      return bytesToHex(new Uint8Array(digest));
    }
  } catch {
    // Fall back to deterministic non-crypto hex hash in insecure HTTP contexts
  }

  return fallbackHexHash(new Uint8Array(buffer));
}

/**
 * Converts a Blob or File into a base64 Data URL.
 */
export async function blobToDataUrl(blob) {
  if (!blob) return '';
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้ กรุณาลองใหม่อีกครั้ง'));
      reader.readAsDataURL(blob);
    });
  }
  const ab = await blob.arrayBuffer();
  const base64 = Buffer.from(ab).toString('base64');
  const mime = blob.type || 'application/octet-stream';
  return `data:${mime};base64,${base64}`;
}

/**
 * Converts a base64 Data URL into a Blob.
 */
export function dataUrlToBlob(dataUrl) {
  const parsed = parseDataUrlMeta(dataUrl);
  if (!parsed) {
    throw new Error('รูปแบบข้อมูลไฟล์ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
  }

  if (typeof atob === 'function') {
    const binary = atob(parsed.base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: parsed.mimeType });
  }

  const buf = Buffer.from(parsed.base64, 'base64');
  return new Blob([buf], { type: parsed.mimeType });
}

function base64ToBlob(base64, mimeType = 'application/octet-stream') {
  const clean = String(base64 || '').trim();
  if (clean.startsWith('data:')) {
    return dataUrlToBlob(clean);
  }
  return dataUrlToBlob(`data:${mimeType || 'application/octet-stream'};base64,${clean}`);
}

/**
 * Enforces an LRU byte budget on cached media blobs by removing oldest-used rows first.
 */
export async function enforceLruCacheBudget(maxBytes = MAX_MEDIA_CACHE_BYTES) {
  const db = getStudioDb();
  if (!db) return { removedCount: 0, totalBytes: 0 };

  const budget = Math.max(1024 * 1024, Number(maxBytes) || MAX_MEDIA_CACHE_BYTES);
  try {
    const rows = await db.media_blobs.orderBy('lastUsedAt').toArray();
    let totalBytes = rows.reduce((sum, row) => sum + (Number(row.byteSize) || 0), 0);
    if (totalBytes <= budget) {
      return { removedCount: 0, totalBytes };
    }

    const keysToDelete = [];
    for (const row of rows) {
      if (totalBytes <= budget) break;
      keysToDelete.push(row.driveFileId);
      totalBytes = Math.max(0, totalBytes - (Number(row.byteSize) || 0));
    }

    if (keysToDelete.length > 0) {
      await db.media_blobs.bulkDelete(keysToDelete);
    }

    return { removedCount: keysToDelete.length, totalBytes };
  } catch {
    return { removedCount: 0, totalBytes: 0 };
  }
}

/**
 * Stores a media blob in local browser cache and enforces LRU budget.
 */
export async function cacheMediaBlob({
  driveFileId,
  blob,
  mimeType,
  sha256,
  kind = 'image',
  fileName = '',
}) {
  const cleanId = extractDriveFileId(driveFileId);
  const db = getStudioDb();
  if (!db || !cleanId || !blob) return null;

  const resolvedMime = mimeType || blob.type || 'application/octet-stream';
  const byteSize = Number(blob.size) || 0;
  const resolvedHash = sha256 || (await computeSha256Hex(blob));
  const record = {
    driveFileId: cleanId,
    blob,
    mimeType: resolvedMime,
    sha256: resolvedHash,
    kind,
    fileName: String(fileName || ''),
    byteSize,
    lastUsedAt: Date.now(),
  };

  try {
    await db.media_blobs.put(record);
    await enforceLruCacheBudget();
    return record;
  } catch {
    return null;
  }
}

/**
 * Retrieves a cached media blob (updating its LRU timestamp) along with a ready-to-use dataUrl.
 */
export async function getCachedMediaBlob(driveFileId) {
  const cleanId = extractDriveFileId(driveFileId);
  const db = getStudioDb();
  if (!db || !cleanId) return null;

  try {
    const row = await db.media_blobs.get(cleanId);
    if (!row || !row.blob) return null;

    db.media_blobs.update(cleanId, { lastUsedAt: Date.now() }).catch(() => {});
    const dataUrl = await blobToDataUrl(row.blob);

    return {
      driveFileId: cleanId,
      blob: row.blob,
      dataUrl,
      mimeType: row.mimeType || row.blob.type || 'application/octet-stream',
      fileName: row.fileName || '',
      byteSize: Number(row.byteSize) || row.blob.size || 0,
      sha256: row.sha256 || '',
    };
  } catch {
    return null;
  }
}

async function postAppsScriptJson(scriptUrl, payload, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(scriptUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error('ไม่สามารถเชื่อมต่อบริการจัดเก็บไฟล์ได้ กรุณาลองใหม่อีกครั้ง');
    }

    return await response.json();
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('การเชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่อีกครั้ง');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeFetchedAssetPayload(raw, fallbackFileId = '') {
  const item = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
  if (!item || typeof item !== 'object') return null;

  const driveFileId = extractDriveFileId(item.fileId || item.driveFileId || fallbackFileId);
  const fileName = String(item.fileName || item.name || '');
  const mimeType = String(item.mimeType || 'image/png');

  let dataUrl = '';
  let blob = null;

  if (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:')) {
    dataUrl = item.dataUrl;
    blob = dataUrlToBlob(dataUrl);
  } else if (typeof item.base64 === 'string' && item.base64.trim()) {
    blob = base64ToBlob(item.base64, mimeType);
    dataUrl = item.base64.startsWith('data:')
      ? item.base64
      : `data:${mimeType};base64,${item.base64.trim()}`;
  } else if (typeof item.fileData === 'string' && item.fileData.trim()) {
    blob = base64ToBlob(item.fileData, mimeType);
    dataUrl = item.fileData.startsWith('data:')
      ? item.fileData
      : `data:${mimeType};base64,${item.fileData.trim()}`;
  }

  if (!driveFileId || !blob) return null;

  return {
    driveFileId,
    blob,
    dataUrl,
    mimeType: blob.type || mimeType,
    fileName,
  };
}

/**
 * Uploads an image Data URL to Google Drive via Apps Script #1 and caches the blob locally.
 */
export async function uploadImageDataUrlToDrive(
  dataUrl,
  { fileName, folderId, uploadScriptUrl } = {}
) {
  const parsed = parseDataUrlMeta(dataUrl);
  if (!parsed) {
    throw new Error('รูปแบบไฟล์รูปภาพไม่ถูกต้อง กรุณาเลือกรูปภาพใหม่อีกครั้ง');
  }

  const cleanFolderId = extractDriveFolderId(folderId);
  if (!cleanFolderId || !FOLDER_ID_RE.test(cleanFolderId)) {
    throw new Error('กรุณาตั้งค่าโฟลเดอร์จัดเก็บรูปภาพก่อนอัปโหลด');
  }

  if (!validateAppsScriptUrl(uploadScriptUrl)) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์บริการอัปโหลดรูปภาพ หรือลิงก์ไม่ถูกต้อง');
  }

  const ext = parsed.mimeType.includes('png')
    ? 'png'
    : parsed.mimeType.includes('webp')
      ? 'webp'
      : 'jpg';
  const safeFileName = String(fileName || `studio3d_${Date.now()}.${ext}`).trim();

  const canonicalDataUrl = `data:${parsed.mimeType};base64,${parsed.base64}`;
  const result = await postAppsScriptJson(uploadScriptUrl.trim(), {
    action: 'uploadAsset',
    data: {
      folderId: cleanFolderId,
      fileData: canonicalDataUrl,
      fileName: safeFileName,
      mimeType: parsed.mimeType,
    },
  });

  if (result?.status !== 'success') {
    console.warn('Studio 3D image upload rejected:', {
      status: result?.status,
      message: result?.message,
      mimeType: parsed.mimeType,
      fileName: safeFileName,
    });
    throw new Error('ไม่สามารถอัปโหลดรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
  }

  const driveFileId = extractDriveFileId(result.fileId || result.id || result.url);
  if (!driveFileId) {
    throw new Error('ระบบไม่ได้รับรหัสไฟล์รูปภาพที่ใช้งานได้ กรุณาลองใหม่อีกครั้ง');
  }

  const blob = dataUrlToBlob(dataUrl);
  const sha256 = await computeSha256Hex(blob);
  const url = buildDriveDisplayUrl(driveFileId);

  await cacheMediaBlob({
    driveFileId,
    blob,
    mimeType: parsed.mimeType,
    sha256,
    kind: 'image',
    fileName: safeFileName,
  });

  return {
    driveFileId,
    url,
    mimeType: parsed.mimeType,
    sha256,
    byteSize: blob.size,
  };
}

/**
 * Quietly requests deletion of a Drive file and purges its local cache entry. Never throws.
 */
export async function deleteDriveFileQuietly(driveFileId, uploadScriptUrl) {
  const cleanId = extractDriveFileId(driveFileId);
  if (!cleanId) return false;

  const db = getStudioDb();
  if (db) {
    db.media_blobs.delete(cleanId).catch(() => {});
  }

  if (!validateAppsScriptUrl(uploadScriptUrl)) {
    return false;
  }

  try {
    await postAppsScriptJson(
      uploadScriptUrl.trim(),
      { action: 'deleteFile', id: cleanId },
      15000
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches a Drive image asset from local cache first, falling back to Apps Script #2.
 */
export async function fetchDriveAsset(fileIdOrUrl, { mediaScriptUrl, folderId } = {}) {
  const driveFileId = extractDriveFileId(fileIdOrUrl);
  if (!driveFileId) return null;

  const cached = await getCachedMediaBlob(driveFileId);
  if (cached) {
    return cached;
  }

  if (!validateAppsScriptUrl(mediaScriptUrl)) {
    return null;
  }

  try {
    const result = await postAppsScriptJson(mediaScriptUrl.trim(), {
      action: 'getAsset',
      fileId: driveFileId,
      ...(folderId ? { folderId: String(folderId).trim() } : {}),
    });

    if (result?.status !== 'success') {
      return null;
    }

    const asset = normalizeFetchedAssetPayload(result, driveFileId);
    if (!asset) return null;

    await cacheMediaBlob({
      driveFileId: asset.driveFileId,
      blob: asset.blob,
      mimeType: asset.mimeType,
      kind: 'image',
      fileName: asset.fileName,
    });

    return asset;
  } catch {
    return null;
  }
}

/**
 * Hydrates multiple Drive assets efficiently:
 * 1) Reads local cache first for every unique ID
 * 2) Batches cache misses in groups of 4 with bounded concurrency (`getAssetsBatch` -> `getAsset` fallback)
 * 3) Caches fetched blobs locally and returns `Map<fileId, assetObj>`
 */
export async function fetchDriveAssetsBatch(
  fileIds = [],
  { mediaScriptUrl, folderId, concurrency = 3 } = {}
) {
  const resultMap = new Map();
  const uniqueIds = [];
  const seen = new Set();

  for (const raw of Array.isArray(fileIds) ? fileIds : []) {
    const id = extractDriveFileId(raw);
    if (id && !seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  if (uniqueIds.length === 0) {
    return resultMap;
  }

  const missingIds = [];
  const cacheLookups = await Promise.all(
    uniqueIds.map(async (id) => ({ id, cached: await getCachedMediaBlob(id) }))
  );

  for (const entry of cacheLookups) {
    if (entry.cached) {
      resultMap.set(entry.id, entry.cached);
    } else {
      missingIds.push(entry.id);
    }
  }

  if (missingIds.length === 0 || !validateAppsScriptUrl(mediaScriptUrl)) {
    return resultMap;
  }

  const chunks = [];
  for (let i = 0; i < missingIds.length; i += ASSET_BATCH_SIZE) {
    chunks.push(missingIds.slice(i, i + ASSET_BATCH_SIZE));
  }

  const maxWorkers = Math.max(1, Math.min(6, Number(concurrency) || 3));
  let cursor = 0;

  async function processChunk(chunk) {
    let batchSucceeded = false;
    try {
      const response = await postAppsScriptJson(mediaScriptUrl.trim(), {
        action: 'getAssetsBatch',
        fileIds: chunk,
        ...(folderId ? { folderId: String(folderId).trim() } : {}),
      });

      const list = Array.isArray(response?.items)
        ? response.items
        : Array.isArray(response?.assets)
          ? response.assets
          : Array.isArray(response?.data)
            ? response.data
            : null;

      if (response?.status === 'success' && list) {
        batchSucceeded = true;
        for (const rawItem of list) {
          const asset = normalizeFetchedAssetPayload(rawItem);
          if (asset) {
            resultMap.set(asset.driveFileId, asset);
            await cacheMediaBlob({
              driveFileId: asset.driveFileId,
              blob: asset.blob,
              mimeType: asset.mimeType,
              kind: 'image',
              fileName: asset.fileName,
            });
          }
        }
      }
    } catch {
      batchSucceeded = false;
    }

    // Fallback to individual getAsset for any ID not returned by batch call
    const stillMissing = batchSucceeded ? chunk.filter((id) => !resultMap.has(id)) : chunk;
    for (const id of stillMissing) {
      const single = await fetchDriveAsset(id, { mediaScriptUrl, folderId });
      if (single) {
        resultMap.set(id, single);
      }
    }
  }

  const workers = Array.from({ length: Math.min(maxWorkers, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const idx = cursor;
      cursor += 1;
      await processChunk(chunks[idx]);
    }
  });

  await Promise.all(workers);
  return resultMap;
}

/**
 * Lists audio tracks available in the Drive music library via Apps Script #2.
 */
export async function listDriveMusicLibrary({ mediaScriptUrl, folderId } = {}) {
  if (!validateAppsScriptUrl(mediaScriptUrl)) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์คลังสื่อสำหรับโหลดเพลง');
  }

  const result = await postAppsScriptJson(mediaScriptUrl.trim(), {
    action: 'listAudio',
    ...(folderId ? { folderId: String(folderId).trim() } : {}),
  });

  if (result?.status !== 'success') {
    throw new Error('ไม่สามารถโหลดรายการเพลงจากคลังได้ กรุณาลองใหม่อีกครั้ง');
  }

  const rawItems = Array.isArray(result.items)
    ? result.items
    : Array.isArray(result.files)
      ? result.files
      : Array.isArray(result.data)
        ? result.data
        : [];

  return rawItems
    .map((item) => {
      const fileId = extractDriveFileId(item?.fileId || item?.id);
      if (!fileId) return null;
      return {
        fileId,
        fileName: String(item.fileName || item.name || 'เพลงประกอบ'),
        name: String(item.fileName || item.name || 'เพลงประกอบ'),
        mimeType: String(item.mimeType || 'audio/mpeg'),
        byteSize: Number(item.byteSize || item.size || 0),
        updatedAt: item.updatedAt || item.lastUpdated || null,
      };
    })
    .filter(Boolean);
}

function buildAudioFile(blob, fileName, mimeType) {
  const safeName = String(fileName || 'background-music.mp3');
  const safeType = mimeType || blob?.type || 'audio/mpeg';
  if (typeof File !== 'undefined') {
    return new File([blob], safeName, { type: safeType });
  }
  const fallback = blob;
  try {
    Object.defineProperty(fallback, 'name', { value: safeName, configurable: true });
  } catch {
    // Ignore if non-configurable
  }
  return fallback;
}

/**
 * Fetches an audio File from local cache first, falling back to Apps Script #2 (`getAudio`).
 * Returns a browser `File` ready for `decodeAudioFile(file)`.
 */
export async function fetchDriveAudioFile(fileId, { mediaScriptUrl, folderId } = {}) {
  const driveFileId = extractDriveFileId(fileId);
  if (!driveFileId) {
    throw new Error('รหัสไฟล์เพลงไม่ถูกต้อง');
  }

  const db = getStudioDb();
  if (db) {
    try {
      const cached = await db.media_blobs.get(driveFileId);
      if (cached && cached.blob) {
        db.media_blobs.update(driveFileId, { lastUsedAt: Date.now() }).catch(() => {});
        return buildAudioFile(
          cached.blob,
          cached.fileName || 'background-music.mp3',
          cached.mimeType || cached.blob.type || 'audio/mpeg'
        );
      }
    } catch {
      // Fall through to remote fetch
    }
  }

  if (!validateAppsScriptUrl(mediaScriptUrl)) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์คลังสื่อสำหรับดาวน์โหลดเพลง');
  }

  const result = await postAppsScriptJson(mediaScriptUrl.trim(), {
    action: 'getAudio',
    fileId: driveFileId,
    ...(folderId ? { folderId: String(folderId).trim() } : {}),
  });

  if (result?.status !== 'success') {
    throw new Error('ไม่สามารถดาวน์โหลดไฟล์เพลงได้ กรุณาลองใหม่อีกครั้ง');
  }

  const item = result.data && typeof result.data === 'object' ? result.data : result;
  const mimeType = String(item.mimeType || 'audio/mpeg');
  const fileName = String(item.fileName || item.name || 'background-music.mp3');
  const rawContent = item.dataUrl || item.base64 || item.fileData || '';

  if (!rawContent) {
    throw new Error('ไม่พบข้อมูลเสียงของไฟล์เพลงนี้');
  }

  const blob = base64ToBlob(rawContent, mimeType);
  await cacheMediaBlob({
    driveFileId,
    blob,
    mimeType: blob.type || mimeType,
    kind: 'audio',
    fileName,
  });

  return buildAudioFile(blob, fileName, blob.type || mimeType);
}

/**
 * Uploads an audio File to the Drive music library:
 * tries `uploadAudio` on `mediaScriptUrl` first, then falls back to `uploadAsset` on `uploadScriptUrl`.
 */
export async function uploadAudioToDriveLibrary(
  file,
  { mediaScriptUrl, uploadScriptUrl, folderId } = {}
) {
  if (!file) {
    throw new Error('กรุณาเลือกไฟล์เพลงก่อนอัปโหลด');
  }

  const fileName = String(file.name || `music_${Date.now()}.mp3`).trim();
  const mimeType = String(file.type || 'audio/mpeg').trim();
  const byteSize = Number(file.size) || 0;

  if (byteSize <= 0) {
    throw new Error('ไม่พบข้อมูลในไฟล์เพลงที่เลือก');
  }
  if (byteSize > 20 * 1024 * 1024) {
    throw new Error('ไฟล์เพลงมีขนาดใหญ่เกิน 20 MB กรุณาลดขนาดไฟล์ก่อนอัปโหลด');
  }

  const cleanFolderId = String(folderId || '').trim();
  const dataUrl = await blobToDataUrl(file);
  let uploadedFileId = '';

  if (validateAppsScriptUrl(mediaScriptUrl)) {
    try {
      const res = await postAppsScriptJson(mediaScriptUrl.trim(), {
        action: 'uploadAudio',
        data: {
          folderId: cleanFolderId,
          fileData: dataUrl,
          fileName,
          mimeType,
        },
        folderId: cleanFolderId,
        fileData: dataUrl,
        fileName,
        mimeType,
      });

      if (res?.status === 'success') {
        uploadedFileId = extractDriveFileId(res.fileId || res.id || res.url);
      }
    } catch {
      uploadedFileId = '';
    }
  }

  if (!uploadedFileId && validateAppsScriptUrl(uploadScriptUrl)) {
    if (!cleanFolderId || !FOLDER_ID_RE.test(cleanFolderId)) {
      throw new Error('กรุณาตั้งค่าโฟลเดอร์จัดเก็บไฟล์เพลงก่อนอัปโหลด');
    }

    const res = await postAppsScriptJson(uploadScriptUrl.trim(), {
      action: 'uploadAsset',
      data: {
        folderId: cleanFolderId,
        fileData: dataUrl,
        fileName,
        mimeType,
      },
    });

    if (res?.status === 'success') {
      uploadedFileId = extractDriveFileId(res.fileId || res.id || res.url);
    }
  }

  if (!uploadedFileId) {
    throw new Error('ไม่สามารถอัปโหลดไฟล์เพลงไปยังคลังได้ กรุณาตรวจสอบการตั้งค่าแล้วลองใหม่');
  }

  await cacheMediaBlob({
    driveFileId: uploadedFileId,
    blob: file,
    mimeType,
    kind: 'audio',
    fileName,
  });

  return {
    fileId: uploadedFileId,
    fileName,
    mimeType,
    byteSize,
  };
}
