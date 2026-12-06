import {
  BANKNOTE_SPECS,
  BOARD_MATERIALS,
  BOARD_STANDS,
  CAKE_TRIM_TYPES,
  CAKE_WRAP_TYPES,
  DEFAULT_PRICING_RATES,
  FLORAL_SPECIES,
  FLORAL_STYLES,
  LIGHT_TYPES,
  PRIMITIVE_SHAPES,
  SURFACE_FINISH_TYPES,
  isTableShape,
  resolveLightWatts,
  resolveTablePartDimensions,
  roundCm,
} from '../constants/studioCatalog.js';
import { getSceneBoundsCm } from '../engine/snapEngine.js';

/**
 * Pure-JS Bill of Materials (BOM) & Cost Estimator for Flower2U Studio 3D.
 * Strictly separates production/craft fee from real cash banknote face value.
 */

/**
 * Computes circular circumference in centimeters from diameter.
 * @param {number} diameterCm
 * @returns {number}
 */
export function computeCircumferenceCm(diameterCm) {
  return roundCm(Math.PI * Math.max(0, Number(diameterCm) || 0), 1);
}

/**
 * Computes 4-side rectangular perimeter in centimeters from width and depth.
 * @param {number} widthCm
 * @param {number} depthCm
 * @returns {number}
 */
export function computeBoxPerimeterCm(widthCm, depthCm) {
  return roundCm(2 * (Math.max(0, Number(widthCm) || 0) + Math.max(0, Number(depthCm) || 0)), 1);
}

/**
 * Updates tier 1 (base) of a cake and optionally scales all upper tiers proportionally.
 * @param {Array<object>} tiers
 * @param {object} basePatch
 * @param {{ proportional?: boolean }} [options]
 * @returns {Array<object>}
 */
export function scaleCakeTiersFromBase(tiers = [], basePatch = {}, { proportional = true } = {}) {
  if (!Array.isArray(tiers) || tiers.length === 0) return [];
  const oldBase = tiers[0] || {};
  if (!proportional || tiers.length === 1) {
    return tiers.map((t, i) => (i === 0 ? { ...t, ...basePatch } : { ...t }));
  }

  const hasDia =
    basePatch.diameterCm != null &&
    Number.isFinite(Number(basePatch.diameterCm)) &&
    Number(oldBase.diameterCm) > 0;
  const diaRatio = hasDia ? Number(basePatch.diameterCm) / Number(oldBase.diameterCm) : null;

  const hasH =
    basePatch.heightCm != null &&
    Number.isFinite(Number(basePatch.heightCm)) &&
    Number(oldBase.heightCm) > 0;
  const hRatio = hasH ? Number(basePatch.heightCm) / Number(oldBase.heightCm) : null;

  return tiers.map((t, i) => {
    if (i === 0) return { ...t, ...basePatch };
    const next = { ...t };
    if (diaRatio !== null) {
      next.diameterCm = Math.min(160, Math.max(10, roundCm((Number(t.diameterCm) || 20) * diaRatio, 1)));
    }
    if (hRatio !== null) {
      next.heightCm = Math.min(60, Math.max(6, roundCm((Number(t.heightCm) || 15) * hRatio, 1)));
    }
    return next;
  });
}

/**
 * Estimates how many rolled banknotes fit around a single circular cake tier.
 * @param {number} diameterCm
 * @param {number} denom - 20 | 50 | 100 | 500 | 1000
 * @returns {number}
 */
export function estimateBanknoteTierRolls(diameterCm, denom = 100) {
  const spec = BANKNOTE_SPECS[Number(denom)] || BANKNOTE_SPECS[100];
  const rollDiameterCm = spec.rollDiameterCm || 2.4;
  const diameter = Math.max(0, Number(diameterCm) || 0);
  return Math.max(1, Math.floor((Math.PI * diameter) / rollDiameterCm));
}

function formatNumberTh(value) {
  return Math.round(Number(value) || 0).toLocaleString('en-US');
}

function resolveWrapShortLabel(wrapType) {
  if (wrapType === 'banknote_rolled') return 'ธนบัตรม้วน';
  if (wrapType === 'fabric') return 'โฟมหุ้มผ้า';
  if (wrapType === 'foam_solid') return 'โฟมสีเรียบ';
  return CAKE_WRAP_TYPES.find((w) => w.id === wrapType)?.label || 'โฟมสีเรียบ';
}

