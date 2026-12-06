/**
 * Pure, Node-safe BOM -> Project Checklist builder and Smart Diff Merger.
 * Preserves staff-checked statuses, non-Studio3D items, and parent/child FK integrity.
 */

const BANKNOTE_DENOMS = [20, 50, 100, 500, 1000];

/**
 * Allows only remote http(s) URLs up to 2048 chars.
 * Strictly rejects `data:`, `blob:`, `javascript:`, or malformed URLs.
 */
export function sanitizeRemoteHttpsUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return '';
  if (/^(data:|blob:|javascript:)/i.test(trimmed)) return '';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function sanitizeUrlList(rawUrls) {
  const list = Array.isArray(rawUrls) ? rawUrls : rawUrls ? [rawUrls] : [];
  const out = [];
  const seen = new Set();
  for (const candidate of list) {
    const safe = sanitizeRemoteHttpsUrl(candidate);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      out.push(safe);
    }
  }
  return out;
}

function resolveUnitForBomItem(item) {
  switch (item?.type) {
    case 'png_board':
      return 'แผ่น';
    case 'money_cake':
      return 'ชุด';
    case 'floral':
      return 'กอ';
    case 'light':
      return 'จุด';
    case 'primitive':
      if (String(item?.shape || '').startsWith('table_')) return 'ตัว';
      return item?.shape === 'carpet' ? 'ผืน' : 'ชิ้น';
    default:
      return 'รายการ';
  }
}

function buildBomItemDescription(item) {
  const name = String(item?.name || 'ชิ้นงาน 3D').trim();
  const material = String(item?.materialLabel || '').trim();
  const dim = String(item?.dimText || '').trim();

  const detailParts = [];
  if (material && material !== name) {
    detailParts.push(material);
  }
  if (dim && dim !== '-') {
    detailParts.push(dim);
  }

  const circ = Number(item?.circumferenceCm || item?.baseCircumferenceCm || 0);
  if (circ > 0 && !dim.includes('รอบวง') && !dim.includes('รอบฐาน')) {
    detailParts.push(`รอบวง ${circ} ซม.`);
  }

  return detailParts.length > 0 ? `${name} (${detailParts.join(' • ')})` : name;
}

function buildBomItemNotes(item, sceneCode, title) {
  const parts = [];

  if (item?.type === 'money_cake' && Array.isArray(item.tierBreakdown) && item.tierBreakdown.length > 0) {
    const tierText = item.tierBreakdown
      .map((t) => `ชั้น ${t.tierNumber}: Ø${t.diameterCm}×${t.heightCm} ซม. (รอบวง ${t.circumferenceCm} ซม.)`)
      .join(' | ');
    parts.push(tierText);
    if (item.acrylicEnabled) {
      parts.push('พร้อมกล่องอะคริลิกใส');
    }
  } else if (item?.qtyText) {
    parts.push(`ปริมาณวัสดุ: ${item.qtyText}`);
  }

  const tag = title ? `แบบ 3D #${sceneCode} (${title})` : `แบบ 3D #${sceneCode}`;
  parts.push(tag);
  return parts.join(' • ');
}

function resolveBanknoteCountByDenom(banknotesByDenom, denom) {
  if (Array.isArray(banknotesByDenom)) {
    const found = banknotesByDenom.find((entry) => Number(entry?.denom) === denom);
    if (!found) return { count: 0, amount: 0 };
    const count = Math.max(0, Math.floor(Number(found.count) || 0));
    const amount = Number(found.amount) > 0 ? Number(found.amount) : count * denom;
    return { count, amount };
  }

  if (banknotesByDenom && typeof banknotesByDenom === 'object') {
    const raw = banknotesByDenom[denom] ?? banknotesByDenom[String(denom)];
    const count = Math.max(
      0,
      Math.floor(typeof raw === 'object' ? Number(raw?.count) || 0 : Number(raw) || 0)
    );
    return { count, amount: count * denom };
  }

  return { count: 0, amount: 0 };
}

function shouldIncludeMaterialSummaryEntry(entry) {
  if (!entry || !entry.key) return false;
  const cat = String(entry.category || '').toLowerCase();
  const key = String(entry.key || '');
  if (cat === 'banknote' || cat === 'cake') return false;
  // Skip 1:1 per-object structure rows already itemized in bom.items, keeping carpet & grouped stands
  if (cat === 'structure' && key.startsWith('structure_') && key !== 'structure_carpet') {
    return false;
  }
  return true;
}

