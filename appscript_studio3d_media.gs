/**
 * Flower2U Studio 3D Media & Music Reader (Google Apps Script Web App #2)
 *
 * ใช้สำหรับอ่านรูปภาพ PNG/WebP/JPG และจัดการไฟล์เพลงของ Studio 3D จาก Google Drive
 * แยกโควตากับสคริปต์อัปโหลดหลัก (appscript_drive_uploader.gs)
 *
 * วิธีตั้งค่าและ Deploy (แนะนำใช้บัญชี Gmail แยกจากสคริปต์หลัก):
 *   1. แชร์โฟลเดอร์ "Studio 3D PNG" ให้บัญชีนี้ด้วยสิทธิ์ Viewer (ผู้มีสิทธิ์อ่าน)
 *   2. แชร์โฟลเดอร์ "เพลง Studio 3D" ให้บัญชีนี้ด้วยสิทธิ์ Viewer (หรือ Editor หากต้องการอัปโหลดเพลงผ่านเว็บ)
 *   3. (ไม่บังคับ) ระบุ Folder ID ใน ALLOWED_IMAGE_FOLDER_ID / ALLOWED_MUSIC_FOLDER_ID ด้านล่าง
 *   4. กด Deploy -> New deployment -> Web app
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   5. คัดลอก Web App URL ไปวางในหน้าตั้งค่าระบบ (studio3d_media_script_url)
 */

var ALLOWED_IMAGE_FOLDER_ID = ''; // (ไม่บังคับ) ล็อกเฉพาะโฟลเดอร์รูปภาพ Studio 3D PNG
var ALLOWED_MUSIC_FOLDER_ID = ''; // (ไม่บังคับ) โฟลเดอร์เริ่มต้นสำหรับเพลง Studio 3D
var MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
var MAX_BATCH_FILES = 4;
var MAX_BATCH_BYTES = 6 * 1024 * 1024; // 6 MB
var MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB

function jsonOutput(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function extractDriveFileId(input) {
  var raw = String(input || '').trim();
  if (!raw) return '';

  // รองรับ Drive File ID ล้วน
  if (/^[a-zA-Z0-9_-]{10,}$/.test(raw)) {
    return raw;
  }

  // รองรับ https://drive.google.com/file/d/<id>/view
  var fileMatch = raw.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];

  // รองรับ https://lh3.googleusercontent.com/d/<id> (ตัด =w... / =s... ออก)
  var lh3Match = raw.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/);
  if (lh3Match) return lh3Match[1];

  // รองรับ open?id=<id> และ uc?id=<id> หรือ query parameter ?id= / &id=
  var queryMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) return queryMatch[1];

  return '';
}

function isInsideAllowedFolder(file, allowedFolderId) {
  var targetId = String(allowedFolderId || '').trim();
  if (!targetId) return true;

  var queue = [];
  var visited = {};
  var parents = file.getParents();
  while (parents.hasNext()) {
    queue.push({ folder: parents.next(), depth: 0 });
  }

  while (queue.length > 0) {
    var current = queue.shift();
    var folderId = current.folder.getId();
    if (folderId === targetId) return true;
    if (visited[folderId] || current.depth >= 5) continue;
    visited[folderId] = true;

    var upParents = current.folder.getParents();
    while (upParents.hasNext()) {
      queue.push({ folder: upParents.next(), depth: current.depth + 1 });
    }
  }

  return false;
}

function isSupportedImage(mimeType, fileName) {
  var mime = String(mimeType || '').toLowerCase().trim();
  var name = String(fileName || '').toLowerCase().trim();

  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/webp' ||
    mime === 'image/gif' ||
    mime === 'image/avif'
  ) {
    return true;
  }

  return /\.(png|jpe?g|webp|gif|avif)$/.test(name);
}

function isSupportedAudio(mimeType, fileName) {
  var mime = String(mimeType || '').toLowerCase().trim();
  var name = String(fileName || '').toLowerCase().trim();

  if (
    mime === 'audio/mpeg' ||
    mime === 'audio/mp3' ||
    mime === 'audio/mp4' ||
    mime === 'audio/x-m4a' ||
    mime === 'audio/m4a' ||
    mime === 'audio/wav' ||
    mime === 'audio/x-wav' ||
    mime === 'audio/wave' ||
    mime === 'audio/aac' ||
    mime === 'audio/x-aac' ||
    mime === 'audio/ogg' ||
    mime === 'application/ogg'
  ) {
    return true;
  }

  return /\.(mp3|m4a|wav|aac|ogg)$/.test(name);
}

function inferAudioMimeType(fileName) {
  var name = String(fileName || '').toLowerCase().trim();
  if (/\.mp3$/.test(name)) return 'audio/mpeg';
  if (/\.m4a$/.test(name)) return 'audio/mp4';
  if (/\.wav$/.test(name)) return 'audio/wav';
  if (/\.aac$/.test(name)) return 'audio/aac';
  if (/\.ogg$/.test(name)) return 'audio/ogg';
  return 'audio/mpeg';
}

