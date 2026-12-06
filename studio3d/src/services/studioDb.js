import Dexie from 'dexie';

let dbInstance = null;

/**
 * Returns the singleton Dexie instance for Studio 3D local cache.
 * Safely returns `null` in Node.js or environments without `indexedDB`.
 */
export function getStudioDb() {
  if (typeof indexedDB === 'undefined') {
    return null;
  }

  if (!dbInstance) {
    const db = new Dexie('flower2u_studio3d_db');
    db.version(1).stores({
      scenes: 'id, sceneCode, projectId, updatedAt, version, syncStatus',
      media_blobs: 'driveFileId, sha256, mimeType, kind, byteSize, lastUsedAt',
      pricing_presets: 'key, category, updatedAt',
    });
    dbInstance = db;
  }

  return dbInstance;
}
