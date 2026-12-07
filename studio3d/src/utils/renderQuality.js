export const QUALITY_STORAGE_KEY = 'flower2u_studio3d_quality_mode';
export const QUALITY_MODES = ['eco', 'high'];

export function detectPortableDevice() {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 1024) return true;
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  ) {
    return true;
  }
  if (
    typeof navigator !== 'undefined' &&
    /ipad|iphone|ipod|android|tablet/i.test(navigator.userAgent || '')
  ) {
    return true;
  }
  if (
    typeof navigator !== 'undefined' &&
    navigator.platform === 'MacIntel' &&
    Number(navigator.maxTouchPoints) > 1
  ) {
    return true;
  }
  return false;
}

export function loadSavedQualityMode() {
  if (typeof window === 'undefined') return 'high';
  try {
    const saved = window.localStorage?.getItem(QUALITY_STORAGE_KEY);
    if (saved === 'eco' || saved === 'high') {
      return saved;
    }
  } catch {
    // Ignore storage read errors and fall back to device detection
  }
  return detectPortableDevice() ? 'eco' : 'high';
}

export function saveQualityMode(mode) {
  const normalized = mode === 'high' ? 'high' : 'eco';
  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem(QUALITY_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage write errors (e.g. private browsing / quota)
  }
  return normalized;
}

export function resolveRenderProfile(qualityMode, isPortable = false) {
  if (qualityMode === 'eco') {
    return {
      mode: 'eco',
      dpr: [1, 1.25],
      antialias: true,
      powerPreference: isPortable ? 'low-power' : 'default',
      keyShadowMapSize: 512,
      maxShadowSpotLights: 1,
      contactShadowsResolution: 128,
      contactShadowsFrames: 1,
      contactShadowsSmooth: false,
    };
  }

  return {
    mode: 'high',
    dpr: [1, 2],
    antialias: true,
    powerPreference: 'high-performance',
    keyShadowMapSize: 1024,
    maxShadowSpotLights: 4,
    contactShadowsResolution: 256,
    contactShadowsFrames: 1,
    contactShadowsSmooth: true,
  };
}
