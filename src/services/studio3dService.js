/**
 * Flower2U Studio 3D Service
 *
 * Handles lightweight scene listing (strictly excluding scene_json),
 * editor URL construction, localStorage config sync, LINE summary formatting,
 * project linking, scene duplication (reusing Drive IDs), and safe deletion.
 */

export const STUDIO3D_CONFIG_STORAGE_KEY = 'flower2u_studio3d_config';

export const STUDIO3D_LIST_COLUMNS =
  'id,scene_code,title,project_id,summary_json,thumbnail_drive_id,asset_drive_ids,version,created_by,updated_by,created_at,updated_at';

const TECHNICAL_ERROR_PATTERN =
  /(supabase|pgrst|postgres|postgrest|sql|\.sql\b|jwt|rls|row-level security|column\s+"|relation\s+"|schema\s+"|schema cache|syntax error|duplicate key|foreign key|violates|42p01|42883|42501|23505|rpc\b|function\s+public\.)/i;

function extractDriveFolderId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch) return idMatch[1];
  return raw;
}

function formatNumberTh(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-US');
}

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function isMissingRpcError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
  );
}

function toFriendlyStudio3DError(error, fallbackMessage) {
  const rawMessage = typeof error === 'string' ? error : error?.message || '';
  const lower = rawMessage.toLowerCase();

  if (
    String(error?.code || '') === '42501' ||
    lower.includes('permission') ||
    lower.includes('forbidden') ||
    lower.includes('unauthorized') ||
    lower.includes('row-level security')
  ) {
    return new Error('คุณไม่มีสิทธิ์เข้าถึงหรือแก้ไขข้อมูล Studio 3D กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน');
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('offline')
  ) {
    return new Error('ไม่สามารถเชื่อมต่อระบบได้ในขณะนี้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }

  if (String(error?.code || '') === '23505' || lower.includes('duplicate key')) {
    return new Error('รหัสแบบ 3D ซ้ำในระบบ กรุณาลองใหม่อีกครั้ง');
  }

  const hasThai = /[\u0E00-\u0E7F]/.test(rawMessage);
  if (hasThai && !TECHNICAL_ERROR_PATTERN.test(rawMessage)) {
    return new Error(rawMessage.trim());
  }

  return new Error(fallbackMessage);
}

async function getSupabaseClient() {
  const mod = await import('./supabaseClient.js');
  return typeof mod.getActiveClient === 'function' ? mod.getActiveClient() : mod.supabase;
}

const STUDIO3D_RETURN_URL_STRIP_KEYS = [
  'action',
  'returnUrl',
  'sceneId',
  'sceneCode',
  'title',
  'template',
  'notes',
  'projectId',
  'projectName'
];

function sanitizeHubReturnUrl(rawReturnUrl) {
  if (typeof rawReturnUrl !== 'string') return '';
  const str = rawReturnUrl.trim();
  if (!str) return '';

  const isAbsolute = /^https?:\/\//i.test(str);
  const isRelative = str.startsWith('/') && !str.startsWith('//');
  if (!isAbsolute && !isRelative) return '';

  try {
    const parsed = new URL(str, 'https://flower2u.local');
    for (const key of STUDIO3D_RETURN_URL_STRIP_KEYS) {
      parsed.searchParams.delete(key);
    }
    if (isRelative) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '';
  }
}

function isLoopbackHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]';
}

/**
 * Builds a clean relative or same-origin URL to launch the Studio 3D editor.
 *
 * @param {{
 *   baseUrl?: string,
 *   sceneId?: string,
 *   sceneCode?: string,
 *   projectId?: string,
 *   projectName?: string,
 *   action?: string,
 *   returnUrl?: string,
 *   title?: string,
 *   template?: string,
 *   notes?: string,
 *   currentHostname?: string
 * }} [params]
 * @returns {string}
 */