/**
 * Computes itemized BOM rows, overall scene dimensions, feature tags, separated totals,
 * and shop-ready grouped materials checklist summary.
 *
 * @param {Array<object>} objects
 * @param {object} [pricingRates=DEFAULT_PRICING_RATES]
 */
export function calculateSceneBom(objects = [], pricingRates = DEFAULT_PRICING_RATES) {
  const rates = { ...DEFAULT_PRICING_RATES, ...(pricingRates || {}) };
  const visibleObjects = Array.isArray(objects)
    ? objects.filter((obj) => obj && obj.visible !== false)
    : [];

  const items = [];
  const tagSet = new Set();

  // Aggregators for materialsSummary & scene-wide banknotes
  const boardGroups = new Map();
  const standGroups = new Map();
  const carpetGroup = { sqm: 0, dims: [], sourceObjectIds: [] };
  const structureEntries = [];
  const cakeEntries = [];
  const sceneDenomMap = new Map();
  const sceneDenomSources = new Map();
  const floralGroups = new Map();
  const lightGroups = new Map();
  const backlitLedGroups = new Map();

  let productionTotal = 0;
  let banknoteTotal = 0;
  let totalFoamSqm = 0;
  let totalCarpetSqm = 0;
  let totalBanknoteCount = 0;
  let totalFloralCount = 0;
  let totalLightCount = 0;
  let totalLightWatts = 0;

  for (const obj of visibleObjects) {
    const props = obj.props || {};

    if (obj.type === 'png_board') {
      const w = Math.max(0, Number(props.widthCm) || 0);
      const h = Math.max(0, Number(props.heightCm) || 0);
      const thicknessMm = Number(props.thicknessMm) || 10;
      const rawSqm = (w * h) / 10000;
      const materialType = props.materialType && BOARD_MATERIALS[props.materialType] ? props.materialType : 'foam';
      const mat = BOARD_MATERIALS[materialType];
      const rate = Number(rates[mat.rateKey]) || rates.foamPerSqm;
      const estPrice = Math.round(rawSqm * rate);
      const dimLabel = `${roundCm(w, 0)}×${roundCm(h, 0)} ซม.`;

      totalFoamSqm += rawSqm;
      productionTotal += estPrice;
      tagSet.add(mat.label);

      // Group board material
      const boardKey = `${materialType}_${thicknessMm}`;
      if (!boardGroups.has(boardKey)) {
        boardGroups.set(boardKey, {
          key: `board_${boardKey}`,
          label: `${mat.label} ${thicknessMm} มม.`,
          sqm: 0,
          count: 0,
          dims: [],
          sourceObjectIds: [],
        });
      }
      const bGrp = boardGroups.get(boardKey);
      bGrp.sqm += rawSqm;
      bGrp.count += 1;
      bGrp.dims.push(`${roundCm(w, 0)}×${roundCm(h, 0)}`);
      bGrp.sourceObjectIds.push(obj.id);

      // Group non-none board stand
      const standType = props.standType || 'none';
      if (standType !== 'none') {
        if (!standGroups.has(standType)) {
          const standMeta = BOARD_STANDS.find((s) => s.id === standType);
          standGroups.set(standType, {
            key: `stand_${standType}`,
            label: standMeta?.label || standType,
            count: 0,
            names: [],
            sourceObjectIds: [],
          });
        }
        const sGrp = standGroups.get(standType);
        sGrp.count += 1;
        sGrp.names.push(obj.name || 'แผ่นไดคัท');
        sGrp.sourceObjectIds.push(obj.id);
      }

      const hasBacklitLed = Boolean(props.backlitLed?.enabled);
      const ledWatts = hasBacklitLed ? resolveLightWatts(props.backlitLed, 'backlit_led') : 0;
      if (hasBacklitLed) {
        totalLightWatts += ledWatts;
        tagSet.add('ไฟ LED หลังฉาก');
        const ledKey = `backlit_led_${ledWatts}W`;
        if (!backlitLedGroups.has(ledKey)) {
          backlitLedGroups.set(ledKey, {
            key: `light_${ledKey}`,
            watts: ledWatts,
            count: 0,
            boardNames: [],
            sourceObjectIds: [],
          });
        }
        const lGrp = backlitLedGroups.get(ledKey);
        lGrp.count += 1;
        lGrp.boardNames.push(obj.name || 'แผ่นไดคัท');
        lGrp.sourceObjectIds.push(obj.id);
      }

      items.push({
        id: obj.id,
        type: 'png_board',
        name: obj.name || 'แผ่นไดคัท PNG',
        materialLabel: hasBacklitLed
          ? `${mat.label} ${thicknessMm} มม. + ไฟ LED ${ledWatts}W`
          : `${mat.label} ${thicknessMm} มม.`,
        dimText: dimLabel,
        areaSqm: roundCm(rawSqm, 2),
        qtyText: `${roundCm(rawSqm, 2)} ตร.ม.`,
        banknoteCount: 0,
        banknoteAmount: 0,
        estPrice,
      });
      continue;
    }

    if (obj.type === 'primitive') {
      const shape = props.shape || 'box';
      const shapeMeta = PRIMITIVE_SHAPES.find((s) => s.id === shape);
      const shapeLabel = shapeMeta ? shapeMeta.label : shape;

      let rawSqm = 0;
      let dimText = '';
      let estPrice = 0;
      let extraProps = {};
      let materialLabel = shapeLabel;
      let qtyTextOverride = null;
      let structureQtyTextOverride = null;

      if (shape === 'carpet') {
        const w = Math.max(0, Number(props.widthCm) || 0);
        const d = Math.max(0, Number(props.depthCm) || 0);
        rawSqm = (w * d) / 10000;
        estPrice = Math.round(rawSqm * rates.carpetPerSqm);
        totalCarpetSqm += rawSqm;
        dimText = `${roundCm(w, 0)}×${roundCm(d, 0)} ซม.`;
        tagSet.add('พื้นพรมบูธ');

        carpetGroup.sqm += rawSqm;
        carpetGroup.dims.push(dimText);
        carpetGroup.sourceObjectIds.push(obj.id);
      } else if (shape === 'cylinder') {
        const dia = Math.max(0, Number(props.diameterCm) || 50);
        const h = Math.max(0, Number(props.heightCm) || 75);
        const r = dia * 0.5;
        const circumferenceCm = computeCircumferenceCm(dia);
        // Lateral surface + top cap
        rawSqm = (Math.PI * dia * h + Math.PI * r * r) / 10000;
        estPrice = Math.round(rawSqm * rates.primitivePerSqm);
        dimText = `Ø${roundCm(dia, 0)}×${roundCm(h, 0)} ซม. (รอบวง ${roundCm(circumferenceCm, 1)} ซม.)`;
        extraProps = { circumferenceCm };
        tagSet.add('แท่นวางทรงกระบอก');
      } else if (isTableShape(shape)) {
        const dims = resolveTablePartDimensions(shape, props);
        const finishMeta =
          SURFACE_FINISH_TYPES.find((f) => f.id === (props.surfaceFinish || 'glossy')) ||
          SURFACE_FINISH_TYPES[0];
        const finishSuffix = props.separatePartMaterials ? 'แยกพื้นผิว 3 ส่วน' : finishMeta.label;
        dimText = `Ø${roundCm(dims.diameterCm, 0)}×${roundCm(dims.heightCm, 0)} ซม.`;
        estPrice = Math.round(rates.tableProp ?? 350);
        materialLabel = `${shapeLabel} (${finishSuffix})`;
        qtyTextOverride = '1 ตัว';
        structureQtyTextOverride = '1 ตัว';
        tagSet.add('โต๊ะพร็อพ 3D');
      } else if (shape === 'acrylic_box') {
        const w = Math.max(0, Number(props.widthCm) || 48);
        const h = Math.max(0, Number(props.heightCm) || 52);
        const d = Math.max(0, Number(props.depthCm) || 48);
        // 4 sides + top + bottom
        rawSqm = (2 * w * h + 2 * d * h + 2 * w * d) / 10000;
        estPrice = Math.round(rawSqm * rates.acrylicClearPerSqm);
        dimText = `${roundCm(w, 0)}×${roundCm(h, 0)}×${roundCm(d, 0)} ซม.`;
        tagSet.add('กล่องอะคริลิกใส');
      } else if (shape === 'arch' || shape === 'wall_curve') {
        const w = Math.max(0, Number(props.widthCm) || 120);
        const h = Math.max(0, Number(props.heightCm) || 210);
        const d = Math.max(0, Number(props.depthCm) || 10);
        // Front face + perimeter depth edge
        rawSqm = (w * h + (w + 2 * h) * d) / 10000;
        estPrice = Math.round(rawSqm * rates.primitivePerSqm);
        dimText = `${roundCm(w, 0)}×${roundCm(h, 0)}×${roundCm(d, 0)} ซม.`;
        tagSet.add(shape === 'arch' ? 'ซุ้มโค้งโฟม' : 'ผนังโค้งฉากหลัง');
      } else {
        // Default box / podium: 4 vertical faces + top face
        const w = Math.max(0, Number(props.widthCm) || 60);
        const h = Math.max(0, Number(props.heightCm) || 80);
        const d = Math.max(0, Number(props.depthCm) || 60);
        const perimeterCm = computeBoxPerimeterCm(w, d);
        rawSqm = (2 * w * h + 2 * d * h + w * d) / 10000;
        estPrice = Math.round(rawSqm * rates.primitivePerSqm);
        dimText = `${roundCm(w, 0)}×${roundCm(h, 0)}×${roundCm(d, 0)} ซม. (รอบ 4 ด้าน ${roundCm(perimeterCm, 0)} ซม.)`;
        extraProps = { perimeterCm };
        tagSet.add('แท่นวางโพเดียม');
      }

      productionTotal += estPrice;

      if (shape !== 'carpet') {
        structureEntries.push({
          key: `structure_${obj.id}`,
          category: 'structure',
          label: obj.name || shapeLabel,
          specText: `${materialLabel} • ${dimText}`,
          qtyText: structureQtyTextOverride || `1 ชิ้น (${roundCm(rawSqm, 2)} ตร.ม.)`,
          sourceObjectIds: [obj.id],
        });
      }

      items.push({
        id: obj.id,
        type: 'primitive',
        shape,
        name: obj.name || shapeLabel,
        materialLabel,
        dimText,
        ...extraProps,
        areaSqm: roundCm(rawSqm, 2),
        qtyText: qtyTextOverride || `${roundCm(rawSqm, 2)} ตร.ม.`,
        banknoteCount: 0,
        banknoteAmount: 0,
        estPrice,
      });
      continue;
    }

    if (obj.type === 'money_cake') {
      const tiers = Array.isArray(props.tiers) ? props.tiers : [];
      const tierCount = tiers.length;
      let maxDia = 0;
      let totalHeight = 0;
      let banknoteCount = 0;
      let banknoteAmount = 0;
      const denomMap = new Map();
      const tierBreakdown = [];
      const trimSet = new Set();
      let ribbonTierCount = 0;

      tiers.forEach((tier, idx) => {
        const dia = Math.max(0, Number(tier.diameterCm) || 0);
        const h = Math.max(0, Number(tier.heightCm) || 0);
        maxDia = Math.max(maxDia, dia);
        totalHeight += h;

        const wrapType = tier.wrapType || 'banknote_rolled';
        const isRolled = wrapType === 'banknote_rolled';
        const wrapLabel = resolveWrapShortLabel(wrapType);
        const denom = isRolled ? Number(tier.banknoteDenom) || 100 : null;
        const rolls = isRolled ? estimateBanknoteTierRolls(dia, denom) : 0;
        const amount = isRolled ? rolls * denom : 0;

        if (isRolled) {
          banknoteCount += rolls;
          banknoteAmount += amount;
          denomMap.set(denom, (denomMap.get(denom) || 0) + rolls);
          sceneDenomMap.set(denom, (sceneDenomMap.get(denom) || 0) + rolls);
          if (!sceneDenomSources.has(denom)) sceneDenomSources.set(denom, new Set());
          sceneDenomSources.get(denom).add(obj.id);
        }

        const trimTop = tier.trimTop || 'none';
        if (trimTop !== 'none') {
          const trimMeta = CAKE_TRIM_TYPES.find((t) => t.id === trimTop);
          trimSet.add(trimMeta?.label || trimTop);
        }
        const ribbonEnabled = Boolean(tier.ribbonEnabled);
        if (ribbonEnabled) ribbonTierCount += 1;

        tierBreakdown.push({
          tierNumber: idx + 1,
          diameterCm: roundCm(dia, 1),
          heightCm: roundCm(h, 1),
          circumferenceCm: computeCircumferenceCm(dia),
          wrapType,
          wrapLabel,
          banknoteDenom: isRolled ? denom : null,
          banknoteCount: isRolled ? rolls : 0,
          banknoteAmount: isRolled ? amount : 0,
          trimTop,
          ribbonEnabled,
        });
      });

      const acrylicEnabled = Boolean(props.acrylicBox?.enabled);
      // Production fee ONLY — banknote face value is strictly tracked separately
      const estPrice = Math.round(
        tierCount * rates.cakeBasePerTier +
          banknoteCount * rates.cakeRollFeePerNote +
          (acrylicEnabled ? rates.cakeAcrylicBox : 0)
      );

      productionTotal += estPrice;
      banknoteTotal += banknoteAmount;
      totalBanknoteCount += banknoteCount;

      tagSet.add('เค้กเงิน');
      if (acrylicEnabled) tagSet.add('กล่องอะคริลิกใส');

      const banknoteByDenom = Array.from(denomMap.entries())
        .filter(([, count]) => count > 0)
        .sort((a, b) => a[0] - b[0])
        .map(([denom, count]) => ({
          denom,
          count,
          amount: count * denom,
        }));

      const denomSummary = banknoteByDenom
        .map((d) => `แบงค์ ${d.denom}×${d.count} ใบ`)
        .join(', ');

      const tierSpecParts = tierBreakdown.map(
        (t) => `ชั้น ${t.tierNumber}: Ø${t.diameterCm}×${t.heightCm} (รอบวง ${t.circumferenceCm} ซม.)`
      );
      const decorParts = [];
      if (trimSet.size > 0) decorParts.push(`ขอบแต่ง: ${Array.from(trimSet).join(', ')}`);
      if (ribbonTierCount > 0) decorParts.push(`ริบบิ้นคาด ${ribbonTierCount} ชั้น`);
      if (acrylicEnabled) decorParts.push('กล่องอะคริลิกใส');

      cakeEntries.push({
        key: `cake_${obj.id}`,
        category: 'cake',
        label: obj.name || `เค้กเงิน ${tierCount} ชั้น`,
        specText: [...tierSpecParts, ...decorParts].join(' • '),
        qtyText: acrylicEnabled ? `${tierCount} ชั้น + กล่องอะคริลิกใส` : `${tierCount} ชั้น`,
        sourceObjectIds: [obj.id],
      });

      items.push({
        id: obj.id,
        type: 'money_cake',
        name: obj.name || `เค้กเงิน ${tierCount} ชั้น`,
        materialLabel: acrylicEnabled
          ? `โครงเค้ก ${tierCount} ชั้น + กล่องอะคริลิกใส`
          : `โครงเค้ก ${tierCount} ชั้น`,
        dimText: `Ø${roundCm(maxDia, 0)}×สูง ${roundCm(totalHeight, 0)} ซม.`,
        baseCircumferenceCm: tierBreakdown[0]?.circumferenceCm || 0,
        tierBreakdown,
        banknoteByDenom,
        areaSqm: 0,
        qtyText: denomSummary || `${tierCount} ชั้น`,
        tierCount,
        acrylicEnabled,
        banknoteCount,
        banknoteAmount,
        estPrice,
      });
      continue;
    }

    if (obj.type === 'floral') {
      const isSingle = props.style === 'single_bloom';
      const estPrice = Math.round(isSingle ? rates.floralSingle : rates.floralCluster);
      const speciesId = props.species || 'mixed_luxury';
      const styleId = props.style || 'corner_cluster';
      const speciesMeta = FLORAL_SPECIES.find((s) => s.id === speciesId);
      const styleMeta = FLORAL_STYLES.find((s) => s.id === styleId);
      const dimText = `${roundCm(props.widthCm || 55, 0)}×${roundCm(props.heightCm || 48, 0)} ซม.`;

      totalFloralCount += 1;
      productionTotal += estPrice;
      tagSet.add('ดอกไม้ตกแต่ง 3D');

      const floralKey = `${speciesId}_${styleId}`;
      if (!floralGroups.has(floralKey)) {
        floralGroups.set(floralKey, {
          key: `floral_${floralKey}`,
          label: speciesMeta?.label || styleMeta?.label || 'ดอกไม้ประดิษฐ์',
          styleLabel: styleMeta?.label || 'กอดอกไม้',
          count: 0,
          dims: [],
          sourceObjectIds: [],
        });
      }
      const fGrp = floralGroups.get(floralKey);
      fGrp.count += 1;
      fGrp.dims.push(dimText);
      fGrp.sourceObjectIds.push(obj.id);

      items.push({
        id: obj.id,
        type: 'floral',
        name: obj.name || 'กอดอกไม้ 3D',
        materialLabel: speciesMeta?.label || styleMeta?.label || 'ดอกไม้ประดิษฐ์',
        dimText,
        areaSqm: 0,
        qtyText: isSingle ? '1 ดอก/ช่อเล็ก' : '1 กอ',
        banknoteCount: 0,
        banknoteAmount: 0,
        estPrice,
      });
      continue;
    }

    if (obj.type === 'light') {
      const estPrice = Math.round(rates.lightFixture);
      const lightType = props.lightType || 'floor_uplight';
      const lightMeta = LIGHT_TYPES.find((l) => l.id === lightType);
      const watts = resolveLightWatts(props, lightType);
      const toneText =
        typeof props.kelvin === 'number'
          ? `${Math.round(props.kelvin)}K`
          : props.kelvin === null
            ? 'RGB'
            : '';

      totalLightCount += 1;
      totalLightWatts += watts;
      productionTotal += estPrice;
      tagSet.add('ระบบไฟส่องสว่าง');

      const lightKey = `${lightType}_${watts}W`;
      if (!lightGroups.has(lightKey)) {
        lightGroups.set(lightKey, {
          key: `light_${lightKey}`,
          label: lightMeta?.label || 'อุปกรณ์ไฟสตูดิโอ',
          watts,
          tones: new Set(),
          count: 0,
          sourceObjectIds: [],
        });
      }
      const ltGrp = lightGroups.get(lightKey);
      ltGrp.count += 1;
      if (toneText) ltGrp.tones.add(toneText);
      ltGrp.sourceObjectIds.push(obj.id);

      items.push({
        id: obj.id,
        type: 'light',
        name: obj.name || 'ชุดไฟส่องสว่าง',
        materialLabel: lightMeta?.label || 'อุปกรณ์ไฟสตูดิโอ',
        dimText: toneText ? `${watts}W • ${toneText}` : `${watts}W`,
        watts,
        areaSqm: 0,
        qtyText: '1 จุด',
        banknoteCount: 0,
        banknoteAmount: 0,
        estPrice,
      });
    }
  }

  const banknotesByDenom = Array.from(sceneDenomMap.entries())
    .filter(([, count]) => count > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([denom, count]) => ({
      denom,
      count,
      amount: count * denom,
    }));

  // Assemble shop-ready materialsSummary
  const materialsSummary = [];

  for (const grp of boardGroups.values()) {
    materialsSummary.push({
      key: grp.key,
      category: 'board',
      label: grp.label,
      specText: `${grp.count} แผ่น (${grp.dims.join(', ')} ซม.)`,
      qtyText: `${roundCm(grp.sqm, 2)} ตร.ม. (${grp.count} แผ่น)`,
      sourceObjectIds: grp.sourceObjectIds,
    });
  }

  for (const grp of standGroups.values()) {
    materialsSummary.push({
      key: grp.key,
      category: 'structure',
      label: grp.label,
      specText: `สำหรับ ${grp.names.join(', ')}`,
      qtyText: `${grp.count} ชุด`,
      sourceObjectIds: grp.sourceObjectIds,
    });
  }

  if (carpetGroup.sourceObjectIds.length > 0) {
    materialsSummary.push({
      key: 'structure_carpet',
      category: 'structure',
      label: 'พื้นพรมบูธ',
      specText: carpetGroup.dims.join(', '),
      qtyText: `${roundCm(carpetGroup.sqm, 2)} ตร.ม.`,
      sourceObjectIds: carpetGroup.sourceObjectIds,
    });
  }

  for (const entry of structureEntries) {
    materialsSummary.push(entry);
  }

  for (const entry of cakeEntries) {
    materialsSummary.push(entry);
  }

  for (const b of banknotesByDenom) {
    const spec = BANKNOTE_SPECS[b.denom];
    materialsSummary.push({
      key: `banknote_${b.denom}`,
      category: 'banknote',
      label: spec?.label || `แบงค์ ${formatNumberTh(b.denom)} บาท`,
      specText: `มูลค่าหน้าแบงค์ ฿${formatNumberTh(b.amount)}`,
      qtyText: `${formatNumberTh(b.count)} ใบ`,
      sourceObjectIds: Array.from(sceneDenomSources.get(b.denom) || []),
    });
  }

  for (const grp of floralGroups.values()) {
    materialsSummary.push({
      key: grp.key,
      category: 'floral',
      label: grp.label,
      specText: `${grp.styleLabel} (${grp.dims.join(', ')})`,
      qtyText: `${grp.count} กอ/ช่อ`,
      sourceObjectIds: grp.sourceObjectIds,
    });
  }

  for (const grp of lightGroups.values()) {
    const tones = Array.from(grp.tones).join(' / ');
    materialsSummary.push({
      key: grp.key,
      category: 'light',
      label: `${grp.label} (${grp.watts}W)`,
      specText: tones ? `${grp.watts}W • ${tones}` : `${grp.watts}W`,
      qtyText: `${grp.count} ดวง`,
      sourceObjectIds: grp.sourceObjectIds,
    });
  }

  for (const grp of backlitLedGroups.values()) {
    materialsSummary.push({
      key: grp.key,
      category: 'light',
      label: `ไฟเส้น LED หลังฉาก (${grp.watts}W)`,
      specText: `${grp.watts}W • หลังแผ่น ${grp.boardNames.join(', ')}`,
      qtyText: `${grp.count} เส้น`,
      sourceObjectIds: grp.sourceObjectIds,
    });
  }

  const sceneBounds = getSceneBoundsCm(visibleObjects);
  const overallDimCm = {
    w: roundCm(sceneBounds.widthCm, 0),
    h: roundCm(sceneBounds.heightCm, 0),
    d: roundCm(sceneBounds.depthCm, 0),
  };

  const totals = {
    productionTotal: Math.round(productionTotal),
    banknoteTotal: Math.round(banknoteTotal),
    grandTotal: Math.round(productionTotal + banknoteTotal),
    totalFoamSqm: roundCm(totalFoamSqm, 2),
    totalCarpetSqm: roundCm(totalCarpetSqm, 2),
    totalBanknoteCount,
    banknotesByDenom,
    totalFloralCount,
    totalLightCount,
    totalLightWatts: Math.round(totalLightWatts),
  };

  return {
    items,
    overallDimCm,
    tags: Array.from(tagSet),
    totals,
    materialsSummary,
  };
}

