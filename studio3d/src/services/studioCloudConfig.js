import { createClient } from '@supabase/supabase-js';

export const STUDIO3D_CONFIG_STORAGE_KEY = 'flower2u_studio3d_config';

let supabaseSingleton = null;
let cachedRemoteSettings = null;
let remoteFetchPromise = null;

function readEnv() {
  try {
    return typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  } catch {
    return {};
  }
}

function safeParseJson(raw, fallback = null) {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function extractDriveFolderId(input) {
  const raw = cleanString(input);
  if (!raw) return '';
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) return idMatch[1];
  return raw;
}

export function extractFolderIdFromDriveFolders(driveFolders, kind = 'image') {
  if (!driveFolders) return '';

  if (Array.isArray(driveFolders)) {
    const validEntries = driveFolders
      .map((item) => ({
        item,
        folderId: extractDriveFolderId(item?.folderId || item?.folder_id),
      }))
      .filter((entry) => Boolean(entry.folderId));

    if (validEntries.length === 0) return '';

    const exactTypes =
      kind === 'music'
        ? ['studio3d_music', 'studio3d', 'assets']
        : ['studio3d', 'assets', 'reference'];

    for (const targetType of exactTypes) {
      const match = validEntries.find(
        ({ item }) => String(item?.type || '').trim().toLowerCase() === targetType
      );
      if (match) return match.folderId;
    }

    const keywords =
      kind === 'music'
        ? ['music', 'audio', 'song', 'sound', 'เพลง', 'เสียง']
        : ['studio3d', '3d', 'asset', 'assets', 'image', 'photo', 'รูป', 'ไฟล์'];

    for (const kw of keywords) {
      const match = validEntries.find(({ item }) => {
        const label = String(item?.name || item?.label || item?.key || item?.type || '').toLowerCase();
        return label.includes(kw);
      });
      if (match) return match.folderId;
    }

    if (kind === 'image') {
      return validEntries[0].folderId;
    }
    return '';
  }

  if (typeof driveFolders === 'object') {
    if (kind === 'music') {
      return extractDriveFolderId(
        driveFolders.studio3dMusicFolderId ||
          driveFolders.studio3d_music_folder_id ||
          driveFolders.musicFolderId ||
          driveFolders.music_folder_id ||
          driveFolders.music ||
          driveFolders.audio
      );
    }
    return extractDriveFolderId(
      driveFolders.studio3dImageFolderId ||
        driveFolders.studio3d_image_folder_id ||
        driveFolders.assetsFolderId ||
        driveFolders.assets_folder_id ||
        driveFolders.assets ||
        driveFolders.images ||
        driveFolders.default
    );
  }

  return '';
}

/**
 * Returns the singleton Supabase client for Studio 3D, or `null` if env keys are not configured.
 */
export function getStudioSupabase() {
  if (supabaseSingleton) return supabaseSingleton;

  const env = readEnv();
  const url = cleanString(env.VITE_SUPABASE_URL);
  const anonKey = cleanString(env.VITE_SUPABASE_ANON_KEY);

  if (!url || !anonKey) {
    return null;
  }

  supabaseSingleton = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return supabaseSingleton;
}

/**
 * Reads same-origin Studio 3D and Flower2U Drive configuration from localStorage.
 * Safe in Node.js (returns empty fields when `window.localStorage` is unavailable).
 */
export function readLocalStudioConfig() {
  const empty = {
    uploadScriptUrl: '',
    mediaScriptUrl: '',
    imageFolderId: '',
    musicFolderId: '',
    studio3dAppUrl: '',
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return empty;
  }

  try {
    const rawStudio = safeParseJson(window.localStorage.getItem(STUDIO3D_CONFIG_STORAGE_KEY), {}) || {};
    const rawDriveFolders = safeParseJson(window.localStorage.getItem('nexus_drive_folders'), null);
    const assetsFolderId = extractDriveFolderId(window.localStorage.getItem('nexus_assets_folder_id'));
    const driveFolderId = extractDriveFolderId(window.localStorage.getItem('nexus_drive_folder_id'));

    const imageFolderId =
      extractDriveFolderId(rawStudio.imageFolderId || rawStudio.studio3d_image_folder_id) ||
      extractFolderIdFromDriveFolders(rawDriveFolders, 'image') ||
      extractDriveFolderId(assetsFolderId) ||
      extractDriveFolderId(driveFolderId);

    const musicFolderId =
      extractDriveFolderId(rawStudio.musicFolderId || rawStudio.studio3d_music_folder_id) ||
      extractFolderIdFromDriveFolders(rawDriveFolders, 'music') ||
      imageFolderId;

    return {
      uploadScriptUrl: cleanString(
        rawStudio.uploadScriptUrl || rawStudio.upload_script_url || rawStudio.appsScriptUrl
      ),
      mediaScriptUrl: cleanString(
        rawStudio.mediaScriptUrl || rawStudio.studio3d_media_script_url
      ),
      imageFolderId,
      musicFolderId,
      studio3dAppUrl: cleanString(
        rawStudio.studio3dAppUrl || rawStudio.studio3d_app_url
      ),
    };
  } catch {
    return empty;
  }
}

