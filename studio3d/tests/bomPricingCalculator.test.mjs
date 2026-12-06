import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStarterTemplate,
  createFloralObject,
  createLightObject,
  createMoneyCakeObject,
  createPngBoardObject,
  createPrimitiveObject,
  DEFAULT_PRICING_RATES,
} from '../src/constants/studioCatalog.js';
import {
  computeCircumferenceCm,
  computeBoxPerimeterCm,
  scaleCakeTiersFromBase,
  estimateBanknoteTierRolls,
  calculateSceneBom,
  formatBomLineSummary,
  formatMaterialsChecklistText,
} from '../src/utils/bomPricingCalculator.js';

describe('bomPricingCalculator (Dimensions, Area, Banknote Separation & LINE Quote)', () => {
  it('calculates circumference rolled banknote counts accurately per denomination', () => {
    // 36 cm diameter with 100 THB (rollDiameter = 2.4 cm) => floor(pi * 36 / 2.4) = 47
    assert.equal(estimateBanknoteTierRolls(36, 100), 47);
    // 26 cm diameter with 100 THB => floor(pi * 26 / 2.4) = 34
    assert.equal(estimateBanknoteTierRolls(26, 100), 34);
    // 36 cm diameter with 1000 THB (rollDiameter = 2.5 cm) => floor(pi * 36 / 2.5) = 45
    assert.equal(estimateBanknoteTierRolls(36, 1000), 45);
  });

  it('strictly separates real banknote face value from production cost', () => {
    const cake = createMoneyCakeObject({
      name: 'เค้กเงิน 2 ชั้น',
      props: {
        tiers: [
          { diameterCm: 36, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#fff', trimTop: 'pearls', ribbonEnabled: true },
          { diameterCm: 26, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, color: '#fff', trimTop: 'pearls', ribbonEnabled: true },
        ],
        acrylicBox: { enabled: true, paddingCm: 6, heightExtraCm: 20 },
      },
    });

    const bom = calculateSceneBom([cake], DEFAULT_PRICING_RATES);
    const totalNotes = 47 + 34; // 81 notes
    assert.equal(bom.totals.totalBanknoteCount, totalNotes);
    assert.equal(bom.totals.banknoteTotal, totalNotes * 100); // 8,100 THB cash
    const expectedProduction =
      2 * DEFAULT_PRICING_RATES.cakeBasePerTier +
      totalNotes * DEFAULT_PRICING_RATES.cakeRollFeePerNote +
      DEFAULT_PRICING_RATES.cakeAcrylicBox;
    assert.equal(bom.totals.productionTotal, expectedProduction);
    assert.equal(bom.totals.grandTotal, expectedProduction + totalNotes * 100);
  });

  it('updates banknote value immediately when switching 20 THB -> 1,000 THB without inflating base craft fee', () => {
    const cake20 = createMoneyCakeObject({
      props: {
        tiers: [{ diameterCm: 30, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 20 }],
        acrylicBox: { enabled: false },
      },
    });
    const cake1000 = createMoneyCakeObject({
      props: {
        tiers: [{ diameterCm: 30, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 1000 }],
        acrylicBox: { enabled: false },
      },
    });

    const bom20 = calculateSceneBom([cake20]);
    const bom1000 = calculateSceneBom([cake1000]);
    assert.ok(bom1000.totals.banknoteTotal > bom20.totals.banknoteTotal * 30);
    assert.ok(Math.abs(bom1000.totals.productionTotal - bom20.totals.productionTotal) < 50);
  });

  it('computes foam sqm accurately and ignores hidden objects', () => {
    const visibleBoard = createPngBoardObject({
      name: 'ฉากหลัง 400x240',
      visible: true,
      props: { widthCm: 400, heightCm: 240, materialType: 'foam' },
    });
    const hiddenBoard = createPngBoardObject({
      name: 'ซ่อนไว้',
      visible: false,
      props: { widthCm: 200, heightCm: 200, materialType: 'foam' },
    });

    const bom = calculateSceneBom([visibleBoard, hiddenBoard], DEFAULT_PRICING_RATES);
    assert.equal(bom.items.length, 1);
    assert.equal(bom.totals.totalFoamSqm, 9.6);
    assert.equal(bom.totals.productionTotal, Math.round(9.6 * DEFAULT_PRICING_RATES.foamPerSqm));
  });

  it('produces clean LINE summary text for all starter templates', () => {
    for (const tplId of ['midnight_backdrop', 'money_cake_giftbox', 'combo_giant_cake_booth', 'blank_studio']) {
      const tpl = buildStarterTemplate(tplId);
      const bom = calculateSceneBom(tpl.objects, DEFAULT_PRICING_RATES);
      const text = formatBomLineSummary(tpl.meta, bom);
      assert.ok(text.includes(tpl.meta.title));
      assert.ok(text.includes('ซม.') || text.includes('cm'));
      assert.ok(text.includes('บาท'));
    }
  });

  it('sums totalLightWatts across visible lights and enabled backlitLed boards, formats light dimText, and includes W in LINE summary', () => {
    const spotKelvin = createLightObject('overhead_spot', {
      id: 'bom_spot_k',
      name: 'สปอตไลต์หลัก',
      props: { watts: 50, kelvin: 3200 },
    });
    const uplightRgb = createLightObject('floor_uplight', {
      id: 'bom_up_rgb',
      name: 'ไฟพื้น RGB',
      props: { watts: 30, kelvin: null, color: '#ff5ca8' },
    });
    const hiddenSpot = createLightObject('overhead_spot', {
      id: 'bom_spot_hidden',
      name: 'ไฟซ่อน',
      visible: false,
      props: { watts: 150, kelvin: 5600 },
    });
    const litBoard = createPngBoardObject({
      id: 'bom_board_lit',
      name: 'ฉากมีไฟหลัง',
      props: {
        widthCm: 200,
        heightCm: 200,
        thicknessMm: 10,
        materialType: 'foam',
        backlitLed: { enabled: true, color: '#ffbf80', watts: 24 },
      },
    });
    const unlitBoard = createPngBoardObject({
      id: 'bom_board_unlit',
      name: 'ฉากปิดไฟหลัง',
      props: {
        widthCm: 100,
        heightCm: 180,
        thicknessMm: 10,
        materialType: 'foam',
        backlitLed: { enabled: false, color: '#ffbf80', watts: 36 },
      },
    });
    const hiddenLitBoard = createPngBoardObject({
      id: 'bom_board_hidden',
      name: 'ฉากซ่อนมีไฟหลัง',
      visible: false,
      props: {
        widthCm: 100,
        heightCm: 100,
        backlitLed: { enabled: true, color: '#ffbf80', watts: 50 },
      },
    });

    const bom = calculateSceneBom(
      [spotKelvin, uplightRgb, hiddenSpot, litBoard, unlitBoard, hiddenLitBoard],
      DEFAULT_PRICING_RATES
    );

    // 50W + 30W + 24W = 104W (disabled 36W and hidden 150W + 50W ignored)
    assert.equal(bom.totals.totalLightWatts, 104);

    const spotRow = bom.items.find((i) => i.id === 'bom_spot_k');
    const rgbRow = bom.items.find((i) => i.id === 'bom_up_rgb');
    const litBoardRow = bom.items.find((i) => i.id === 'bom_board_lit');
    const unlitBoardRow = bom.items.find((i) => i.id === 'bom_board_unlit');

    assert.equal(spotRow.watts, 50);
    assert.ok(spotRow.dimText.includes('50W'));
    assert.ok(spotRow.dimText.includes('3200K'));

    assert.equal(rgbRow.watts, 30);
    assert.ok(rgbRow.dimText.includes('30W'));
    assert.ok(rgbRow.dimText.includes('RGB'));

    assert.ok(litBoardRow.materialLabel.includes('ไฟ LED 24W'));
    assert.ok(!unlitBoardRow.materialLabel.includes('ไฟ LED'));

    const summary = formatBomLineSummary({ title: 'ทดสอบระบบไฟ', sceneCode: '0099' }, bom);
    assert.ok(summary.includes('กำลังไฟส่องสว่างรวม: 104W'));
    assert.ok(summary.includes('50W • 3200K'));
    assert.ok(summary.includes('30W • RGB'));
  });

  it('computes circular circumference and 4-side box perimeter accurately', () => {
    assert.equal(computeCircumferenceCm(108), 339.3);
    assert.equal(computeCircumferenceCm(0), 0);
    assert.equal(computeCircumferenceCm(-10), 0);

    assert.equal(computeBoxPerimeterCm(60, 80), 280);
    assert.equal(computeBoxPerimeterCm(60, 60), 240);
    assert.equal(computeBoxPerimeterCm(0, 0), 0);
  });

  it('scales upper cake tiers proportionally from base with clamping, or modifies only Tier 1 when non-proportional', () => {
    const baseTiers = [
      { diameterCm: 40, heightCm: 20, wrapType: 'banknote_rolled', banknoteDenom: 100 },
      { diameterCm: 30, heightCm: 16, wrapType: 'banknote_rolled', banknoteDenom: 100 },
      { diameterCm: 20, heightCm: 12, wrapType: 'foam_solid' },
    ];

    // Proportional scaling: diameter ×1.5 (40 -> 60), height ×1.25 (20 -> 25)
    const scaled = scaleCakeTiersFromBase(baseTiers, { diameterCm: 60, heightCm: 25 }, { proportional: true });
    assert.equal(scaled.length, 3);
    assert.equal(scaled[0].diameterCm, 60);
    assert.equal(scaled[0].heightCm, 25);
    assert.equal(scaled[1].diameterCm, 45);
    assert.equal(scaled[1].heightCm, 20);
    assert.equal(scaled[2].diameterCm, 30);
    assert.equal(scaled[2].heightCm, 15);

    // Ensure original array is not mutated
    assert.equal(baseTiers[1].diameterCm, 30);

    // Clamping test: extreme scale up & down
    const clampedUp = scaleCakeTiersFromBase(baseTiers, { diameterCm: 240, heightCm: 120 }, { proportional: true });
    assert.equal(clampedUp[1].diameterCm, 160);
    assert.equal(clampedUp[1].heightCm, 60);

    const clampedDown = scaleCakeTiersFromBase(baseTiers, { diameterCm: 4, heightCm: 2 }, { proportional: true });
    assert.equal(clampedDown[2].diameterCm, 10);
    assert.equal(clampedDown[2].heightCm, 6);

    // Non-proportional scaling modifies only Tier 1
    const baseOnly = scaleCakeTiersFromBase(baseTiers, { diameterCm: 60, heightCm: 25 }, { proportional: false });
    assert.equal(baseOnly[0].diameterCm, 60);
    assert.equal(baseOnly[0].heightCm, 25);
    assert.equal(baseOnly[1].diameterCm, 30);
    assert.equal(baseOnly[1].heightCm, 16);
    assert.equal(baseOnly[2].diameterCm, 20);
    assert.equal(baseOnly[2].heightCm, 12);

    // Empty input returns []
    assert.deepEqual(scaleCakeTiersFromBase([], { diameterCm: 50 }), []);
  });

  it('builds per-tier breakdown, multi-denomination totals, circumference/perimeter dims, materialsSummary, and checklist text', () => {
    const multiCake = createMoneyCakeObject({
      id: 'cake_multi_5denom',
      name: 'เค้กเงินรวม 5 ชนิดแบงค์',
      props: {
        tiers: [
          { diameterCm: 108, heightCm: 22, wrapType: 'banknote_rolled', banknoteDenom: 1000, trimTop: 'foam_balls', ribbonEnabled: true },
          { diameterCm: 80, heightCm: 20, wrapType: 'banknote_rolled', banknoteDenom: 500, trimTop: 'pearl_curtain', ribbonEnabled: true },
          { diameterCm: 60, heightCm: 18, wrapType: 'banknote_rolled', banknoteDenom: 100, trimTop: 'pearls', ribbonEnabled: true },
          { diameterCm: 44, heightCm: 16, wrapType: 'banknote_rolled', banknoteDenom: 50, trimTop: 'pearls', ribbonEnabled: false },
          { diameterCm: 30, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 20, trimTop: 'none', ribbonEnabled: false },
          { diameterCm: 20, heightCm: 12, wrapType: 'fabric', trimTop: 'none', ribbonEnabled: false },
        ],
        acrylicBox: { enabled: false },
      },
    });
    const extraCake = createMoneyCakeObject({
      id: 'cake_extra_100',
      name: 'เค้กเสริมแบงค์ 100',
      props: {
        tiers: [
          { diameterCm: 36, heightCm: 15, wrapType: 'banknote_rolled', banknoteDenom: 100, trimTop: 'pearls', ribbonEnabled: true },
        ],
        acrylicBox: { enabled: true },
      },
    });
    const cylinder = createPrimitiveObject('cylinder', {
      id: 'prim_cyl',
      name: 'แท่นกลมโชว์เค้ก',
      props: { diameterCm: 108, heightCm: 80 },
    });
    const podium = createPrimitiveObject('box', {
      id: 'prim_box',
      name: 'แท่นเหลี่ยมวางของ',
      props: { widthCm: 60, heightCm: 80, depthCm: 80 },
    });
    const carpet = createPrimitiveObject('carpet', {
      id: 'prim_carpet',
      name: 'พรมแดง',
      props: { widthCm: 400, depthCm: 150 },
    });
    const board = createPngBoardObject({
      id: 'board_main',
      name: 'ฉากหลังหลัก',
      props: {
        widthCm: 300,
        heightCm: 220,
        thicknessMm: 10,
        materialType: 'foam',
        standType: 'metal_frame',
        backlitLed: { enabled: true, watts: 24 },
      },
    });
    const floral = createFloralObject({
      id: 'floral_01',
      name: 'กอดอกไม้ข้างเวที',
      props: { species: 'rose', style: 'corner_cluster', widthCm: 50, heightCm: 45 },
    });
    const light = createLightObject('overhead_spot', {
      id: 'light_01',
      name: 'สปอตไลต์หลัก',
      props: { watts: 50, kelvin: 3200 },
    });

    const bom = calculateSceneBom(
      [multiCake, extraCake, cylinder, podium, carpet, board, floral, light],
      DEFAULT_PRICING_RATES
    );

    // Cylinder & Box circumference/perimeter
    const cylItem = bom.items.find((i) => i.id === 'prim_cyl');
    assert.equal(cylItem.circumferenceCm, 339.3);
    assert.ok(cylItem.dimText.includes('รอบวง 339.3 ซม.'));

    const boxItem = bom.items.find((i) => i.id === 'prim_box');
    assert.equal(boxItem.perimeterCm, 280);
    assert.ok(boxItem.dimText.includes('รอบ 4 ด้าน 280 ซม.'));

    // Multi-denomination cake tierBreakdown & banknoteByDenom
    const cakeItem = bom.items.find((i) => i.id === 'cake_multi_5denom');
    assert.equal(cakeItem.baseCircumferenceCm, 339.3);
    assert.equal(cakeItem.tierBreakdown.length, 6);

    const t1 = cakeItem.tierBreakdown[0];
    assert.equal(t1.tierNumber, 1);
    assert.equal(t1.diameterCm, 108);
    assert.equal(t1.circumferenceCm, 339.3);
    assert.equal(t1.wrapLabel, 'ธนบัตรม้วน');
    assert.equal(t1.banknoteDenom, 1000);
    assert.equal(t1.banknoteCount, estimateBanknoteTierRolls(108, 1000));
    assert.equal(t1.banknoteAmount, t1.banknoteCount * 1000);

    const t6 = cakeItem.tierBreakdown[5];
    assert.equal(t6.tierNumber, 6);
    assert.equal(t6.wrapLabel, 'โฟมหุ้มผ้า');
    assert.equal(t6.banknoteDenom, null);
    assert.equal(t6.banknoteCount, 0);
    assert.equal(t6.banknoteAmount, 0);

    // Denoms sorted ascending [20, 50, 100, 500, 1000]
    assert.deepEqual(
      cakeItem.banknoteByDenom.map((d) => d.denom),
      [20, 50, 100, 500, 1000]
    );

    // Scene-wide totals.banknotesByDenom merges 100 THB across both cakes
    assert.deepEqual(
      bom.totals.banknotesByDenom.map((d) => d.denom),
      [20, 50, 100, 500, 1000]
    );
    const scene100 = bom.totals.banknotesByDenom.find((d) => d.denom === 100);
    const expected100Count = estimateBanknoteTierRolls(60, 100) + estimateBanknoteTierRolls(36, 100);
    assert.equal(scene100.count, expected100Count);
    assert.equal(scene100.amount, expected100Count * 100);

    // materialsSummary covers all 6 categories
    const categories = new Set(bom.materialsSummary.map((m) => m.category));
    for (const cat of ['board', 'structure', 'cake', 'banknote', 'floral', 'light']) {
      assert.ok(categories.has(cat), `Expected materialsSummary to include category '${cat}'`);
    }

    const banknoteEntries = bom.materialsSummary.filter((m) => m.category === 'banknote');
    assert.equal(banknoteEntries.length, 5);
    const standEntry = bom.materialsSummary.find((m) => m.key === 'stand_metal_frame');
    assert.ok(standEntry && standEntry.category === 'structure');
    assert.equal(standEntry.qtyText, '1 ชุด');

    // LINE summary includes per-tier breakdown & denom summary
    const lineSummary = formatBomLineSummary({ title: 'งานแฟนมีต', sceneCode: '0555' }, bom);
    assert.ok(lineSummary.includes('ชั้น 1: Ø108×ส.22 ซม. (รอบวง 339.3 ซม.)'));
    assert.ok(lineSummary.includes('ชั้น 6: Ø20×ส.12 ซม.'));
    assert.ok(lineSummary.includes('โฟมหุ้มผ้า'));
    assert.ok(lineSummary.includes('แบงค์ 1,000'));

    // Materials checklist text formatting
    const checklist = formatMaterialsChecklistText({ title: 'งานแฟนมีต', sceneCode: '0555' }, bom);
    assert.ok(checklist.includes('งานแฟนมีต'));
    assert.ok(checklist.includes('[#0555]'));
    assert.ok(checklist.includes('กำลังไฟส่องสว่างรวม: 74W'));
    assert.ok(checklist.includes('รอบวง 339.3 ซม.'));
    assert.ok(checklist.includes('รอบ 4 ด้าน 280 ซม.'));
    assert.ok(checklist.includes('แบงค์ 1,000 บาท'));
    assert.ok(checklist.includes('แบงค์ 20 บาท'));
    assert.ok(checklist.includes('ไฟเส้น LED หลังฉาก'));
  });
});