function resolveImageFolderGuard(requestFolderId) {
  if (ALLOWED_IMAGE_FOLDER_ID) return String(ALLOWED_IMAGE_FOLDER_ID).trim();
  return String(requestFolderId || '').trim();
}

function resolveMusicFolderId(requestFolderId) {
  var reqId = String(requestFolderId || '').trim();
  if (reqId) return reqId;
  return String(ALLOWED_MUSIC_FOLDER_ID || '').trim();
}

function handleGetAsset(params) {
  var fileId = extractDriveFileId(params.fileId || params.url);
  if (!fileId) {
    return { status: 'error', message: 'Missing or invalid fileId/url' };
  }

  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    return { status: 'error', message: 'File is in trash' };
  }

  var folderGuard = resolveImageFolderGuard(params.folderId);
  if (folderGuard && !isInsideAllowedFolder(file, folderGuard)) {
    return { status: 'error', message: 'File is outside allowed image folder' };
  }

  var fileName = file.getName();
  var mimeType = file.getMimeType() || '';
  if (!isSupportedImage(mimeType, fileName)) {
    return { status: 'error', message: 'Unsupported image format: ' + (mimeType || fileName) };
  }

  var byteSize = file.getSize();
  if (byteSize > MAX_IMAGE_BYTES) {
    return { status: 'error', message: 'Image exceeds max size of 10MB' };
  }

  var blob = file.getBlob();
  var bytes = blob.getBytes();
  var resolvedMime = mimeType || blob.getContentType() || 'image/png';

  return {
    status: 'success',
    fileId: file.getId(),
    mimeType: resolvedMime,
    fileName: fileName,
    byteSize: bytes.length,
    base64: Utilities.base64Encode(bytes)
  };
}

function handleGetAssetsBatch(params) {
  var rawIds = Array.isArray(params.fileIds) ? params.fileIds : [];
  var folderGuard = resolveImageFolderGuard(params.folderId);
  var assets = [];
  var skipped = [];
  var totalBytes = 0;

  var sliced = rawIds.slice(0, MAX_BATCH_FILES);
  for (var overflow = MAX_BATCH_FILES; overflow < rawIds.length; overflow++) {
    skipped.push({
      fileId: extractDriveFileId(rawIds[overflow]) || String(rawIds[overflow] || ''),
      reason: 'max_batch_files_exceeded'
    });
  }

  for (var i = 0; i < sliced.length; i++) {
    var fileId = extractDriveFileId(sliced[i]);
    if (!fileId) {
      skipped.push({ fileId: String(sliced[i] || ''), reason: 'invalid_file_id' });
      continue;
    }

    try {
      var file = DriveApp.getFileById(fileId);
      if (file.isTrashed()) {
        skipped.push({ fileId: fileId, reason: 'trashed' });
        continue;
      }
      if (folderGuard && !isInsideAllowedFolder(file, folderGuard)) {
        skipped.push({ fileId: fileId, reason: 'outside_allowed_folder' });
        continue;
      }

      var fileName = file.getName();
      var mimeType = file.getMimeType() || '';
      if (!isSupportedImage(mimeType, fileName)) {
        skipped.push({ fileId: fileId, reason: 'unsupported_image' });
        continue;
      }

      var fileSize = file.getSize();
      if (fileSize > MAX_IMAGE_BYTES) {
        skipped.push({ fileId: fileId, reason: 'file_too_large' });
        continue;
      }
      if (totalBytes + fileSize > MAX_BATCH_BYTES) {
        skipped.push({ fileId: fileId, reason: 'batch_size_limit_exceeded' });
        continue;
      }

      var blob = file.getBlob();
      var bytes = blob.getBytes();
      if (totalBytes + bytes.length > MAX_BATCH_BYTES) {
        skipped.push({ fileId: fileId, reason: 'batch_size_limit_exceeded' });
        continue;
      }

      totalBytes += bytes.length;
      assets.push({
        fileId: file.getId(),
        mimeType: mimeType || blob.getContentType() || 'image/png',
        fileName: fileName,
        byteSize: bytes.length,
        base64: Utilities.base64Encode(bytes)
      });
    } catch (err) {
      skipped.push({ fileId: fileId, reason: err.toString() });
    }
  }

  return {
    status: 'success',
    assets: assets,
    skipped: skipped
  };
}