async function fetchRemoteShopSettings(supabase) {
  if (!supabase) return null;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) return null;

    let row = null;
    const extendedCols =
      'assets_folder_id,reference_folder_id,drive_folders,studio3d_media_script_url,studio3d_app_url';
    const res = await supabase.from('shop_settings').select(extendedCols).limit(1).maybeSingle();

    if (!res.error && res.data) {
      row = res.data;
    } else if (res.error) {
      const fallbackRes = await supabase
        .from('shop_settings')
        .select('assets_folder_id,reference_folder_id,drive_folders')
        .limit(1)
        .maybeSingle();
      if (!fallbackRes.error && fallbackRes.data) {
        row = fallbackRes.data;
      }
    }

    if (!row) return null;

    const remoteImageFolder =
      extractFolderIdFromDriveFolders(row.drive_folders, 'image') ||
      extractDriveFolderId(row.assets_folder_id) ||
      extractDriveFolderId(row.reference_folder_id);

    const remoteMusicFolder =
      extractFolderIdFromDriveFolders(row.drive_folders, 'music') ||
      remoteImageFolder;

    return {
      mediaScriptUrl: cleanString(row.studio3d_media_script_url),
      imageFolderId: remoteImageFolder,
      musicFolderId: remoteMusicFolder,
      studio3dAppUrl: cleanString(row.studio3d_app_url),
    };
  } catch {
    return null;
  }
}

/**
 * Resolves effective cloud & media configuration by merging:
 * 1) Local same-origin overrides / Flower2U settings cache
 * 2) Remote `shop_settings` (when signed in and requested or missing fields)
 * 3) Build-time Vite env fallbacks
 */
export async function resolveStudioCloudConfig({ refreshRemote = false } = {}) {
  const env = readEnv();
  const supabase = getStudioSupabase();
  const local = readLocalStudioConfig();

  const envUploadUrl = cleanString(env.VITE_GOOGLE_APPS_SCRIPT_URL);
  const envMediaUrl = cleanString(env.VITE_STUDIO3D_MEDIA_SCRIPT_URL);
  const envImageFolder = extractDriveFolderId(env.VITE_STUDIO3D_IMAGE_FOLDER_ID);
  const envMusicFolder = extractDriveFolderId(env.VITE_STUDIO3D_MUSIC_FOLDER_ID);
  const envAppUrl = cleanString(env.VITE_STUDIO3D_APP_URL);

  const missingCore =
    !(local.mediaScriptUrl || envMediaUrl) ||
    !(local.imageFolderId || envImageFolder) ||
    !(local.musicFolderId || envMusicFolder);

  if (supabase && (refreshRemote || (!cachedRemoteSettings && missingCore))) {
    if (refreshRemote || !remoteFetchPromise) {
      remoteFetchPromise = fetchRemoteShopSettings(supabase).finally(() => {
        remoteFetchPromise = null;
      });
    }
    const fetched = await remoteFetchPromise;
    if (fetched) {
      cachedRemoteSettings = fetched;
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const prev = safeParseJson(window.localStorage.getItem(STUDIO3D_CONFIG_STORAGE_KEY), {}) || {};
          const next = {
            ...prev,
            ...(fetched.mediaScriptUrl ? { mediaScriptUrl: fetched.mediaScriptUrl } : {}),
            ...(fetched.imageFolderId ? { imageFolderId: fetched.imageFolderId } : {}),
            ...(fetched.musicFolderId ? { musicFolderId: fetched.musicFolderId } : {}),
            ...(fetched.studio3dAppUrl ? { studio3dAppUrl: fetched.studio3dAppUrl } : {}),
          };
          window.localStorage.setItem(STUDIO3D_CONFIG_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota / privacy mode errors
        }
      }
    }
  }

  const remote = cachedRemoteSettings || {};
  const resolvedMediaUrl = local.mediaScriptUrl || remote.mediaScriptUrl || envMediaUrl || '';
  const uploadScriptUrl =
    local.uploadScriptUrl && (!resolvedMediaUrl || local.uploadScriptUrl !== resolvedMediaUrl)
      ? local.uploadScriptUrl
      : envUploadUrl || local.uploadScriptUrl || '';
  const mediaScriptUrl = resolvedMediaUrl;
  const imageFolderId = extractDriveFolderId(
    local.imageFolderId || remote.imageFolderId || envImageFolder || ''
  );
  const musicFolderId = extractDriveFolderId(
    local.musicFolderId || remote.musicFolderId || envMusicFolder || imageFolderId || ''
  );
  const studio3dAppUrl = local.studio3dAppUrl || remote.studio3dAppUrl || envAppUrl || '';

  return {
    hasSupabase: Boolean(supabase),
    uploadScriptUrl,
    mediaScriptUrl,
    imageFolderId,
    musicFolderId,
    studio3dAppUrl,
  };
}

/**
 * Resolves a human-readable current Studio 3D user label from active session or local profile.
 */
export async function getCurrentStudioUserLabel() {
  const supabase = getStudioSupabase();
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const user = data?.session?.user;
      if (user) {
        const meta = user.user_metadata || {};
        const fromSession = cleanString(
          meta.full_name || meta.name || meta.display_name || user.email
        );
        if (fromSession) return fromSession;
      }
    } catch {
      // Fall through to local profile
    }
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const profile = safeParseJson(window.localStorage.getItem('f2u_user_profile'), null);
      if (profile && typeof profile === 'object') {
        const fromProfile = cleanString(
          profile.name || profile.full_name || profile.username || profile.email
        );
        if (fromProfile) return fromProfile;
      }
    } catch {
      // Ignore storage read failure
    }
  }

  return 'staff';
}
