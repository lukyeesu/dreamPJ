import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { useSceneStore } from '../src/store/useSceneStore.js';
import {
  buildStarterTemplate,
  createLightObject,
  createPngBoardObject,
  FLORAL_PALETTES,
  getLightWattSpec,
  hexToHsl,
  hslToHex,
  intensityToWatts,
  KELVIN_MAX,
  KELVIN_MIN,
  kelvinToHex,
  LIGHT_WATTAGE_SPECS,
  resolveLightWatts,
  VENUE_SCENES,
  wattsToIntensity,
  wattsToLumens,
} from '../src/constants/studioCatalog.js';

describe('useSceneStore (Scene State, Undo/Redo, Duplicate, Placeholder PNG Replace & JSON v1)', () => {
  beforeEach(() => {
    useSceneStore.getState().loadTemplate('midnight_backdrop');
  });

  it('loads starter template with exact world coordinates and supports undo/redo', () => {
    const initialCount = useSceneStore.getState().objects.length;
    assert.ok(initialCount >= 8);

    const newBoard = createPngBoardObject({ id: 'test_b1', name: 'ป้ายใหม่', positionCm: [50, 0, 20] });
    useSceneStore.getState().addObject(newBoard);
    assert.equal(useSceneStore.getState().objects.length, initialCount + 1);
    assert.equal(useSceneStore.getState().selectedId, 'test_b1');

    useSceneStore.getState().undo();
    assert.equal(useSceneStore.getState().objects.length, initialCount);

    useSceneStore.getState().redo();
    assert.equal(useSceneStore.getState().objects.length, initialCount + 1);
  });

  it('replaces placeholder board PNG while preserving exact position, rotation, and height', () => {
    const target = useSceneStore.getState().objects.find((o) => o.id === 'booth_standee_left');
    assert.ok(target);
    const origPos = [...target.positionCm];
    const origRot = [...target.rotationDeg];
    const origHeight = target.props.heightCm;

    useSceneStore.getState().replaceBoardAsset('booth_standee_left', {
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      pixelWidth: 800,
      pixelHeight: 1600,
      aspectRatio: 0.5,
      outerPolygons: [[[0, 0], [1, 0], [1, 1], [0, 1]]],
      holePolygons: [],
    });

    const updated = useSceneStore.getState().objects.find((o) => o.id === 'booth_standee_left');
    assert.equal(updated.props.isPlaceholder, false);
    assert.deepEqual(updated.positionCm, origPos);
    assert.deepEqual(updated.rotationDeg, origRot);
    assert.equal(updated.props.heightCm, origHeight);
    assert.equal(updated.props.widthCm, 95); // 190 * 0.5
  });

  it('recolors all floral objects in 1 click without touching non-floral objects', () => {
    const pastel = FLORAL_PALETTES.find((p) => p.id === 'pastel_idol');
    useSceneStore.getState().applyFloralPalette(pastel);
    const florals = useSceneStore.getState().objects.filter((o) => o.type === 'floral');
    assert.ok(florals.length >= 2);
    for (const f of florals) {
      assert.equal(f.props.primaryColor, pastel.primary);
      assert.equal(f.props.secondaryColor, pastel.secondary);
      assert.equal(f.props.leafColor, pastel.leafColor);
    }
  });

  it('duplicates an object cleanly and round-trips Scene JSON v1 identically', () => {
    const before = useSceneStore.getState().objects.length;
    useSceneStore.getState().duplicateObject('booth_standee_left');
    assert.equal(useSceneStore.getState().objects.length, before + 1);

    const exported = useSceneStore.getState().exportSceneJson();
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.meta.unit, 'cm');

    useSceneStore.getState().loadTemplate('blank_studio');
    assert.ok(useSceneStore.getState().objects.length < before);

    useSceneStore.getState().importSceneJson(exported);
    assert.equal(useSceneStore.getState().objects.length, before + 1);
    const restoredStandee = useSceneStore.getState().objects.find((o) => o.id === 'booth_standee_left');
    assert.deepEqual(restoredStandee.positionCm, [-148, 0, 28]);
  });

  it('toggles a single light fixture without affecting other lights and toggles a board backlitLed', () => {
    const lights = useSceneStore.getState().objects.filter((o) => o.type === 'light');
    assert.ok(lights.length >= 2);
    const [firstLight, secondLight] = lights;

    assert.notEqual(firstLight.props.enabled, false);
    assert.notEqual(secondLight.props.enabled, false);

    useSceneStore.getState().toggleLightEnabled(firstLight.id);
    let afterOff = useSceneStore.getState().objects;
    assert.equal(afterOff.find((o) => o.id === firstLight.id).props.enabled, false);
    assert.notEqual(afterOff.find((o) => o.id === secondLight.id).props.enabled, false);

    useSceneStore.getState().toggleLightEnabled(firstLight.id);
    let afterOn = useSceneStore.getState().objects;
    assert.equal(afterOn.find((o) => o.id === firstLight.id).props.enabled, true);

    const board = useSceneStore.getState().objects.find((o) => o.id === 'booth_standee_left');
    assert.ok(board);
    const initialLed = Boolean(board.props.backlitLed?.enabled);

    useSceneStore.getState().toggleLightEnabled(board.id);
    const toggledBoard = useSceneStore.getState().objects.find((o) => o.id === board.id);
    assert.equal(toggledBoard.props.backlitLed.enabled, !initialLed);
    assert.equal(toggledBoard.props.backlitLed._restorable, false);

    useSceneStore.getState().toggleLightEnabled(board.id);
    const revertedBoard = useSceneStore.getState().objects.find((o) => o.id === board.id);
    assert.equal(revertedBoard.props.backlitLed.enabled, initialLed);
  });

  it('setAllLightsEnabled turns off all lights & remembers active backlitLeds, restores them, and supports undo/redo', () => {
    const boards = useSceneStore.getState().objects.filter((o) => o.type === 'png_board');
    assert.ok(boards.length >= 2);
    const [litBoard, unlitBoard] = boards;

    useSceneStore.getState().updateObjectProps(litBoard.id, {
      backlitLed: { enabled: true, color: '#ffbf80', intensity: 1.5 },
    });
    useSceneStore.getState().updateObjectProps(unlitBoard.id, {
      backlitLed: { enabled: false, color: '#ffbf80', intensity: 1.0 },
    });

    useSceneStore.getState().setAllLightsEnabled(false);
    let state = useSceneStore.getState();
    const lightsOff = state.objects.filter((o) => o.type === 'light');
    assert.ok(lightsOff.length >= 1);
    for (const l of lightsOff) {
      assert.equal(l.props.enabled, false);
    }
    const litBoardAfterOff = state.objects.find((o) => o.id === litBoard.id);
    const unlitBoardAfterOff = state.objects.find((o) => o.id === unlitBoard.id);
    assert.equal(litBoardAfterOff.props.backlitLed.enabled, false);
    assert.equal(litBoardAfterOff.props.backlitLed._restorable, true);
    assert.equal(unlitBoardAfterOff.props.backlitLed.enabled, false);
    assert.notEqual(unlitBoardAfterOff.props.backlitLed._restorable, true);

    useSceneStore.getState().setAllLightsEnabled(true);
    state = useSceneStore.getState();
    for (const l of state.objects.filter((o) => o.type === 'light')) {
      assert.equal(l.props.enabled, true);
    }
    const litBoardAfterOn = state.objects.find((o) => o.id === litBoard.id);
    const unlitBoardAfterOn = state.objects.find((o) => o.id === unlitBoard.id);
    assert.equal(litBoardAfterOn.props.backlitLed.enabled, true);
    assert.equal(litBoardAfterOn.props.backlitLed._restorable, false);
    assert.equal(unlitBoardAfterOn.props.backlitLed.enabled, false);

    // Undo should revert back to all-off state
    useSceneStore.getState().undo();
    state = useSceneStore.getState();
    for (const l of state.objects.filter((o) => o.type === 'light')) {
      assert.equal(l.props.enabled, false);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.enabled, false);
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed._restorable, true);

    // Redo should restore all-on state
    useSceneStore.getState().redo();
    state = useSceneStore.getState();
    for (const l of state.objects.filter((o) => o.type === 'light')) {
      assert.equal(l.props.enabled, true);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.enabled, true);
  });

  it('recordUndoSnapshot collapses rapid non-history updates into a single undo step and preserves asset dataUrl refs', () => {
    const targetId = 'booth_standee_left';
    const bigDataUrl = 'data:image/png;base64,' + 'A'.repeat(1024);
    useSceneStore.getState().replaceBoardAsset(targetId, {
      dataUrl: bigDataUrl,
      pixelWidth: 500,
      pixelHeight: 1000,
      aspectRatio: 0.5,
      outerPolygons: [[[0, 0], [1, 0], [1, 1], [0, 1]]],
      holePolygons: [],
    });

    const origHeight = useSceneStore.getState().objects.find((o) => o.id === targetId).props.heightCm;
    const undoBefore = useSceneStore.getState().undoStack.length;

    useSceneStore.getState().recordUndoSnapshot();
    assert.equal(useSceneStore.getState().undoStack.length, undoBefore + 1);

    // Verify snapshot keeps dataUrl reference without re-encoding
    const snapshot = useSceneStore.getState().undoStack[useSceneStore.getState().undoStack.length - 1];
    assert.equal(snapshot.find((o) => o.id === targetId).props.asset.dataUrl, bigDataUrl);

    for (let i = 1; i <= 5; i += 1) {
      useSceneStore.getState().updateObjectProps(
        targetId,
        { heightCm: origHeight + i * 5 },
        { recordHistory: false }
      );
    }

    assert.equal(useSceneStore.getState().undoStack.length, undoBefore + 1);
    assert.equal(
      useSceneStore.getState().objects.find((o) => o.id === targetId).props.heightCm,
      origHeight + 25
    );

    useSceneStore.getState().undo();
    assert.equal(
      useSceneStore.getState().objects.find((o) => o.id === targetId).props.heightCm,
      origHeight
    );
  });

  it('kelvinToHex maps blackbody Kelvin temperatures to valid #rrggbb hex and clamps out-of-range inputs', () => {
    const parseRgb = (hex) => {
      assert.match(hex, /^#[0-9a-f]{6}$/);
      return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
      ];
    };

    for (const k of [2700, 3000]) {
      const [r, , b] = parseRgb(kelvinToHex(k));
      assert.ok(r > b, `Expected warm ${k}K to have R (${r}) > B (${b})`);
    }

    for (const k of [5600, 6500]) {
      const [r, g, b] = parseRgb(kelvinToHex(k));
      assert.ok(
        Math.max(r, g, b) - Math.min(r, g, b) <= 35 && Math.min(r, g, b) >= 215,
        `Expected ${k}K to be near-neutral white, got rgb(${r}, ${g}, ${b})`
      );
    }

    const [coolR, , coolB] = parseRgb(kelvinToHex(8500));
    assert.ok(coolB > coolR, `Expected cool 8500K to have B (${coolB}) > R (${coolR})`);

    assert.equal(kelvinToHex(500), kelvinToHex(KELVIN_MIN));
    assert.equal(kelvinToHex(25000), kelvinToHex(KELVIN_MAX));
  });

  it('setAllLightsKelvin updates all lights and active backlit LEDs, sets environment.lightsKelvin, and supports undo/redo', () => {
    const boards = useSceneStore.getState().objects.filter((o) => o.type === 'png_board');
    assert.ok(boards.length >= 2);
    const [litBoard, unlitBoard] = boards;

    useSceneStore.getState().updateObjectProps(litBoard.id, {
      backlitLed: { enabled: true, color: '#ffbf80', intensity: 1.5 },
    });
    useSceneStore.getState().updateObjectProps(unlitBoard.id, {
      backlitLed: { enabled: false, color: '#ffbf80', intensity: 1.0 },
    });

    const beforeLights = useSceneStore.getState().objects
      .filter((o) => o.type === 'light')
      .map((l) => ({ id: l.id, color: l.props.color, kelvin: l.props.kelvin }));

    const expectedHex = kelvinToHex(5600);
    useSceneStore.getState().setAllLightsKelvin(5600);

    let state = useSceneStore.getState();
    assert.equal(state.environment.lightsKelvin, 5600);
    const lightsAfter = state.objects.filter((o) => o.type === 'light');
    assert.ok(lightsAfter.length >= 1);
    for (const l of lightsAfter) {
      assert.equal(l.props.kelvin, 5600);
      assert.equal(l.props.color, expectedHex);
    }

    const litAfter = state.objects.find((o) => o.id === litBoard.id);
    const unlitAfter = state.objects.find((o) => o.id === unlitBoard.id);
    assert.equal(litAfter.props.backlitLed.kelvin, 5600);
    assert.equal(litAfter.props.backlitLed.color, expectedHex);
    assert.equal(unlitAfter.props.backlitLed.color, '#ffbf80');
    assert.equal(unlitAfter.props.backlitLed.kelvin, undefined);

    // Undo restores previous light colors & backlitLed
    useSceneStore.getState().undo();
    state = useSceneStore.getState();
    for (const prev of beforeLights) {
      const restored = state.objects.find((o) => o.id === prev.id);
      assert.equal(restored.props.color, prev.color);
      assert.equal(restored.props.kelvin, prev.kelvin);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.color, '#ffbf80');

    // Redo reapplies 5600K to lights and active backlitLed
    useSceneStore.getState().redo();
    state = useSceneStore.getState();
    for (const l of state.objects.filter((o) => o.type === 'light')) {
      assert.equal(l.props.kelvin, 5600);
      assert.equal(l.props.color, expectedHex);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.kelvin, 5600);
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.color, expectedHex);
  });

  it('hslToHex and hexToHsl round-trip accurately within ±2 per RGB channel', () => {
    const parseRgb = (hex) => {
      assert.match(hex, /^#[0-9a-f]{6}$/);
      return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
      ];
    };

    for (const sample of ['#ff5ca8', '#3b82f6', '#34d399', '#ffbe3d']) {
      const { h, s, l } = hexToHsl(sample);
      const roundTrip = hslToHex(h, s, l);
      const [r1, g1, b1] = parseRgb(sample);
      const [r2, g2, b2] = parseRgb(roundTrip);
      assert.ok(
        Math.abs(r1 - r2) <= 2 && Math.abs(g1 - g2) <= 2 && Math.abs(b1 - b2) <= 2,
        `Round-trip mismatch for ${sample} -> hsl(${h},${s},${l}) -> ${roundTrip}`
      );
    }
  });

  it('setAllLightsColor updates all lights and active backlit LEDs, sets RGB environment state, and supports undo/redo', () => {
    const boards = useSceneStore.getState().objects.filter((o) => o.type === 'png_board');
    assert.ok(boards.length >= 2);
    const [litBoard, unlitBoard] = boards;

    useSceneStore.getState().updateObjectProps(litBoard.id, {
      backlitLed: { enabled: true, color: '#ffbf80', kelvin: 3200, intensity: 1.5 },
    });
    useSceneStore.getState().updateObjectProps(unlitBoard.id, {
      backlitLed: { enabled: false, color: '#ffbf80', intensity: 1.0 },
    });

    const beforeLights = useSceneStore.getState().objects
      .filter((o) => o.type === 'light')
      .map((l) => ({ id: l.id, color: l.props.color, kelvin: l.props.kelvin }));

    useSceneStore.getState().setAllLightsColor('#a855f7');

    let state = useSceneStore.getState();
    assert.equal(state.environment.lightsColorMode, 'rgb');
    assert.equal(state.environment.lightsRgbColor, '#a855f7');
    const lightsAfter = state.objects.filter((o) => o.type === 'light');
    assert.ok(lightsAfter.length >= 1);
    for (const l of lightsAfter) {
      assert.equal(l.props.color, '#a855f7');
      assert.equal(l.props.kelvin, null);
    }

    const litAfter = state.objects.find((o) => o.id === litBoard.id);
    const unlitAfter = state.objects.find((o) => o.id === unlitBoard.id);
    assert.equal(litAfter.props.backlitLed.color, '#a855f7');
    assert.equal(litAfter.props.backlitLed.kelvin, null);
    assert.equal(unlitAfter.props.backlitLed.color, '#ffbf80');
    assert.equal(unlitAfter.props.backlitLed.kelvin, undefined);

    // Undo restores previous light colors & backlitLed
    useSceneStore.getState().undo();
    state = useSceneStore.getState();
    for (const prev of beforeLights) {
      const restored = state.objects.find((o) => o.id === prev.id);
      assert.equal(restored.props.color, prev.color);
      assert.equal(restored.props.kelvin, prev.kelvin);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.color, '#ffbf80');
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.kelvin, 3200);

    // Redo reapplies #a855f7 to lights and active backlitLed
    useSceneStore.getState().redo();
    state = useSceneStore.getState();
    for (const l of state.objects.filter((o) => o.type === 'light')) {
      assert.equal(l.props.color, '#a855f7');
      assert.equal(l.props.kelvin, null);
    }
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.color, '#a855f7');
    assert.equal(state.objects.find((o) => o.id === litBoard.id).props.backlitLed.kelvin, null);
  });

  it('multi-select actions update selectedIds & selectedId accurately and stay synced after removeObject and undo', () => {
    const store = useSceneStore.getState();
    const objs = store.objects;
    assert.ok(objs.length >= 5);
    const [o0, o1, o2, o3, o4] = objs;

    // selectObject keeps selectedIds synced
    store.selectObject(o1.id);
    assert.equal(useSceneStore.getState().selectedId, o1.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o1.id]);

    // toggleSelectObject adds and removes without losing primary selectedId
    store.toggleSelectObject(o3.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o1.id, o3.id]);
    assert.equal(useSceneStore.getState().selectedId, o3.id);

    store.toggleSelectObject(o3.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o1.id]);
    assert.equal(useSceneStore.getState().selectedId, o1.id);

    // selectObjectsRange from anchor o1 to o3 includes o1, o2, o3 uniquely
    store.selectObjectsRange(o3.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o1.id, o2.id, o3.id]);
    assert.equal(useSceneStore.getState().selectedId, o3.id);

    // setSelectedIds deduplicates and filters invalid IDs
    store.setSelectedIds([o0.id, 'non_existent_id', o2.id, o0.id, o4.id]);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o0.id, o2.id, o4.id]);
    assert.equal(useSceneStore.getState().selectedId, o4.id);

    // removeObject removes deleted id from selectedIds and updates selectedId
    store.removeObject(o4.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o0.id, o2.id]);
    assert.equal(useSceneStore.getState().selectedId, o2.id);

    // Adding an object selects it; undoing removes it from objects and clears stale selection
    const added = createPngBoardObject({ id: 'multi_sel_tmp', name: 'ชั่วคราว', positionCm: [10, 0, 10] });
    store.addObject(added);
    assert.deepEqual(useSceneStore.getState().selectedIds, ['multi_sel_tmp']);
    store.toggleSelectObject(o0.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, ['multi_sel_tmp', o0.id]);
    store.undo();
    assert.deepEqual(useSceneStore.getState().selectedIds, [o0.id]);
    assert.equal(useSceneStore.getState().selectedId, o0.id);

    // clearSelection empties both fields; range without anchor falls back to target
    store.clearSelection();
    assert.equal(useSceneStore.getState().selectedId, null);
    assert.deepEqual(useSceneStore.getState().selectedIds, []);

    store.selectObjectsRange(o2.id);
    assert.equal(useSceneStore.getState().selectedId, o2.id);
    assert.deepEqual(useSceneStore.getState().selectedIds, [o2.id]);
  });

  it('moveObjectsByDelta and updateObjectsBatch transform unlocked items, shift spotlight targetCm, clamp Y >= 0, and undo in 1 step', () => {
    const store = useSceneStore.getState();
    const boards = store.objects.filter((o) => o.type === 'png_board');
    const light = store.objects.find((o) => o.type === 'light' && Array.isArray(o.props?.targetCm));
    assert.ok(boards.length >= 2);
    assert.ok(light);

    const [unlockedBoard, lockedBoard] = boards;
    store.updateObject(unlockedBoard.id, { positionCm: [0, 10, 0], locked: false });
    store.updateObject(lockedBoard.id, { positionCm: [50, 20, 30], locked: true });
    store.updateObject(light.id, { positionCm: [100, 200, 50], locked: false });
    store.updateObjectProps(light.id, { targetCm: [10, 80, 20] });

    const undoBeforeMove = useSceneStore.getState().undoStack.length;
    // dy = -50 should clamp to -10 because unlockedBoard is at y = 10
    store.moveObjectsByDelta([unlockedBoard.id, lockedBoard.id, light.id], [25, -50, -15]);

    let state = useSceneStore.getState();
    assert.equal(state.undoStack.length, undoBeforeMove + 1);
    assert.deepEqual(state.objects.find((o) => o.id === unlockedBoard.id).positionCm, [25, 0, -15]);
    assert.deepEqual(state.objects.find((o) => o.id === lockedBoard.id).positionCm, [50, 20, 30]);
    const movedLight = state.objects.find((o) => o.id === light.id);
    assert.deepEqual(movedLight.positionCm, [125, 190, 35]);
    assert.deepEqual(movedLight.props.targetCm, [35, 70, 5]);

    // Single undo reverts all moved items and light targetCm together
    store.undo();
    state = useSceneStore.getState();
    assert.deepEqual(state.objects.find((o) => o.id === unlockedBoard.id).positionCm, [0, 10, 0]);
    assert.deepEqual(state.objects.find((o) => o.id === light.id).positionCm, [100, 200, 50]);
    assert.deepEqual(state.objects.find((o) => o.id === light.id).props.targetCm, [10, 80, 20]);

    // lockFloorY suppresses Y delta while preserving XZ delta
    store.moveObjectsByDelta([unlockedBoard.id], [10, 40, 5], { lockFloorY: true });
    assert.deepEqual(
      useSceneStore.getState().objects.find((o) => o.id === unlockedBoard.id).positionCm,
      [10, 10, 5]
    );

    // updateObjectsBatch patches top-level fields and propsPatch atomically with 1 undo step
    const undoBeforeBatch = useSceneStore.getState().undoStack.length;
    store.updateObjectsBatch({
      [unlockedBoard.id]: { name: 'ป้ายอัปเดตกลุ่ม', propsPatch: { edgeColor: '#ff00aa' } },
      [light.id]: { propsPatch: { intensity: 4.2 } },
    });
    state = useSceneStore.getState();
    assert.equal(state.undoStack.length, undoBeforeBatch + 1);
    assert.equal(state.objects.find((o) => o.id === unlockedBoard.id).name, 'ป้ายอัปเดตกลุ่ม');
    assert.equal(state.objects.find((o) => o.id === unlockedBoard.id).props.edgeColor, '#ff00aa');
    assert.equal(state.objects.find((o) => o.id === light.id).props.intensity, 4.2);

    store.undo();
    state = useSceneStore.getState();
    assert.notEqual(state.objects.find((o) => o.id === unlockedBoard.id).name, 'ป้ายอัปเดตกลุ่ม');
    assert.notEqual(state.objects.find((o) => o.id === light.id).props.intensity, 4.2);
  });

  it('rotateObjectsAroundCenter, duplicateObjects, and removeObjects execute atomically with single Undo/Redo', () => {
    const store = useSceneStore.getState();
    const b1 = createPngBoardObject({
      id: 'rot_a',
      name: 'ป้ายซ้าย',
      positionCm: [-100, 0, 0],
      rotationDeg: [0, 10, 0],
      locked: false,
    });
    const b2 = createPngBoardObject({
      id: 'rot_b',
      name: 'ป้ายขวา',
      positionCm: [100, 0, 0],
      rotationDeg: [0, 350, 0],
      locked: false,
    });
    const bLocked = createPngBoardObject({
      id: 'rot_locked',
      name: 'ป้ายล็อก',
      positionCm: [0, 0, 50],
      rotationDeg: [0, 0, 0],
      locked: true,
    });
    store.addObject(b1, { select: false });
    store.addObject(b2, { select: false });
    store.addObject(bLocked, { select: false });

    // 1. rotateObjectsAroundCenter (+90 deg CCW around Y): (-100,0) -> (0,100), (100,0) -> (0,-100)
    const undoBeforeRot = useSceneStore.getState().undoStack.length;
    store.rotateObjectsAroundCenter(['rot_a', 'rot_b', 'rot_locked'], 90);

    let state = useSceneStore.getState();
    assert.equal(state.undoStack.length, undoBeforeRot + 1);
    const rotA = state.objects.find((o) => o.id === 'rot_a');
    const rotB = state.objects.find((o) => o.id === 'rot_b');
    const rotLocked = state.objects.find((o) => o.id === 'rot_locked');
    assert.deepEqual(rotA.positionCm, [0, 0, 100]);
    assert.deepEqual(rotA.rotationDeg, [0, 100, 0]);
    assert.deepEqual(rotB.positionCm, [0, 0, -100]);
    assert.deepEqual(rotB.rotationDeg, [0, 80, 0]); // (350 + 90) % 360 = 80
    assert.deepEqual(rotLocked.positionCm, [0, 0, 50]); // locked skipped

    store.undo();
    assert.deepEqual(useSceneStore.getState().objects.find((o) => o.id === 'rot_a').positionCm, [-100, 0, 0]);
    assert.deepEqual(useSceneStore.getState().objects.find((o) => o.id === 'rot_b').positionCm, [100, 0, 0]);
    store.redo();
    assert.deepEqual(useSceneStore.getState().objects.find((o) => o.id === 'rot_a').positionCm, [0, 0, 100]);
    assert.deepEqual(useSceneStore.getState().objects.find((o) => o.id === 'rot_b').positionCm, [0, 0, -100]);

    // 2. duplicateObjects clones all matching in 1 undo step, unlocks & offsets by [+25, 0, +15], selects copies
    const countBeforeDup = useSceneStore.getState().objects.length;
    const undoBeforeDup = useSceneStore.getState().undoStack.length;
    store.duplicateObjects(['rot_a', 'rot_locked']);

    state = useSceneStore.getState();
    assert.equal(state.undoStack.length, undoBeforeDup + 1);
    assert.equal(state.objects.length, countBeforeDup + 2);
    assert.equal(state.selectedIds.length, 2);
    assert.equal(state.selectedId, state.selectedIds[1]);
    const [dupA, dupLocked] = state.selectedIds.map((id) => state.objects.find((o) => o.id === id));
    assert.equal(dupA.name, 'ป้ายซ้าย (สำเนา)');
    assert.deepEqual(dupA.positionCm, [25, 0, 115]);
    assert.equal(dupLocked.name, 'ป้ายล็อก (สำเนา)');
    assert.equal(dupLocked.locked, false);
    assert.deepEqual(dupLocked.positionCm, [25, 0, 65]);

    store.undo();
    assert.equal(useSceneStore.getState().objects.length, countBeforeDup);
    assert.deepEqual(useSceneStore.getState().selectedIds, []);
    store.redo();
    assert.equal(useSceneStore.getState().objects.length, countBeforeDup + 2);

    // 3. removeObjects removes only unlocked items in 1 undo step and keeps locked items intact
    store.setSelectedIds(['rot_a', 'rot_b', 'rot_locked']);
    const countBeforeRemove = useSceneStore.getState().objects.length;
    const undoBeforeRemove = useSceneStore.getState().undoStack.length;
    store.removeObjects(['rot_a', 'rot_b', 'rot_locked']);

    state = useSceneStore.getState();
    assert.equal(state.undoStack.length, undoBeforeRemove + 1);
    assert.equal(state.objects.length, countBeforeRemove - 2);
    assert.equal(state.objects.some((o) => o.id === 'rot_a'), false);
    assert.equal(state.objects.some((o) => o.id === 'rot_b'), false);
    assert.equal(state.objects.some((o) => o.id === 'rot_locked'), true);
    assert.deepEqual(state.selectedIds, ['rot_locked']);
    assert.equal(state.selectedId, 'rot_locked');

    store.undo();
    assert.equal(useSceneStore.getState().objects.length, countBeforeRemove);
    assert.equal(useSceneStore.getState().objects.some((o) => o.id === 'rot_a'), true);
    assert.equal(useSceneStore.getState().objects.some((o) => o.id === 'rot_b'), true);

    store.redo();
    assert.equal(useSceneStore.getState().objects.length, countBeforeRemove - 2);
    assert.equal(useSceneStore.getState().objects.some((o) => o.id === 'rot_a'), false);
  });

  it('wattage helpers are monotonic, round-trip within ±1W across presets, resolve legacy props, and compute lumens', () => {
    const lightTypes = ['overhead_spot', 'floor_uplight', 'point_glow', 'backlit_led'];

    for (const type of lightTypes) {
      const spec = getLightWattSpec(type);
      assert.deepEqual(spec, LIGHT_WATTAGE_SPECS[type]);

      let prevIntensity = 0;
      for (const w of spec.presets) {
        const intensity = wattsToIntensity(w, type);
        assert.ok(
          intensity > prevIntensity,
          `Expected wattsToIntensity(${w}, ${type}) = ${intensity} > ${prevIntensity}`
        );
        prevIntensity = intensity;

        const roundTripped = intensityToWatts(intensity, type);
        assert.ok(
          Math.abs(roundTripped - w) <= 1,
          `Expected round-trip within ±1W for ${type} ${w}W, got ${roundTripped}W`
        );

        const lumens = wattsToLumens(w, type);
        assert.equal(lumens, Math.round(w * spec.lumensPerWatt));
        assert.ok(lumens > 0);
      }
    }

    assert.equal(wattsToIntensity(0, 'overhead_spot'), 0);
    assert.equal(wattsToIntensity(-10, 'floor_uplight'), 0);
    assert.equal(wattsToLumens(0, 'overhead_spot'), 0);

    // Explicit watts (clamped to spec.maxW)
    assert.equal(resolveLightWatts({ lightType: 'overhead_spot', watts: 100 }), 100);
    assert.equal(resolveLightWatts({ lightType: 'backlit_led', watts: 500 }, 'backlit_led'), 100);

    // Legacy intensity-only objects
    const legacySpotIntensity = wattsToIntensity(50, 'overhead_spot');
    assert.ok(
      Math.abs(resolveLightWatts({ lightType: 'overhead_spot', intensity: legacySpotIntensity }) - 50) <= 1
    );
    const legacyLedIntensity = wattsToIntensity(24, 'backlit_led');
    assert.ok(
      Math.abs(resolveLightWatts({ intensity: legacyLedIntensity }, 'backlit_led') - 24) <= 1
    );

    // Empty objects fall back to spec defaultW
    assert.equal(resolveLightWatts({}, 'overhead_spot'), 50);
    assert.equal(resolveLightWatts({}, 'floor_uplight'), 30);
    assert.equal(resolveLightWatts({}, 'point_glow'), 20);
    assert.equal(resolveLightWatts({}, 'backlit_led'), 24);

    // Factories keep watts & intensity synced
    const spot = createLightObject('overhead_spot', { props: { watts: 100 } });
    assert.equal(spot.props.watts, 100);
    assert.equal(spot.props.intensity, wattsToIntensity(100, 'overhead_spot'));

    const boardWithWatts = createPngBoardObject({
      props: { backlitLed: { enabled: true, watts: 36 } },
    });
    assert.equal(boardWithWatts.props.backlitLed.watts, 36);
    assert.equal(boardWithWatts.props.backlitLed.intensity, wattsToIntensity(36, 'backlit_led'));
  });

  it('VENUE_SCENES catalog, starter template defaults, setEnvironment updates, and JSON v1 round-trip persistence', () => {
    const expectedVenues = {
      none: { label: 'ปิดฉาก (เบาเครื่อง)', shortLabel: 'ปิดฉาก' },
      hotel_ballroom: { label: 'ห้องบอลรูมโรงแรม', shortLabel: 'บอลรูม' },
      mall_atrium: { label: 'ลานอีเวนต์ห้าง', shortLabel: 'ลานห้าง' },
      minimal_gallery: { label: 'แกลเลอรีเรียบหรู', shortLabel: 'แกลเลอรี' },
    };

    assert.deepEqual(Object.keys(VENUE_SCENES), Object.keys(expectedVenues));
    for (const [id, spec] of Object.entries(expectedVenues)) {
      assert.equal(VENUE_SCENES[id].id, id);
      assert.equal(VENUE_SCENES[id].label, spec.label);
      assert.equal(VENUE_SCENES[id].shortLabel, spec.shortLabel);
      assert.ok(typeof VENUE_SCENES[id].subtitle === 'string' && VENUE_SCENES[id].subtitle.length > 0);
      assert.match(VENUE_SCENES[id].swatch, /^#[0-9a-f]{6}$/i);
    }

    // All 4 starter templates default to venueScene: 'none'
    const templateIds = [
      'blank_studio',
      'money_cake_giftbox',
      'combo_giant_cake_booth',
      'midnight_backdrop',
    ];
    for (const tplId of templateIds) {
      const tpl = buildStarterTemplate(tplId);
      assert.equal(tpl.environment.venueScene, 'none', `Expected ${tplId} to default venueScene to 'none'`);
    }

    // Update showGrid, venueScene, and lastVenueScene via setEnvironment
    useSceneStore.getState().setEnvironment({
      showGrid: false,
      venueScene: 'hotel_ballroom',
      lastVenueScene: 'hotel_ballroom',
    });

    let env = useSceneStore.getState().environment;
    assert.equal(env.showGrid, false);
    assert.equal(env.venueScene, 'hotel_ballroom');
    assert.equal(env.lastVenueScene, 'hotel_ballroom');

    // JSON v1 round-trip persistence
    const exported = useSceneStore.getState().exportSceneJson();
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.environment.showGrid, false);
    assert.equal(exported.environment.venueScene, 'hotel_ballroom');
    assert.equal(exported.environment.lastVenueScene, 'hotel_ballroom');

    useSceneStore.getState().loadTemplate('blank_studio');
    assert.equal(useSceneStore.getState().environment.showGrid, true);
    assert.equal(useSceneStore.getState().environment.venueScene, 'none');

    useSceneStore.getState().importSceneJson(exported);
    env = useSceneStore.getState().environment;
    assert.equal(env.showGrid, false);
    assert.equal(env.venueScene, 'hotel_ballroom');
    assert.equal(env.lastVenueScene, 'hotel_ballroom');
  });

  it('loadTemplate preserves cloudMeta and scene identity when preserveIdentity is true, and resets when false', () => {
    useSceneStore.getState().importSceneJson(
      {
        meta: {
          sceneCode: '0001',
          title: 'ทดสอบ',
          linkedProjectId: 'P-0386',
          projectId: 'P-0386',
        },
        objects: [],
      },
      {
        cloudMeta: {
          id: 'uuid-existing-1',
          version: 3,
          syncStatus: 'synced',
          thumbnailDriveId: 'thumb-1',
        },
      }
    );

    useSceneStore.getState().loadTemplate('midnight_backdrop', { preserveIdentity: true });
    let state = useSceneStore.getState();
    assert.equal(state.cloudMeta.id, 'uuid-existing-1');
    assert.equal(state.cloudMeta.version, 3);
    assert.equal(state.cloudMeta.syncStatus, 'dirty');
    assert.equal(state.meta.sceneCode, '0001');
    assert.equal(state.meta.title, 'ทดสอบ');
    assert.equal(state.meta.linkedProjectId, 'P-0386');
    assert.ok(state.objects.length > 5);

    useSceneStore.getState().loadTemplate('blank_studio');
    state = useSceneStore.getState();
    assert.equal(state.cloudMeta.id, null);
    assert.equal(state.cloudMeta.version, 1);
  });

  it('importSceneJson does not leak stale meta fields (tags, notes, starterTemplate, linkedProjectId) from previous scene', () => {
    useSceneStore.getState().importSceneJson({
      meta: {
        sceneCode: '0009',
        title: 'แบบงานเดิม',
        linkedProjectId: 'P-9999',
        projectId: 'P-9999',
        tags: ['vip', 'concert'],
        notes: 'โน้ตของงานเก่า',
        starterTemplate: 'midnight_backdrop',
      },
      objects: [],
    });

    assert.deepEqual(useSceneStore.getState().meta.tags, ['vip', 'concert']);
    assert.equal(useSceneStore.getState().meta.notes, 'โน้ตของงานเก่า');
    assert.equal(useSceneStore.getState().meta.starterTemplate, 'midnight_backdrop');

    useSceneStore.getState().importSceneJson({
      meta: {
        sceneCode: '0010',
        title: 'แบบงานใหม่',
      },
      objects: [],
    });

    const nextMeta = useSceneStore.getState().meta;
    assert.equal(nextMeta.sceneCode, '0010');
    assert.equal(nextMeta.title, 'แบบงานใหม่');
    assert.equal(nextMeta.linkedProjectId, null);
    assert.equal(nextMeta.projectId, null);
    assert.equal('tags' in nextMeta, false);
    assert.equal('notes' in nextMeta, false);
    assert.equal('starterTemplate' in nextMeta, false);
  });

  it('tracks cloudMeta.syncStatus dirty-state transitions across UI-only and scene-mutating actions', () => {
    const hydrateSynced = () => {
      const base = buildStarterTemplate('midnight_backdrop');
      useSceneStore.getState().importSceneJson(base, {
        cloudMeta: { id: 'uuid-1', version: 2, syncStatus: 'synced' },
      });
    };

    // 1. Hydrating from cloud keeps syncStatus === 'synced'
    hydrateSynced();
    assert.equal(useSceneStore.getState().cloudMeta.id, 'uuid-1');
    assert.equal(useSceneStore.getState().cloudMeta.version, 2);
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'synced');

    // 2. Non-mutating UI actions keep syncStatus === 'synced'
    const firstObj = useSceneStore.getState().objects[0];
    assert.ok(firstObj);
    useSceneStore.getState().selectObject(firstObj.id);
    useSceneStore.getState().setTransformMode('translate');
    useSceneStore.getState().triggerCameraCommand('fit');
    useSceneStore.getState().setRenderQuality('balanced');
    useSceneStore.getState().recordUndoSnapshot();
    useSceneStore.getState().setEnvironment({
      showGrid: false,
      showHumanRef: false,
      showDimensions: false,
    });
    useSceneStore.getState().setMeta({ title: 'Silent Sync Update' }, { markDirty: false });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'synced');

    // 3. Scene-mutating actions flip syncStatus from 'synced' to 'dirty'
    const resetSynced = () => {
      useSceneStore.getState().setCloudMeta({ syncStatus: 'synced' });
      assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'synced');
    };

    resetSynced();
    useSceneStore.getState().updateObject(firstObj.id, { name: 'ป้ายปรับชื่อ' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().updateObjectProps(firstObj.id, { edgeColor: '#123456' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().moveObjectsByDelta([firstObj.id], [10, 0, 0]);
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    const added = createPngBoardObject({ id: 'dirty_test_obj', name: 'ป้ายทดสอบ', positionCm: [20, 0, 20] });
    useSceneStore.getState().addObject(added);
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().duplicateObject('dirty_test_obj');
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().removeObject('dirty_test_obj');
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().setMeta({ title: 'เปลี่ยนชื่อฉาก' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().setEnvironment({ venueScene: 'ballroom' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().undo();
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    resetSynced();
    useSceneStore.getState().redo();
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'dirty');

    // 4. setCloudMeta restores 'synced'; local unsaved scene stays 'local' when edited
    useSceneStore.getState().setCloudMeta({ syncStatus: 'synced' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'synced');

    useSceneStore.getState().loadTemplate('blank_studio');
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'local');
    useSceneStore.getState().setMeta({ title: 'งานใหม่ในเครื่อง' });
    useSceneStore.getState().addObject(
      createPngBoardObject({ id: 'local_only_obj', name: 'ป้ายโลคัล', positionCm: [0, 0, 0] })
    );
    useSceneStore.getState().setEnvironment({ venueScene: 'hotel_ballroom' });
    assert.equal(useSceneStore.getState().cloudMeta.syncStatus, 'local');
  });
});