function handleListAudio(params) {
  var folderId = resolveMusicFolderId(params.folderId);
  if (!folderId) {
    return { status: 'error', message: 'Missing folderId' };
  }

  var folder = DriveApp.getFolderById(folderId);
  var files = folder.getFiles();
  var items = [];

  while (files.hasNext()) {
    var file = files.next();
    if (file.isTrashed()) continue;

    var fileName = file.getName();
    var mimeType = file.getMimeType() || '';
    if (!isSupportedAudio(mimeType, fileName)) continue;

    var updatedDate = file.getLastUpdated();
    items.push({
      fileId: file.getId(),
      fileName: fileName,
      mimeType: mimeType || inferAudioMimeType(fileName),
      byteSize: file.getSize(),
      updatedAt: updatedDate ? updatedDate.toISOString() : '',
      _sortTime: updatedDate ? updatedDate.getTime() : 0
    });
  }

  items.sort(function (a, b) {
    return b._sortTime - a._sortTime;
  });

  var cleanItems = items.map(function (item) {
    return {
      fileId: item.fileId,
      fileName: item.fileName,
      mimeType: item.mimeType,
      byteSize: item.byteSize,
      updatedAt: item.updatedAt
    };
  });

  return {
    status: 'success',
    items: cleanItems
  };
}

function handleGetAudio(params) {
  var fileId = extractDriveFileId(params.fileId || params.url);
  if (!fileId) {
    return { status: 'error', message: 'Missing or invalid fileId/url' };
  }

  var file = DriveApp.getFileById(fileId);
  if (file.isTrashed()) {
    return { status: 'error', message: 'File is in trash' };
  }

  var folderGuard = String(ALLOWED_MUSIC_FOLDER_ID || params.folderId || '').trim();
  if (folderGuard && !isInsideAllowedFolder(file, folderGuard)) {
    return { status: 'error', message: 'File is outside allowed music folder' };
  }

  var fileName = file.getName();
  var mimeType = file.getMimeType() || '';
  if (!isSupportedAudio(mimeType, fileName)) {
    return { status: 'error', message: 'Unsupported audio format: ' + (mimeType || fileName) };
  }

  var byteSize = file.getSize();
  if (byteSize > MAX_AUDIO_BYTES) {
    return { status: 'error', message: 'Audio exceeds max size of 20MB' };
  }

  var blob = file.getBlob();
  var bytes = blob.getBytes();

  return {
    status: 'success',
    fileId: file.getId(),
    fileName: fileName,
    mimeType: mimeType || blob.getContentType() || inferAudioMimeType(fileName),
    byteSize: bytes.length,
    base64: Utilities.base64Encode(bytes)
  };
}

function handleUploadAudio(params) {
  var folderId = resolveMusicFolderId(params.folderId);
  var rawFileData = String(params.fileData || '').trim();
  var fileName = String(params.fileName || ('studio3d_audio_' + Date.now() + '.mp3')).trim();
  var mimeType = String(params.mimeType || '').trim();

  if (!folderId || !rawFileData) {
    return { status: 'error', message: 'Missing folderId or fileData' };
  }

  // ตัด prefix "data:...;base64," ออกถ้ามี
  var base64Body = rawFileData;
  var dataUriMatch = rawFileData.match(/^data:([^;]+);base64,(.*)$/s);
  if (dataUriMatch) {
    if (!mimeType) mimeType = dataUriMatch[1];
    base64Body = dataUriMatch[2];
  }

  if (!mimeType) {
    mimeType = inferAudioMimeType(fileName);
  }

  if (!isSupportedAudio(mimeType, fileName)) {
    return { status: 'error', message: 'Unsupported audio format: ' + (mimeType || fileName) };
  }

  var bytes = Utilities.base64Decode(base64Body);
  if (!bytes || bytes.length === 0) {
    return { status: 'error', message: 'Empty audio data' };
  }
  if (bytes.length > MAX_AUDIO_BYTES) {
    return { status: 'error', message: 'Audio exceeds max size of 20MB' };
  }

  var folder = DriveApp.getFolderById(folderId);
  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var file = folder.createFile(blob);

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return {
    status: 'success',
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: file.getMimeType() || mimeType,
    byteSize: bytes.length
  };
}

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || '').trim();

    if (action === 'getAsset') {
      return jsonOutput(handleGetAsset(params));
    }

    if (action === 'listAudio') {
      return jsonOutput(handleListAudio(params));
    }

    return jsonOutput({
      status: 'ok',
      service: 'Flower2U Studio 3D Media & Music Reader',
      actions: ['getAsset', 'getAssetsBatch', 'listAudio', 'getAudio', 'uploadAudio']
    });
  } catch (err) {
    return jsonOutput({ status: 'error', message: err.toString() });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput({ status: 'error', message: 'Empty request body' });
    }

    var payload = JSON.parse(e.postData.contents);
    var action = String(payload.action || '').trim();
    var params = (payload.data && typeof payload.data === 'object') ? payload.data : payload;

    if (action === 'getAsset') {
      return jsonOutput(handleGetAsset(params));
    }

    if (action === 'getAssetsBatch') {
      return jsonOutput(handleGetAssetsBatch(params));
    }

    if (action === 'listAudio') {
      return jsonOutput(handleListAudio(params));
    }

    if (action === 'getAudio') {
      return jsonOutput(handleGetAudio(params));
    }

    if (action === 'uploadAudio') {
      return jsonOutput(handleUploadAudio(params));
    }

    return jsonOutput({ status: 'error', message: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOutput({ status: 'error', message: err.toString() });
  }
}
