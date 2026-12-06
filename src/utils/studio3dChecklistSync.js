/**
 * Studio 3D -> Project Checklist Synchronization Utilities.
 *
 * Pure helpers (sanitizeRemoteHttpsUrl, buildStudio3DChecklistItemsFromSummary,
 * mergeStudio3DChecklistItems) have zero browser/Vite/Supabase side effects
 * and are 100% Node-testable.
 */

const BANKNOTE_DENOMINATIONS = [20, 50, 100, 500, 1000];
const MAX_URL_LENGTH = 2048;

/**
 * Strictly validates a remote HTTP/HTTPS URL.
 * Rejects data:, blob:, non-http(s) schemes, malformed URLs, or strings > 2048 chars.
 *
 * @param {unknown} url
 * @returns {string}
 */
export function sanitizeRemoteHttpsUrl(url) {
  if (!url) return '';
  const raw =
    typeof url === 'string'
      ? url
      : typeof url === 'object'
        ? (url.url ?? url.src ?? '')
        : '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return '';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) return '';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return trimmed;
  } catch {
    return '';
  }
}

function collectSanitizedUrls(...sources) {
  const seen = new Set();
  const out = [];
  const push = (candidate) => {
    if (!candidate) return;
    if (Array.isArray(candidate)) {
      for (const entry of candidate) push(entry);
      return;
    }
    const clean = sanitizeRemoteHttpsUrl(candidate);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };
  for (const src of sources) push(src);
  return out;
}

function normalizePositiveInt(value, fallback = 1) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function isItemReadyStatus(item) {
  if (!item) return false;
  if (typeof item.status === 'string') {
    return item.status.trim().toLowerCase() === 'ready';
  }
  return Boolean(item.is_checked);
}

function extractBanknotesByDenom(totals) {
  const counts = new Map();
  const raw = totals?.banknotesByDenom;

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const denom = Number(entry.denom ?? entry.denomination ?? 0);
      const count = Math.round(Number(entry.count ?? entry.quantity ?? 0));
      if (BANKNOTE_DENOMINATIONS.includes(denom) && count > 0) {
        counts.set(denom, (counts.get(denom) || 0) + count);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const denom of BANKNOTE_DENOMINATIONS) {
      const val = raw[denom] ?? raw[String(denom)];
      const count =
        val && typeof val === 'object'
          ? Math.round(Number(val.count ?? val.quantity ?? 0))
          : Math.round(Number(val ?? 0));
      if (count > 0) {
        counts.set(denom, count);
      }
    }
  }

  return counts;
}

function buildItemNotes(item, sceneCode) {
  const parts = [];
  const material = String(item?.materialLabel || item?.material || '').trim();
  const dimText = String(item?.dimText || '').trim();
  const circumferenceCm = Number(item?.circumferenceCm || 0);
  const perimeterCm = Number(item?.perimeterCm || 0);
  const areaSqm = Number(item?.areaSqm || 0);
  const qtyText = String(item?.qtyText || '').trim();

  if (material) parts.push(material);

  if (dimText && dimText !== '-') {
    let dimDisplay = dimText;
    if (circumferenceCm > 0 && !dimDisplay.includes('รอบวง')) {
      dimDisplay = `${dimDisplay} (รอบวง ${circumferenceCm} ซม.)`;
    } else if (perimeterCm > 0 && !dimDisplay.includes('รอบ 4 ด้าน')) {
      dimDisplay = `${dimDisplay} (รอบ 4 ด้าน ${perimeterCm} ซม.)`;
    }
    parts.push(dimDisplay);
  } else if (circumferenceCm > 0) {
    parts.push(`รอบวง ${circumferenceCm} ซม.`);
  } else if (perimeterCm > 0) {
    parts.push(`รอบ 4 ด้าน ${perimeterCm} ซม.`);
  }

  if (areaSqm > 0) {
    const areaPart = `${areaSqm} ตร.ม.`;
    if (!parts.some((p) => p.includes(areaPart))) {
      parts.push(areaPart);
    }
  } else if (qtyText && !parts.includes(qtyText)) {
    parts.push(qtyText);
  }

  if (Array.isArray(item?.tierBreakdown) && item.tierBreakdown.length > 0) {
    const tierSummary = item.tierBreakdown
      .map((tier) => {
        const tierNo = tier?.tierNumber ?? '';
        const dia = tier?.diameterCm ?? 0;
        const h = tier?.heightCm ?? 0;
        const wrap =
          tier?.banknoteCount > 0 && tier?.banknoteDenom
            ? `แบงค์ ${tier.banknoteDenom}×${tier.banknoteCount} ใบ`
            : tier?.wrapLabel || '';
        return `ชั้น ${tierNo}: Ø${dia}×${h} ซม.${wrap ? ` (${wrap})` : ''}`;
      })
      .join(', ');
    if (tierSummary) parts.push(tierSummary);
  }

  if (sceneCode) {
    parts.push(`Studio 3D #${sceneCode}`);
  }

  return parts.join(' • ');
}