/**
 * Builds normalized top-level checklist items from a Studio 3D BOM calculation.
 */
export function buildStudio3DChecklistItemsFromBom({
  sceneId = null,
  sceneCode = '0001',
  title = '',
  bom,
  perObjectImageUrls = {},
} = {}) {
  const safeBom = bom && typeof bom === 'object' ? bom : {};
  const safeSceneCode = String(sceneCode || '0001').trim() || '0001';
  const safeSceneId = sceneId ? String(sceneId) : '';
  const safeTitle = String(title || '').trim();
  const photoMap = perObjectImageUrls && typeof perObjectImageUrls === 'object' ? perObjectImageUrls : {};

  const result = [];

  // 1. Itemized 3D objects from bom.items
  const bomItems = Array.isArray(safeBom.items) ? safeBom.items : [];
  for (const item of bomItems) {
    if (!item || !item.id || item.visible === false) continue;
    if (item.quantity === 0 || item.qty === 0) continue;

    const objId = String(item.id);
    const cleanPhotos = sanitizeUrlList(photoMap[objId]);
    const qty = Math.max(1, Number(item.quantity ?? item.qty ?? 1) || 1);
    const unit = resolveUnitForBomItem(item);

    result.push({
      section: 'production',
      item_kind: 'task',
      status: 'todo',
      description: buildBomItemDescription(item),
      quantity: qty,
      required_qty: qty,
      unit,
      notes: buildBomItemNotes(item, safeSceneCode, safeTitle),
      image_urls: cleanPhotos,
      metadata: {
        source_type: 'studio3d',
        source_ref_id: `studio3d:obj:${objId}`,
        studio3d_object_id: objId,
        studio3d_scene_id: safeSceneId,
        studio3d_scene_code: safeSceneCode,
        section: 'production',
        item_kind: 'task',
        image_urls: cleanPhotos,
      },
    });
  }

  // 2. Banknote denominations from bom.totals.banknotesByDenom
  const banknotesByDenom = safeBom?.totals?.banknotesByDenom;
  for (const denom of BANKNOTE_DENOMS) {
    const { count, amount } = resolveBanknoteCountByDenom(banknotesByDenom, denom);
    if (count <= 0) continue;

    result.push({
      section: 'production',
      item_kind: 'banknote',
      status: 'todo',
      denomination: denom,
      description: `ธนบัตร ${denom} บาท (เค้กเงิน 3D — ${count} ใบ = ฿${amount.toLocaleString()})`,
      quantity: count,
      required_qty: count,
      unit: 'ใบ',
      notes: `เตรียมธนบัตรสำหรับม้วนเค้กเงิน • แบบ 3D #${safeSceneCode}`,
      image_urls: [],
      metadata: {
        source_type: 'studio3d',
        source_ref_id: `studio3d:banknote:${denom}`,
        studio3d_object_id: `banknote:${denom}`,
        studio3d_scene_id: safeSceneId,
        studio3d_scene_code: safeSceneCode,
        section: 'production',
        item_kind: 'banknote',
        denomination: denom,
        image_urls: [],
      },
    });
  }

  // 3. Consolidated material prep summaries (foam sqm, floral bundles, lighting watts, stands, carpet)
  const materialsSummary = Array.isArray(safeBom.materialsSummary) ? safeBom.materialsSummary : [];
  for (const entry of materialsSummary) {
    if (!shouldIncludeMaterialSummaryEntry(entry)) continue;

    const key = String(entry.key).trim();
    const label = String(entry.label || 'วัสดุเตรียมงาน').trim();
    const qtyText = String(entry.qtyText || '').trim();
    const specText = String(entry.specText || '').trim();

    const description = qtyText ? `สรุปวัสดุ: ${label} — ${qtyText}` : `สรุปวัสดุ: ${label}`;
    const notes = [specText, `แบบ 3D #${safeSceneCode}`].filter(Boolean).join(' • ');

    result.push({
      section: 'production',
      item_kind: 'task',
      status: 'todo',
      description,
      quantity: 1,
      required_qty: 1,
      unit: 'ชุด',
      notes,
      image_urls: [],
      metadata: {
        source_type: 'studio3d',
        source_ref_id: `studio3d:mat:${key}`,
        studio3d_object_id: `mat:${key}`,
        studio3d_scene_id: safeSceneId,
        studio3d_scene_code: safeSceneCode,
        section: 'production',
        item_kind: 'task',
        image_urls: [],
      },
    });
  }

  return result;
}