/**
 * Formats a clean, LINE-ready Thai quotation & spec summary keeping production costs
 * and cash banknote face value strictly separated.
 *
 * @param {object} meta
 * @param {object} bom
 * @returns {string}
 */
export function formatBomLineSummary(meta = {}, bom = {}) {
  const title = meta?.title || 'แบบจำลอง 3D Flower2U';
  const code = meta?.sceneCode ? ` [#${meta.sceneCode}]` : '';
  const dim = bom?.overallDimCm || { w: 0, h: 0, d: 0 };
  const items = Array.isArray(bom?.items) ? bom.items : [];
  const totals = bom?.totals || {
    productionTotal: 0,
    banknoteTotal: 0,
    grandTotal: 0,
    totalBanknoteCount: 0,
  };

  const lines = [
    `📐 สรุปรายการและประมาณราคา — ${title}${code}`,
    `ขนาดพื้นที่จัดวางโดยรวม: กว้าง ${dim.w} × สูง ${dim.h} × ลึก ${dim.d} ซม.`,
    '',
    'รายการองค์ประกอบ:',
  ];

  if (items.length === 0) {
    lines.push('- ยังไม่มีรายการชิ้นงานในฉาก');
  } else {
    items.forEach((item, idx) => {
      const baseLine = `${idx + 1}. ${item.name} (${item.materialLabel}${item.dimText && item.dimText !== '-' ? `, ${item.dimText}` : ''}) — ประเมิน ${formatNumberTh(item.estPrice)} บ.`;
      lines.push(baseLine);
      if (item.type === 'money_cake' && Array.isArray(item.tierBreakdown) && item.tierBreakdown.length > 0) {
        item.tierBreakdown.forEach((tier) => {
          const wrapDetail =
            tier.banknoteCount > 0 && tier.banknoteDenom
              ? `แบงค์ ${formatNumberTh(tier.banknoteDenom)} × ${formatNumberTh(tier.banknoteCount)} ใบ (${formatNumberTh(tier.banknoteAmount)} บ.)`
              : tier.wrapLabel;
          lines.push(
            `   • ชั้น ${tier.tierNumber}: Ø${tier.diameterCm}×ส.${tier.heightCm} ซม. (รอบวง ${tier.circumferenceCm} ซม.) — ${wrapDetail}`
          );
        });
        if (Array.isArray(item.banknoteByDenom) && item.banknoteByDenom.length > 0) {
          const denomSummary = item.banknoteByDenom
            .map((d) => `แบงค์ ${formatNumberTh(d.denom)}×${formatNumberTh(d.count)} ใบ`)
            .join(', ');
          lines.push(
            `   • รวมธนบัตรม้วนในเค้ก: ${denomSummary} (รวม ${formatNumberTh(item.banknoteCount)} ใบ / มูลค่าหน้าแบงค์ ${formatNumberTh(item.banknoteAmount)} บ.)`
          );
        }
      } else if (item.banknoteCount > 0) {
        lines.push(
          `   • ธนบัตรม้วนในเค้ก: ${item.qtyText} (มูลค่าหน้าแบงค์ ${formatNumberTh(item.banknoteAmount)} บ.)`
        );
      }
    });
  }

  lines.push('');
  if (totals.totalLightWatts > 0) {
    lines.push(`กำลังไฟส่องสว่างรวม: ${formatNumberTh(totals.totalLightWatts)}W`);
  }
  lines.push('────────────────────────');
  lines.push(`ค่าชิ้นงานและจัดทำ (ประเมิน): ${formatNumberTh(totals.productionTotal)} บาท`);
  lines.push(
    totals.banknoteTotal > 0
      ? `ยอดธนบัตรในเค้กเงิน (ส่งต่อศิลปิน/ลูกค้า): ${formatNumberTh(totals.banknoteTotal)} บาท (รวม ${formatNumberTh(totals.totalBanknoteCount)} ใบ)`
      : 'ยอดธนบัตรในเค้กเงิน (ส่งต่อศิลปิน/ลูกค้า): 0 บาท'
  );
  if (totals.banknoteTotal > 0) {
    lines.push(`ยอดรวมทั้งสิ้น (ค่าจัดทำ + ธนบัตร): ${formatNumberTh(totals.grandTotal)} บาท`);
  }
  lines.push('────────────────────────');
  lines.push('* ราคาประเมินเบื้องต้นจากแบบ 3D อาจปรับตามรายละเอียดหน้างานจริง');

  return lines.join('\n');
}