export function buildStudio3DEditorUrl({
  baseUrl = '/studio-3d-app/',
  sceneId,
  sceneCode,
  projectId,
  projectName,
  action,
  returnUrl,
  title,
  template,
  notes,
  currentHostname = typeof window !== 'undefined' ? window.location?.hostname || '' : ''
} = {}) {
  const cleanBase = String(baseUrl || '/studio-3d-app/').trim() || '/studio-3d-app/';
  const isAbsolute = /^https?:\/\//i.test(cleanBase);
  const url = isAbsolute
    ? new URL(cleanBase)
    : new URL(cleanBase, 'https://flower2u.local');

  const shouldRewriteLoopbackToRelative =
    isAbsolute &&
    isLoopbackHostname(url.hostname) &&
    Boolean(String(currentHostname || '').trim()) &&
    !isLoopbackHostname(currentHostname);

  if (shouldRewriteLoopbackToRelative && (!url.pathname || url.pathname === '/')) {
    url.pathname = '/studio-3d-app/';
  }

  const trimmedPath = url.pathname.replace(/\/+$/, '').toLowerCase();
  if (trimmedPath === '/studio3d' || trimmedPath === '/studio-3d') {
    url.pathname = '/studio-3d-app/';
  } else if (trimmedPath === '/studio-3d-app') {
    url.pathname = '/studio-3d-app/';
  }

  const cleanReturnUrl = sanitizeHubReturnUrl(returnUrl);

  const queryEntries = [
    ['sceneId', sceneId],
    ['sceneCode', sceneCode],
    ['projectId', projectId],
    ['projectName', projectName],
    ['action', action],
    ['title', title],
    ['template', template],
    ['notes', notes],
    ['returnUrl', cleanReturnUrl]
  ];

  for (const [key, value] of queryEntries) {
    if (value !== undefined && value !== null) {
      const str = String(value).trim();
      if (str) {
        url.searchParams.set(key, str);
      }
    }
  }

  if (isAbsolute && !shouldRewriteLoopbackToRelative) {
    return url.toString();
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Resolves Studio 3D Drive folders & script URLs and persists them to
 * `localStorage['flower2u_studio3d_config']` for the embedded/standalone Studio 3D app.
 *
 * Folder priority:
 * - imageFolderId: `studio3d` -> `assets` -> `reference`
 * - musicFolderId: `studio3d_music` -> `studio3d` -> `assets`
 *
 * @param {object} [params]
 * @returns {object}
 */
export function syncStudio3DConfigToLocalStorage({
  studio3dAppUrl = '',
  studio3dMediaScriptUrl = '',
  driveFolders = [],
  assetsDriveFolderId = '',
  driveFolderId = '',
  uploadScriptUrl = ''
} = {}) {
  const folders = Array.isArray(driveFolders) ? driveFolders : [];
  const findFolderByType = (type) => {
    const match = folders.find(
      (f) => f && String(f.type || '').trim().toLowerCase() === type && String(f.folderId || '').trim()
    );
    return match ? extractDriveFolderId(match.folderId) : '';
  };

  const studio3dFolder = findFolderByType('studio3d');
  const studio3dMusicFolder = findFolderByType('studio3d_music');
  const assetsFolder = findFolderByType('assets') || extractDriveFolderId(assetsDriveFolderId);
  const referenceFolder = findFolderByType('reference') || extractDriveFolderId(driveFolderId);

  const imageFolderId = studio3dFolder || assetsFolder || referenceFolder || '';
  const musicFolderId = studio3dMusicFolder || studio3dFolder || assetsFolder || '';

  const config = {
    studio3dAppUrl: String(studio3dAppUrl || '/studio-3d-app/').trim() || '/studio-3d-app/',
    studio3dMediaScriptUrl: String(studio3dMediaScriptUrl || '').trim(),
    mediaScriptUrl: String(studio3dMediaScriptUrl || '').trim(),
    uploadScriptUrl: String(uploadScriptUrl || '').trim(),
    imageFolderId,
    musicFolderId,
    updatedAt: new Date().toISOString()
  };

  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(STUDIO3D_CONFIG_STORAGE_KEY, JSON.stringify(config));
    }
  } catch (err) {
    console.warn('Could not persist Studio 3D config to localStorage:', err);
  }

  return config;
}

/**
 * Formats a concise Thai LINE summary for a Studio 3D scene.
 * Strictly separates banknote cash face value (ยอดเงินธนบัตรในเค้กเงิน)
 * from production/craft estimate (ยอดประเมินค่าชิ้นงาน/จัดทำ).
 *
 * @param {object} scene
 * @returns {string}
 */