function getStudio3DMatchKey(item) {
  const meta = item?.metadata && typeof item.metadata === 'object' ? item.metadata : {};
  if (meta.studio3d_object_id) return String(meta.studio3d_object_id);
  if (meta.source_ref_id) return String(meta.source_ref_id);
  return '';
}

function makeTempStudio3DId(item, fallbackIdx, usedIds) {
  const rawKey = getStudio3DMatchKey(item) || `item_${fallbackIdx}`;
  const slug = rawKey.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || `item-${fallbackIdx}`;
  let candidate = `tmp-s3d-${slug}`;
  let suffix = 1;
  while (usedIds.has(candidate)) {
    candidate = `tmp-s3d-${slug}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function isReadyStatus(item) {
  if (!item) return false;
  if (typeof item.status === 'string') {
    return item.status.trim().toLowerCase() === 'ready';
  }
  return Boolean(item.is_checked);
}

/**
 * Merges incoming Studio 3D checklist items with existing checklist items:
 * - Preserves 100% of non-Studio3D items intact
 * - Matches existing Studio 3D items by `studio3d_object_id` / `source_ref_id`,
 *   preserving their UUID `id`, `status` ('ready'|'todo'), and check audit metadata
 * - Merges deduplicated sanitized remote `image_urls`
 * - Drops removed Studio 3D items AND any orphaned children referencing dropped parents (prevents FK 23503)
 * - Assigns sequential `sort_order` + `metadata.sort_order`
 */
export function mergeStudio3DChecklistItems(existingItems = [], incomingItems = []) {
  const safeExisting = Array.isArray(existingItems) ? existingItems.filter(Boolean) : [];
  const safeIncoming = Array.isArray(incomingItems) ? incomingItems.filter(Boolean) : [];

  const preservedManualItems = [];
  const existingStudioItems = [];
  const existingByObjId = new Map();
  const existingBySourceRef = new Map();
  const usedIds = new Set();

  for (const item of safeExisting) {
    if (item.id) usedIds.add(String(item.id));
    const sourceType = item?.metadata?.source_type;
    if (sourceType !== 'studio3d') {
      const cleanUrls = sanitizeUrlList(
        Array.isArray(item.image_urls) ? item.image_urls : item.metadata?.image_urls
      );
      preservedManualItems.push({
        ...item,
        image_urls: cleanUrls,
        metadata: {
          ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}),
          image_urls: cleanUrls,
        },
      });
    } else {
      existingStudioItems.push(item);
      const objId = item.metadata?.studio3d_object_id ? String(item.metadata.studio3d_object_id) : '';
      const refId = item.metadata?.source_ref_id ? String(item.metadata.source_ref_id) : '';
      if (objId && !existingByObjId.has(objId)) {
        existingByObjId.set(objId, item);
      }
      if (refId && !existingBySourceRef.has(refId)) {
        existingBySourceRef.set(refId, item);
      }
    }
  }

  const matchedExistingIds = new Set();
  const mergedStudioItems = [];
  let preservedCheckedCount = 0;
  let updatedCount = 0;
  let addedCount = 0;

  for (let i = 0; i < safeIncoming.length; i += 1) {
    const incoming = safeIncoming[i];
    const inMeta = incoming.metadata && typeof incoming.metadata === 'object' ? incoming.metadata : {};
    const objId = inMeta.studio3d_object_id ? String(inMeta.studio3d_object_id) : '';
    const refId = inMeta.source_ref_id ? String(inMeta.source_ref_id) : '';

    let matched =
      (objId ? existingByObjId.get(objId) : null) ||
      (refId ? existingBySourceRef.get(refId) : null) ||
      null;

    if (matched && matched.id && matchedExistingIds.has(String(matched.id))) {
      matched = null;
    }

    const incomingUrls = sanitizeUrlList(
      Array.isArray(incoming.image_urls) ? incoming.image_urls : inMeta.image_urls
    );

    if (matched) {
      if (matched.id) matchedExistingIds.add(String(matched.id));
      const existingMeta = matched.metadata && typeof matched.metadata === 'object' ? matched.metadata : {};
      const existingUrls = sanitizeUrlList(
        Array.isArray(matched.image_urls) ? matched.image_urls : existingMeta.image_urls
      );
      const mergedUrls = sanitizeUrlList([...existingUrls, ...incomingUrls]);

      const ready = isReadyStatus(matched);
      if (ready) preservedCheckedCount += 1;
      updatedCount += 1;

      const auditFields = {};
      for (const auditKey of ['checked_by', 'checked_at', 'unchecked_by', 'unchecked_at']) {
        if (existingMeta[auditKey] !== undefined) {
          auditFields[auditKey] = existingMeta[auditKey];
        } else if (matched[auditKey] !== undefined) {
          auditFields[auditKey] = matched[auditKey];
        }
      }

      const nextMeta = {
        ...existingMeta,
        ...inMeta,
        ...auditFields,
        source_type: 'studio3d',
        section: incoming.section || inMeta.section || existingMeta.section || 'production',
        item_kind: incoming.item_kind || inMeta.item_kind || existingMeta.item_kind || 'task',
        image_urls: mergedUrls,
      };

      const updatedItem = {
        ...matched,
        id: matched.id,
        parent_id: matched.parent_id ?? null,
        section: incoming.section || matched.section || 'production',
        item_kind: incoming.item_kind || matched.item_kind || 'task',
        status: ready ? 'ready' : 'todo',
        description: incoming.description ?? matched.description ?? '',
        quantity: incoming.quantity ?? matched.quantity ?? 1,
        required_qty: incoming.required_qty ?? incoming.quantity ?? matched.required_qty ?? 1,
        unit: incoming.unit ?? matched.unit ?? null,
        notes: incoming.notes ?? matched.notes ?? null,
        image_urls: mergedUrls,
        metadata: nextMeta,
      };

      if (incoming.denomination !== undefined) {
        updatedItem.denomination = incoming.denomination;
      } else if (matched.denomination !== undefined) {
        updatedItem.denomination = matched.denomination;
      }

      mergedStudioItems.push(updatedItem);
    } else {
      addedCount += 1;
      const tempId = makeTempStudio3DId(incoming, i, usedIds);
      const nextMeta = {
        ...inMeta,
        source_type: 'studio3d',
        section: incoming.section || inMeta.section || 'production',
        item_kind: incoming.item_kind || inMeta.item_kind || 'task',
        image_urls: incomingUrls,
      };

      const newItem = {
        ...incoming,
        id: tempId,
        parent_id: incoming.parent_id ?? null,
        section: incoming.section || 'production',
        item_kind: incoming.item_kind || 'task',
        status: 'todo',
        quantity: incoming.quantity ?? 1,
        required_qty: incoming.required_qty ?? incoming.quantity ?? 1,
        unit: incoming.unit ?? null,
        notes: incoming.notes ?? null,
        image_urls: incomingUrls,
        metadata: nextMeta,
      };

      mergedStudioItems.push(newItem);
    }
  }

  // Track dropped Studio 3D IDs and cascade-drop any orphaned children to prevent FK 23503
  const droppedIds = new Set();
  let removedCount = 0;
  for (const oldStudio of existingStudioItems) {
    const oldId = oldStudio.id ? String(oldStudio.id) : '';
    if (!oldId || !matchedExistingIds.has(oldId)) {
      removedCount += 1;
      if (oldId) droppedIds.add(oldId);
    }
  }

  let combined = [...preservedManualItems, ...mergedStudioItems];

  // Cascade removal of any child item whose parent_id was dropped
  let pruned = true;
  while (pruned) {
    pruned = false;
    const nextCombined = [];
    for (const item of combined) {
      const parentId = item.parent_id ? String(item.parent_id) : '';
      if (parentId && droppedIds.has(parentId)) {
        if (item.id) droppedIds.add(String(item.id));
        pruned = true;
      } else {
        nextCombined.push(item);
      }
    }
    combined = nextCombined;
  }

  // Assign sequential sort_order + metadata.sort_order cleanly
  const finalItems = combined.map((item, idx) => ({
    ...item,
    sort_order: idx,
    metadata: {
      ...(item.metadata && typeof item.metadata === 'object' ? item.metadata : {}),
      sort_order: idx,
    },
  }));

  return {
    items: finalItems,
    stats: {
      preservedCheckedCount,
      updatedCount,
      addedCount,
      removedCount,
    },
  };
}