const MATERIALS_CATEGORY_META = [
  { id: 'board', title: 'แผ่นป้าย / ฉากไดคัท' },
  { id: 'structure', title: 'โครงสร้าง / ขาตั้ง / แท่นวาง / พรม' },
  { id: 'cake', title: 'โครงเค้กและของตกแต่งเค้ก' },
  { id: 'banknote', title: 'ธนบัตรสำหรับม้วนเค้ก (แยกตามชนิดแบงค์)' },
  { id: 'floral', title: 'ดอกไม้ตกแต่ง' },
  { id: 'light', title: 'ระบบไฟส่องสว่าง' },
];

/**
 * Formats a clean Thai shop-ready materials & preparation checklist from bom.materialsSummary.
 *
 * @param {object} meta
 * @param {object} bom
 * @returns {string}
 */
export function formatMaterialsChecklistText(meta = {}, bom = {}) {
  const title = meta?.title || 'แบบจำลอง 3D Flower2U';
  const code = meta?.sceneCode ? ` [#${meta.sceneCode}]` : '';
  const dim = bom?.overallDimCm || { w: 0, h: 0, d: 0 };
  const totals = bom?.totals || {};
  const summary = Array.isArray(bom?.materialsSummary) ? bom.materialsSummary : [];

  const lines = [
    `🧾 รายการวัสดุและเตรียมงาน — ${title}${code}`,
    `ขนาดพื้นที่จัดวางโดยรวม: กว้าง ${dim.w} × สูง ${dim.h} × ลึก ${dim.d} ซม.`,
  ];

  if (totals.totalLightWatts > 0) {
    lines.push(`กำลังไฟส่องสว่างรวม: ${formatNumberTh(totals.totalLightWatts)}W`);
  }

  lines.push('');

  if (summary.length === 0) {
    lines.push('- ยังไม่มีรายการวัสดุในฉาก');
  } else {
    for (const cat of MATERIALS_CATEGORY_META) {
      const entries = summary.filter((entry) => entry.category === cat.id);
      if (entries.length === 0) continue;
      lines.push(`▪ ${cat.title}`);
      for (const entry of entries) {
        lines.push(`  [ ] ${entry.label} — ${entry.qtyText}`);
        if (entry.specText) {
          lines.push(`      รายละเอียด: ${entry.specText}`);
        }
      }
      lines.push('');
    }
  }

  if (totals.banknoteTotal > 0) {
    lines.push('────────────────────────');
    lines.push(
      `รวมธนบัตรทั้งหมด: ${formatNumberTh(totals.totalBanknoteCount)} ใบ (มูลค่าหน้าแบงค์ ฿${formatNumberTh(totals.banknoteTotal)})`
    );
  }

  return lines.join('\n').trimEnd();
}