function makeTempStudio3DId(key, usedIds) {
  const safe = String(key || 'item')
    .replace(/[^a-zA-Z0-9:_-]+/g, '_')
    .slice(0, 64);
  let candidate = `tmp-s3d-${safe}`;
  let suffix = 1;
  while (usedIds && usedIds.has(candidate)) {
    candidate = `tmp-s3d-${safe}-${suffix++}`;
  }
  if (usedIds) usedIds.add(candidate);
  return candidate;
}

/**
 * Deterministically builds Studio 3D checklist items from a scene's `summary_json`.
 * Never includes pricing or financial amounts (non-financial production checklist).
 *
 * @param {object} scene
 * @param {{ perObjectImageUrls?: Record<string, string | string[]> }} [options]
 * @returns {Array<object>}
 */
export function buildStudio3DChecklistItemsFromSummary(
  scene,
  { perObjectImageUrls = {} } = {}
) {
  if (!scene || typeof scene !== 'object') return [];
  const summary =
    scene.summary_json && typeof scene.summary_json === 'object'
      ? scene.summary_json
      : scene.summary && typeof scene.summary === 'object'
        ? scene.summary
        : {};

  const sceneId = String(scene.id || '').trim();
  const sceneCode = String(scene.scene_code || scene.sceneCode || '').trim();
  const imageMap =
    perObjectImageUrls && typeof perObjectImageUrls === 'object'
      ? perObjectImageUrls
      : {};

  const result = [];
  const usedIds = new Set();

  const rawItems = Array.isArray(summary.items) ? summary.items : [];
  if (rawItems.length > 0) {
    rawItems.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const itemKey = String(item.id || item.objectId || item.key || `item_${idx}`).trim();
      const name = String(item.name || item.label || 'ชิ้นงาน 3D').trim();
      const material = String(item.materialLabel || item.material || '').trim();
      const description =
        material && !name.toLowerCase().includes(material.toLowerCase())
          ? `${name} (${material})`
          : name;

      const qty = normalizePositiveInt(item.quantity ?? item.qty ?? 1, 1);
      const unit = String(
        item.unit || (item.type === 'light' ? 'จุด' : 'ชิ้น')
      ).trim();

      const imageUrls = collectSanitizedUrls(
        imageMap[itemKey],
        item.id && item.id !== itemKey ? imageMap[item.id] : null,
        item.imageUrl,
        item.image_url,
        item.imageUrls,
        item.image_urls
      );

      const notes = buildItemNotes(item, sceneCode);
      const sortOrder = result.length;

      result.push({
        id: makeTempStudio3DId(`obj-${itemKey}`, usedIds),
        parent_id: null,
        section: 'production',
        item_kind: 'task',
        description,
        quantity: qty,
        required_qty: qty,
        unit,
        denomination: null,
        unit_code: null,
        status: 'todo',
        is_checked: false,
        notes,
        image_urls: imageUrls,
        sort_order: sortOrder,
        metadata: {
          source_type: 'studio3d',
          source_ref_id: `studio3d:obj:${itemKey}`,
          studio3d_object_id: itemKey,
          studio3d_scene_id: sceneId,
          studio3d_scene_code: sceneCode,
          ...(item.type ? { studio3d_item_type: item.type } : {}),
          section: 'production',
          item_kind: 'task',
          sort_order: sortOrder,
          image_urls: imageUrls
        }
      });
    });
  } else if (Array.isArray(summary.materialsSummary) && summary.materialsSummary.length > 0) {
    summary.materialsSummary.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      if (String(entry.category || '').toLowerCase() === 'banknote') return;
      const itemKey = String(entry.key || `mat_${idx}`).trim();
      const label = String(entry.label || 'วัสดุ 3D').trim();
      const specParts = [
        String(entry.specText || '').trim(),
        String(entry.qtyText || '').trim(),
        sceneCode ? `Studio 3D #${sceneCode}` : ''
      ].filter(Boolean);

      const imageUrls = collectSanitizedUrls(
        imageMap[itemKey],
        entry.imageUrl,
        entry.image_url,
        entry.imageUrls,
        entry.image_urls
      );
      const sortOrder = result.length;

      result.push({
        id: makeTempStudio3DId(`obj-${itemKey}`, usedIds),
        parent_id: null,
        section: 'production',
        item_kind: 'task',
        description: label,
        quantity: 1,
        required_qty: 1,
        unit: 'ชุด',
        denomination: null,
        unit_code: null,
        status: 'todo',
        is_checked: false,
        notes: specParts.join(' • '),
        image_urls: imageUrls,
        sort_order: sortOrder,
        metadata: {
          source_type: 'studio3d',
          source_ref_id: `studio3d:obj:${itemKey}`,
          studio3d_object_id: itemKey,
          studio3d_scene_id: sceneId,
          studio3d_scene_code: sceneCode,
          section: 'production',
          item_kind: 'task',
          sort_order: sortOrder,
          image_urls: imageUrls
        }
      });
    });
  }

  // Banknote items strictly by denomination (20, 50, 100, 500, 1000) with count > 0
  const banknoteCounts = extractBanknotesByDenom(summary.totals);
  for (const denom of BANKNOTE_DENOMINATIONS) {
    const count = banknoteCounts.get(denom) || 0;
    if (count <= 0) continue;
    const denomKey = `banknote:${denom}`;
    const sortOrder = result.length;
    const imageUrls = collectSanitizedUrls(imageMap[denomKey]);

    result.push({
      id: makeTempStudio3DId(`banknote-${denom}`, usedIds),
      parent_id: null,
      section: 'production',
      item_kind: 'banknote',
      description: `ธนบัตร ${denom} บาท`,
      quantity: count,
      required_qty: count,
      unit: 'ใบ',
      denomination: denom,
      unit_code: null,
      status: 'todo',
      is_checked: false,
      notes: sceneCode ? `ธนบัตรสำหรับจัดทำจาก Studio 3D #${sceneCode}` : 'ธนบัตรสำหรับจัดทำจาก Studio 3D',
      image_urls: imageUrls,
      sort_order: sortOrder,
      metadata: {
        source_type: 'studio3d',
        source_ref_id: `studio3d:${denomKey}`,
        studio3d_object_id: denomKey,
        studio3d_scene_id: sceneId,
        studio3d_scene_code: sceneCode,
        section: 'production',
        item_kind: 'banknote',
        denomination: denom,
        sort_order: sortOrder,
        image_urls: imageUrls
      }
    });
  }

  return result;
}