export function formatStudio3DLineSummary(scene) {
  if (!scene || typeof scene !== 'object') {
    return '📐 สรุปแบบจำลอง 3D — ยังไม่มีข้อมูล';
  }

  const title = String(scene.title || 'แบบจำลอง 3D Flower2U').trim();
  const code = String(scene.scene_code || scene.sceneCode || '').trim();
  const summary =
    scene.summary_json && typeof scene.summary_json === 'object'
      ? scene.summary_json
      : {};
  const dim = summary.overallDimCm || null;
  const items = Array.isArray(summary.items) ? summary.items : [];
  const totals = summary.totals || {};

  const productionTotal = Math.round(Number(totals.productionTotal) || 0);
  const banknoteTotal = Math.round(Number(totals.banknoteTotal) || 0);
  const totalBanknoteCount = Math.round(Number(totals.totalBanknoteCount) || 0);
  const banknotesByDenom = Array.isArray(totals.banknotesByDenom)
    ? totals.banknotesByDenom
    : totals.banknotesByDenom && typeof totals.banknotesByDenom === 'object'
      ? Object.entries(totals.banknotesByDenom)
          .map(([d, c]) => ({
            denom: Number(d),
            count: typeof c === 'object' ? Number(c?.count || 0) : Number(c || 0)
          }))
          .filter((x) => x.denom > 0 && x.count > 0)
          .sort((a, b) => a.denom - b.denom)
      : [];

  const lines = [
    `📐 สรุปแบบจำลอง 3D — ${title}${code ? ` [#${code}]` : ''}`
  ];

  if (dim && (Number(dim.w) > 0 || Number(dim.h) > 0 || Number(dim.d) > 0)) {
    lines.push(
      `ขนาดพื้นที่จัดวางโดยรวม: กว้าง ${Math.round(Number(dim.w) || 0)} × สูง ${Math.round(Number(dim.h) || 0)} × ลึก ${Math.round(Number(dim.d) || 0)} ซม.`
    );
  }

  lines.push('');
  lines.push('รายการองค์ประกอบ:');

  if (items.length === 0) {
    lines.push('- ยังไม่มีรายการชิ้นงานในฉาก');
  } else {
    items.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const name = String(item.name || 'ชิ้นงาน').trim();
      const specParts = [
        String(item.materialLabel || item.material || '').trim(),
        item.dimText && item.dimText !== '-' ? String(item.dimText).trim() : ''
      ].filter(Boolean);
      const specText = specParts.length > 0 ? ` (${specParts.join(', ')})` : '';
      lines.push(`${idx + 1}. ${name}${specText}`);
    });
  }

  lines.push('');
  lines.push('────────────────────────');
  lines.push(`ยอดประเมินค่าชิ้นงาน/จัดทำ: ${formatNumberTh(productionTotal)} บาท`);

  if (banknoteTotal > 0) {
    const denomDetail =
      banknotesByDenom.length > 0
        ? ` [${banknotesByDenom
            .map((d) => `แบงค์ ${formatNumberTh(d.denom)}×${formatNumberTh(d.count)} ใบ`)
            .join(', ')}]`
        : totalBanknoteCount > 0
          ? ` (รวม ${formatNumberTh(totalBanknoteCount)} ใบ)`
          : '';
    lines.push(
      `ยอดเงินธนบัตรในเค้กเงิน (แยกจากค่าจัดทำ): ${formatNumberTh(banknoteTotal)} บาท${denomDetail}`
    );
  } else {
    lines.push('ยอดเงินธนบัตรในเค้กเงิน (แยกจากค่าจัดทำ): 0 บาท');
  }

  lines.push('────────────────────────');
  lines.push('* ยอดประเมินเบื้องต้นจากแบบ 3D อาจปรับตามรายละเอียดหน้างานจริง');

  return lines.join('\n');
}

/**
 * Lists lightweight Studio 3D scene records (explicitly excluding scene_json).
 *
 * @param {{ projectId?: string | null }} [options]
 * @returns {Promise<Array<object>>}
 */
