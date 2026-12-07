import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRenderProfile } from '../src/utils/renderQuality.js';
import { useSceneStore } from '../src/store/useSceneStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const studioRoot = path.resolve(__dirname, '..');

function readStudioFile(relPath) {
  return fs.readFileSync(path.join(studioRoot, relPath), 'utf8');
}

describe('resolveRenderProfile (Thermal / Render Quality Profiles)', () => {
  it('resolves eco profile for portable devices with low-power thermal budget', () => {
    const profile = resolveRenderProfile('eco', true);
    assert.deepEqual(profile.dpr, [1, 1.25]);
    assert.equal(profile.powerPreference, 'low-power');
    assert.equal(profile.keyShadowMapSize, 512);
    assert.equal(profile.maxShadowSpotLights, 1);
    assert.equal(profile.contactShadowsFrames, 1);
    assert.equal(profile.contactShadowsResolution, 128);
    assert.equal(profile.contactShadowsSmooth, false);
  });

  it('resolves eco profile for desktop devices with default power preference', () => {
    const profile = resolveRenderProfile('eco', false);
    assert.deepEqual(profile.dpr, [1, 1.25]);
    assert.equal(profile.powerPreference, 'default');
    assert.equal(profile.keyShadowMapSize, 512);
    assert.equal(profile.maxShadowSpotLights, 1);
    assert.equal(profile.contactShadowsFrames, 1);
    assert.equal(profile.contactShadowsResolution, 128);
    assert.equal(profile.contactShadowsSmooth, false);
  });

  it('resolves high profile for desktop devices with full resolution and shadows', () => {
    const profile = resolveRenderProfile('high', false);
    assert.deepEqual(profile.dpr, [1, 2]);
    assert.equal(profile.powerPreference, 'high-performance');
    assert.equal(profile.keyShadowMapSize, 1024);
    assert.equal(profile.maxShadowSpotLights, 4);
    assert.equal(profile.contactShadowsFrames, 1);
    assert.equal(profile.contactShadowsResolution, 256);
    assert.equal(profile.contactShadowsSmooth, true);
  });
});

describe('useSceneStore renderQuality state', () => {
  it('exposes renderQuality and setRenderQuality, switches cleanly, and does not leak into exportSceneJson()', () => {
    const initial = useSceneStore.getState();
    assert.ok(initial.renderQuality === 'eco' || initial.renderQuality === 'high');
    assert.equal(typeof initial.setRenderQuality, 'function');

    const prevMode = initial.renderQuality;
    try {
      useSceneStore.getState().setRenderQuality('eco');
      assert.equal(useSceneStore.getState().renderQuality, 'eco');

      useSceneStore.getState().setRenderQuality('high');
      assert.equal(useSceneStore.getState().renderQuality, 'high');

      useSceneStore.getState().setRenderQuality('eco');
      assert.equal(useSceneStore.getState().renderQuality, 'eco');

      const exported = useSceneStore.getState().exportSceneJson();
      assert.equal('renderQuality' in exported, false);
      assert.equal(exported.environment && 'renderQuality' in exported.environment, false);
    } finally {
      useSceneStore.getState().setRenderQuality(prevMode);
    }
  });
});

describe('Thermal & Demand-Rendering Source Invariants', () => {
  it('StudioCanvas.jsx enforces frameloop="demand", preserveDrawingBuffer: false, and shadowMap.autoUpdate = false', () => {
    const source = readStudioFile('src/components/scene/StudioCanvas.jsx');
    assert.match(source, /frameloop="demand"/);
    assert.match(source, /preserveDrawingBuffer:\s*false/);
    assert.match(source, /shadowMap\.autoUpdate\s*=\s*false/);
  });

  it('StudioEnvironment.jsx passes explicit frames prop to <ContactShadows>', () => {
    const source = readStudioFile('src/components/scene/StudioEnvironment.jsx');
    const match = source.match(/<ContactShadows[\s\S]*?\/>/);
    assert.ok(match, 'Expected <ContactShadows ... /> in StudioEnvironment.jsx');
    assert.ok(
      match[0].includes('frames={'),
      'Expected <ContactShadows> to explicitly pass frames={...}'
    );
  });

  it('exportStudioImage.js refreshes shadowMap.needsUpdate before capture', () => {
    const source = readStudioFile('src/engine/exportStudioImage.js');
    assert.match(source, /gl\.shadowMap\.needsUpdate\s*=\s*true/);
  });

  it('neither videoExporter.js nor VideoStudioOverlay.jsx restores setFrameloop("always") and both restore "demand"', () => {
    const exporterSource = readStudioFile('src/engine/videoExporter.js');
    const overlaySource = readStudioFile('src/components/ui/VideoStudioOverlay.jsx');

    assert.doesNotMatch(exporterSource, /setFrameloop\??\.\(\s*['"]always['"]\s*\)|setFrameloop\(\s*['"]always['"]\s*\)/);
    assert.doesNotMatch(overlaySource, /setFrameloop\??\.\(\s*['"]always['"]\s*\)|setFrameloop\(\s*['"]always['"]\s*\)/);
    assert.match(exporterSource, /setFrameloop\(\s*['"]demand['"]\s*\)/);
    assert.match(overlaySource, /setFrameloop\?\.\(\s*['"]demand['"]\s*\)/);
  });

  it('RightInspectorPanel.jsx exposes quality-mode-eco and quality-mode-high buttons', () => {
    const source = readStudioFile('src/components/ui/RightInspectorPanel.jsx');
    assert.ok(source.includes('data-testid="quality-mode-eco"'));
    assert.ok(source.includes('data-testid="quality-mode-high"'));
  });
});