function getStudio3DMatchKeys(item) {
  const keys = [];
  const objId = item?.metadata?.studio3d_object_id;
  if (objId !== undefined && objId !== null && String(objId).trim() !== '') {
    keys.push(String(objId).trim());
  }
  const refId = item?.metadata?.source_ref_id;
  if (refId !== undefined && refId !== null && String(refId).trim() !== '') {
    const cleanRef = String(refId).trim();
    if (!keys.includes(cleanRef)) keys.push(cleanRef);
  }
  return keys;
}

function isStudio3DItem(item) {
  return String(item?.metadata?.source_type || '').trim().toLowerCase() === 'studio3d';
}

/**
 * Merges incoming Studio 3D checklist items into existing project checklist items
 * without losing manual items, staff checkmarks, audit stamps, or manual photos.
 *
 * @param {Array<object>} [existingItems=[]]
 * @param {Array<object>} [incomingItems=[]]
 * @returns {{
 *   items: Array<object>,
 *   stats: { preservedCheckedCount: number, updatedCount: number, addedCount: number, removedCount: number }
 * }}
 */
export function mergeStudio3DChecklistItems(existingItems = [], incomingItems = []) {
  const safeExisting = Array.isArray(existingItems)
    ? existingItems.filter((it) => it && typeof it === 'object' && !it.is_deleted)
    : [];
  const safeIncoming = Array.isArray(incomingItems)
    ? incomingItems.filter((it) => it && typeof it === 'object')
    : [];

  // Index existing studio3d items by match key(s)
  const existingStudioByKey = new Map();
  const existingStudioIds = new Set();

  for (const item of safeExisting) {
    if (!isStudio3DItem(item)) continue;
    if (item.id) existingStudioIds.add(item.id);
    for (const key of getStudio3DMatchKeys(item)) {
      if (!existingStudioByKey.has(key)) {
        existingStudioByKey.set(key, item);
      }
    }
  }

  // Match incoming items to existing studio3d items
  const matchedExistingIdToIncoming = new Map();
  const unmatchedIncoming = [];

  for (const incoming of safeIncoming) {
    const keys = getStudio3DMatchKeys(incoming);
    let matchedExisting = null;
    for (const key of keys) {
      const candidate = existingStudioByKey.get(key);
      if (candidate && !matchedExistingIdToIncoming.has(candidate.id)) {
        matchedExisting = candidate;
        break;
      }
    }
    if (matchedExisting) {
      matchedExistingIdToIncoming.set(matchedExisting.id, incoming);
    } else {
      unmatchedIncoming.push(incoming);
    }
  }

  // Identify removed studio3d items + transitively orphaned children
  const removedIds = new Set();
  for (const id of existingStudioIds) {
    if (!matchedExistingIdToIncoming.has(id)) {
      removedIds.add(id);
    }
  }

  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const item of safeExisting) {
      if (!item.id || removedIds.has(item.id)) continue;
      if (item.parent_id && removedIds.has(item.parent_id)) {
        removedIds.add(item.id);
        expanded = true;
      }
    }
  }

  let preservedCheckedCount = 0;
  let updatedCount = 0;
  let addedCount = 0;
  const removedCount = removedIds.size;

  const usedIds = new Set();
  const merged = [];

  for (const existing of safeExisting) {
    if (existing.id && removedIds.has(existing.id)) {
      continue;
    }

    if (!isStudio3DItem(existing)) {
      // Preserve 100% of non-studio3d items untouched (clone shallowly for sequential sort_order)
      if (existing.id) usedIds.add(existing.id);
      merged.push({
        ...existing,
        metadata: existing.metadata && typeof existing.metadata === 'object'
          ? { ...existing.metadata }
          : {}
      });
      continue;
    }

    const incoming = matchedExistingIdToIncoming.get(existing.id);
    if (!incoming) continue;

    if (existing.id) usedIds.add(existing.id);
    const preservedReady = isItemReadyStatus(existing);
    const preservedStatus = preservedReady ? 'ready' : 'todo';

    if (preservedReady) {
      preservedCheckedCount += 1;
    }
    updatedCount += 1;

    const existingMeta =
      existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
    const incomingMeta =
      incoming.metadata && typeof incoming.metadata === 'object' ? incoming.metadata : {};

    const mergedImageUrls = collectSanitizedUrls(
      existing.image_urls,
      existingMeta.image_urls,
      existing.image_url,
      incoming.image_urls,
      incomingMeta.image_urls,
      incoming.image_url
    );

    const mergedMeta = {
      ...existingMeta,
      ...incomingMeta,
      source_type: 'studio3d',
      image_urls: mergedImageUrls
    };

    // Explicitly preserve staff check/uncheck audit fields in metadata
    for (const auditField of ['checked_by', 'checked_at', 'unchecked_by', 'unchecked_at']) {
      if (existingMeta[auditField] !== undefined) {
        mergedMeta[auditField] = existingMeta[auditField];
      } else {
        delete mergedMeta[auditField];
      }
    }

    const nextQty = normalizePositiveInt(
      incoming.required_qty ?? incoming.quantity ?? existing.required_qty ?? existing.quantity ?? 1,
      1
    );
    const nextDenom =
      incoming.denomination !== undefined
        ? incoming.denomination
        : (existing.denomination ?? null);

    merged.push({
      ...existing,
      id: existing.id,
      parent_id: existing.parent_id ?? null,
      section: incoming.section || existing.section || 'production',
      item_kind: incoming.item_kind || existing.item_kind || 'task',
      description: incoming.description ?? existing.description ?? '',
      quantity: nextQty,
      required_qty: nextQty,
      unit: incoming.unit ?? existing.unit ?? 'ชิ้น',
      denomination: nextDenom,
      status: preservedStatus,
      is_checked: preservedReady,
      notes: incoming.notes ?? existing.notes ?? '',
      image_urls: mergedImageUrls,
      metadata: mergedMeta
    });
  }

  // Append newly added Studio 3D items
  unmatchedIncoming.forEach((incoming, idx) => {
    const incomingMeta =
      incoming.metadata && typeof incoming.metadata === 'object' ? incoming.metadata : {};
    const cleanImageUrls = collectSanitizedUrls(
      incoming.image_urls,
      incomingMeta.image_urls,
      incoming.image_url
    );

    const rawId = typeof incoming.id === 'string' ? incoming.id.trim() : '';
    let assignedId =
      rawId && rawId.startsWith('tmp-s3d-') && !usedIds.has(rawId)
        ? rawId
        : makeTempStudio3DId(
            incomingMeta.studio3d_object_id || incomingMeta.source_ref_id || `new-${idx}`,
            usedIds
          );
    usedIds.add(assignedId);

    const qty = normalizePositiveInt(incoming.required_qty ?? incoming.quantity ?? 1, 1);
    addedCount += 1;

    merged.push({
      ...incoming,
      id: assignedId,
      parent_id: incoming.parent_id ?? null,
      section: incoming.section || incomingMeta.section || 'production',
      item_kind: incoming.item_kind || incomingMeta.item_kind || 'task',
      description: incoming.description || 'รายการ 3D',
      quantity: qty,
      required_qty: qty,
      unit: incoming.unit || 'ชิ้น',
      denomination: incoming.denomination ?? null,
      status: 'todo',
      is_checked: false,
      notes: incoming.notes || '',
      image_urls: cleanImageUrls,
      metadata: {
        ...incomingMeta,
        source_type: 'studio3d',
        image_urls: cleanImageUrls
      }
    });
  });

  // Normalize sequential sort_order + metadata.sort_order across all final items
  const normalizedItems = merged.map((item, idx) => ({
    ...item,
    sort_order: idx,
    metadata: {
      ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}),
      sort_order: idx
    }
  }));

  return {
    items: normalizedItems,
    stats: {
      preservedCheckedCount,
      updatedCount,
      addedCount,
      removedCount
    }
  };
}