export async function listStudio3DScenes({ projectId = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return [];

  let query = client
    .from('studio3d_scenes')
    .select(STUDIO3D_LIST_COLUMNS)
    .order('updated_at', { ascending: false });

  if (projectId) {
    query = query.eq('project_id', projectId);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingTableError(error)) {
      return [];
    }
    throw toFriendlyStudio3DError(
      error,
      'ไม่สามารถโหลดรายการแบบ 3D ได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  return Array.isArray(data) ? data : [];
}

/**
 * Links or unlinks a Studio 3D scene to a Flower2U project.
 *
 * @param {string} sceneId
 * @param {string | null} projectId
 * @returns {Promise<object>}
 */
export async function updateStudio3DSceneProjectLink(sceneId, projectId) {
  if (!sceneId) {
    throw new Error('ไม่พบรหัสแบบ 3D ที่ต้องการเชื่อมโยง');
  }

  const client = await getSupabaseClient();
  if (!client) {
    throw new Error('ไม่สามารถเชื่อมต่อระบบได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
  }

  const { data, error } = await client
    .from('studio3d_scenes')
    .update({
      project_id: projectId || null,
      updated_at: new Date().toISOString()
    })
    .eq('id', sceneId)
    .select(STUDIO3D_LIST_COLUMNS)
    .single();

  if (error) {
    throw toFriendlyStudio3DError(
      error,
      'ไม่สามารถเชื่อมโยงแบบ 3D กับโปรเจกต์ได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  return data;
}

function computeNextSceneCode(existingCodes = [], offset = 0) {
  let maxNum = 0;
  for (const raw of existingCodes) {
    const code = typeof raw === 'string' ? raw : raw?.scene_code;
    const match = String(code || '').trim().match(/^(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const nextNum = maxNum + 1 + offset;
  return String(nextNum).padStart(4, '0');
}

/**
 * Creates a new initial Studio 3D scene record with sequential 4-digit scene_code.
 * Returns `{ scene: null, fallback: true }` when cloud client/table is unavailable
 * so the caller can still launch the editor in create mode cleanly.
 *
 * @param {{
 *   title: string,
 *   projectId?: string | null,
 *   templateId?: string,
 *   tags?: string[],
 *   notes?: string,
 *   userLabel?: string
 * }} [params]
 * @returns {Promise<{ scene: object | null, fallback: boolean }>}
 */
export async function createInitialStudio3DScene({
  title,
  projectId = null,
  templateId = 'blank_studio',
  tags = [],
  notes = '',
  userLabel = ''
} = {}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new Error('กรุณาระบุชื่องาน 3 มิติ');
  }

  const cleanNotes = String(notes || '').trim();
  const cleanTemplateId = String(templateId || 'blank_studio').trim() || 'blank_studio';
  const cleanProjectId = projectId ? String(projectId).trim() : null;
  const cleanUser = String(userLabel || '').trim() || null;
  const cleanTags = Array.isArray(tags)
    ? Array.from(new Set(tags.map((t) => String(t || '').trim()).filter(Boolean)))
    : [];

  const client = await getSupabaseClient();
  if (!client) {
    return { scene: null, fallback: true };
  }

  const { data: codeRows, error: codeError } = await client
    .from('studio3d_scenes')
    .select('scene_code');

  if (codeError) {
    if (isMissingTableError(codeError)) {
      return { scene: null, fallback: true };
    }
    throw toFriendlyStudio3DError(
      codeError,
      'ไม่สามารถสร้างแบบงาน 3 มิติได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const nextCode = computeNextSceneCode(codeRows || [], attempt);
    const nowIso = new Date().toISOString();

    const { data: inserted, error: insertError } = await client
      .from('studio3d_scenes')
      .insert([
        {
          scene_code: nextCode,
          title: cleanTitle,
          project_id: cleanProjectId,
          scene_json: {
            schemaVersion: 1,
            meta: {
              sceneCode: nextCode,
              title: cleanTitle,
              linkedProjectId: cleanProjectId,
              projectId: cleanProjectId,
              notes: cleanNotes,
              tags: cleanTags,
              starterTemplate: cleanTemplateId,
              unit: 'cm',
              updatedAt: nowIso
            },
            objects: []
          },
          summary_json: {
            tags: cleanTags,
            notes: cleanNotes,
            starterTemplate: cleanTemplateId,
            itemCount: 0,
            items: [],
            totals: {
              productionTotal: 0,
              banknoteTotal: 0,
              totalBanknoteCount: 0,
              banknotesByDenom: []
            }
          },
          thumbnail_drive_id: null,
          asset_drive_ids: [],
          version: 1,
          created_by: cleanUser,
          updated_by: cleanUser,
          created_at: nowIso,
          updated_at: nowIso
        }
      ])
      .select(STUDIO3D_LIST_COLUMNS)
      .single();

    if (!insertError && inserted) {
      return { scene: inserted, fallback: false };
    }

    if (isMissingTableError(insertError)) {
      return { scene: null, fallback: true };
    }

    lastError = insertError;
    if (String(insertError?.code || '') !== '23505') {
      break;
    }
  }

  throw toFriendlyStudio3DError(
    lastError,
    'ไม่สามารถสร้างแบบงาน 3 มิติได้ กรุณาลองใหม่อีกครั้ง'
  );
}

/**
 * Duplicates a Studio 3D scene by cloning its JSON and reusing existing Drive IDs
 * (zero Drive re-uploads), assigning the next sequential 4-digit scene_code.
 *
 * @param {string} sceneId
 * @param {{ userLabel?: string }} [options]
 * @returns {Promise<object>} Lightweight scene row (STUDIO3D_LIST_COLUMNS)
 */
export async function duplicateStudio3DScene(sceneId, { userLabel = '' } = {}) {
  if (!sceneId) {
    throw new Error('ไม่พบรหัสแบบ 3D ที่ต้องการทำสำเนา');
  }

  const client = await getSupabaseClient();
  if (!client) {
    throw new Error('ไม่สามารถเชื่อมต่อระบบได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
  }

  const { data: source, error: fetchError } = await client
    .from('studio3d_scenes')
    .select(
      'id,scene_code,title,project_id,scene_json,summary_json,thumbnail_drive_id,asset_drive_ids'
    )
    .eq('id', sceneId)
    .single();

  if (fetchError || !source) {
    throw toFriendlyStudio3DError(
      fetchError,
      'ไม่พบแบบ 3D ต้นฉบับสำหรับทำสำเนา กรุณาลองใหม่อีกครั้ง'
    );
  }

  const { data: codeRows, error: codeError } = await client
    .from('studio3d_scenes')
    .select('scene_code');

  if (codeError) {
    throw toFriendlyStudio3DError(
      codeError,
      'ไม่สามารถสร้างรหัสแบบ 3D ใหม่ได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  const cleanUser = String(userLabel || '').trim() || null;
  const baseTitle = String(source.title || 'แบบจำลอง 3D').trim();
  const clonedTitle = baseTitle.endsWith('(สำเนา)') ? baseTitle : `${baseTitle} (สำเนา)`;
  const assetIds = Array.isArray(source.asset_drive_ids) ? [...source.asset_drive_ids] : [];

  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const nextCode = computeNextSceneCode(codeRows || [], attempt);
    const nowIso = new Date().toISOString();
    const sourceJson =
      source.scene_json && typeof source.scene_json === 'object' ? source.scene_json : {};
    const clonedSceneJson = {
      ...sourceJson,
      meta: {
        ...(sourceJson.meta && typeof sourceJson.meta === 'object' ? sourceJson.meta : {}),
        sceneCode: nextCode,
        title: clonedTitle,
        updatedAt: nowIso
      }
    };

    const { data: inserted, error: insertError } = await client
      .from('studio3d_scenes')
      .insert([
        {
          scene_code: nextCode,
          title: clonedTitle,
          project_id: source.project_id ?? null,
          scene_json: clonedSceneJson,
          summary_json: source.summary_json && typeof source.summary_json === 'object' ? source.summary_json : {},
          thumbnail_drive_id: source.thumbnail_drive_id || null,
          asset_drive_ids: assetIds,
          version: 1,
          created_by: cleanUser,
          updated_by: cleanUser,
          created_at: nowIso,
          updated_at: nowIso
        }
      ])
      .select(STUDIO3D_LIST_COLUMNS)
      .single();

    if (!insertError && inserted) {
      return inserted;
    }

    lastError = insertError;
    if (String(insertError?.code || '') !== '23505') {
      break;
    }
  }

  throw toFriendlyStudio3DError(
    lastError,
    'ไม่สามารถทำสำเนาแบบ 3D ได้ กรุณาลองใหม่อีกครั้ง'
  );
}

/**
 * Safely deletes a Studio 3D scene and removes ONLY Drive files confirmed unused
 * by any other scene (via `studio3d_check_unused_assets` RPC with safe client-side fallback).
 *
 * @param {string} sceneId
 * @param {{ uploadScriptUrl?: string }} [options]
 * @returns {Promise<{ deletedSceneId: string, deletedDriveIds: string[], keptSharedDriveIds: string[] }>}
 */
export async function deleteStudio3DSceneSafe(sceneId, { uploadScriptUrl = '' } = {}) {
  if (!sceneId) {
    throw new Error('ไม่พบรหัสแบบ 3D ที่ต้องการลบ');
  }

  const client = await getSupabaseClient();
  if (!client) {
    throw new Error('ไม่สามารถเชื่อมต่อระบบได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
  }

  const { data: target, error: readError } = await client
    .from('studio3d_scenes')
    .select('id,thumbnail_drive_id,asset_drive_ids')
    .eq('id', sceneId)
    .maybeSingle();

  if (readError) {
    throw toFriendlyStudio3DError(
      readError,
      'ไม่สามารถตรวจสอบไฟล์ของแบบ 3D ก่อนลบได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  const candidateSet = new Set();
  if (target?.thumbnail_drive_id && String(target.thumbnail_drive_id).trim()) {
    candidateSet.add(String(target.thumbnail_drive_id).trim());
  }
  if (Array.isArray(target?.asset_drive_ids)) {
    for (const id of target.asset_drive_ids) {
      const clean = String(id || '').trim();
      if (clean) candidateSet.add(clean);
    }
  }
  const candidateIds = Array.from(candidateSet);

  let unusedIds = [];
  if (candidateIds.length > 0) {
    const rpcRes = await client.rpc('studio3d_check_unused_assets', {
      p_asset_ids: candidateIds,
      p_exclude_scene_id: sceneId
    });

    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      unusedIds = rpcRes.data
        .map((id) => String(id || '').trim())
        .filter((id) => id && candidateSet.has(id));
    } else if (isMissingRpcError(rpcRes.error)) {
      // Safe client-side fallback scan when RPC is not yet installed
      const { data: otherScenes, error: scanError } = await client
        .from('studio3d_scenes')
        .select('id,thumbnail_drive_id,asset_drive_ids')
        .neq('id', sceneId);

      if (!scanError && Array.isArray(otherScenes)) {
        const stillUsed = new Set();
        for (const row of otherScenes) {
          if (row?.thumbnail_drive_id) {
            stillUsed.add(String(row.thumbnail_drive_id).trim());
          }
          if (Array.isArray(row?.asset_drive_ids)) {
            for (const id of row.asset_drive_ids) {
              const clean = String(id || '').trim();
              if (clean) stillUsed.add(clean);
            }
          }
        }
        unusedIds = candidateIds.filter((id) => !stillUsed.has(id));
      }
    }
    // If check failed unexpectedly, keep unusedIds empty so shared Drive assets are never deleted.
  }

  const { error: deleteError } = await client
    .from('studio3d_scenes')
    .delete()
    .eq('id', sceneId);

  if (deleteError) {
    throw toFriendlyStudio3DError(
      deleteError,
      'ไม่สามารถลบแบบ 3D ได้ กรุณาลองใหม่อีกครั้ง'
    );
  }

  const unusedSet = new Set(unusedIds);
  const keptSharedDriveIds = candidateIds.filter((id) => !unusedSet.has(id));
  const deletedDriveIds = [];

  const cleanScriptUrl = String(uploadScriptUrl || '').trim();
  const isValidScriptUrl = /^https?:\/\//i.test(cleanScriptUrl);

  if (isValidScriptUrl && unusedIds.length > 0 && typeof fetch === 'function') {
    await Promise.all(
      unusedIds.map(async (fileId) => {
        try {
          const res = await fetch(cleanScriptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'deleteFile', id: fileId })
          });
          if (res?.ok) {
            deletedDriveIds.push(fileId);
          }
        } catch (err) {
          console.warn('Could not delete unused Studio 3D Drive file:', fileId, err);
        }
      })
    );
  }

  return {
    deletedSceneId: sceneId,
    deletedDriveIds,
    keptSharedDriveIds
  };
}