/**
 * Syncs a Studio 3D scene's summary into the linked project's checklist document
 * while preserving manual items and existing staff readiness checkmarks.
 *
 * @param {{
 *   scene: object,
 *   projectId: string,
 *   projectName?: string,
 *   perObjectImageUrls?: Record<string, string | string[]>
 * }} params
 * @returns {Promise<{ document: object | null, items: Array<object>, stats: object }>}
 */
export async function syncStudio3DSceneToProjectChecklist({
  scene,
  projectId,
  projectName = '',
  perObjectImageUrls = {}
} = {}) {
  if (!projectId) {
    throw new Error('กรุณาเลือกโปรเจกต์ที่ต้องการซิงก์เช็กลิสต์');
  }
  if (!scene || typeof scene !== 'object') {
    throw new Error('ไม่พบข้อมูลแบบ 3D สำหรับซิงก์เช็กลิสต์');
  }

  const {
    loadChecklistDocumentsLocalFirst,
    loadChecklistDetailLocalFirst,
    saveChecklistDocumentSync
  } = await import('../services/checklistService.js');

  const docs = await loadChecklistDocumentsLocalFirst(null, { force: false });
  const existingDoc = (Array.isArray(docs) ? docs : []).find(
    (doc) => doc && String(doc.project_id || '') === String(projectId)
  );

  let baseDoc = null;
  let existingItems = [];

  if (existingDoc?.id) {
    const detail = await loadChecklistDetailLocalFirst(existingDoc.id, null, { force: true });
    baseDoc = detail?.document || existingDoc;
    existingItems = Array.isArray(detail?.items) ? detail.items : [];
  }

  const incomingItems = buildStudio3DChecklistItemsFromSummary(scene, {
    perObjectImageUrls
  });
  const { items: mergedItems, stats } = mergeStudio3DChecklistItems(
    existingItems,
    incomingItems
  );

  const cleanProjectName = String(projectName || '').trim();
  const cleanSceneTitle = String(scene.title || '').trim();
  const fallbackTitle = cleanProjectName
    ? `เช็กลิสต์งาน ${cleanProjectName}`
    : cleanSceneTitle
      ? `เช็กลิสต์ ${cleanSceneTitle}`
      : 'เช็กลิสต์เตรียมงาน 3D';

  const mergedPayload = {
    ...(baseDoc?.id ? { id: baseDoc.id } : {}),
    ...(baseDoc?.doc_number ? { doc_number: baseDoc.doc_number } : {}),
    ...(baseDoc?.version != null ? { version: baseDoc.version } : {}),
    title: baseDoc?.title || fallbackTitle,
    project_id: projectId,
    notes: baseDoc?.notes || '',
    status: baseDoc?.status || 'ACTIVE',
    metadata: {
      ...(baseDoc?.metadata && typeof baseDoc.metadata === 'object' ? baseDoc.metadata : {}),
      auto_sync_support: true,
      last_studio3d_sync_at: new Date().toISOString(),
      last_studio3d_scene_id: scene.id || null,
      last_studio3d_scene_code: scene.scene_code || null
    },
    items: mergedItems
  };

  const saved = await saveChecklistDocumentSync(mergedPayload);

  return {
    document: saved?.document || baseDoc,
    items: Array.isArray(saved?.items) ? saved.items : mergedItems,
    stats
  };
}
