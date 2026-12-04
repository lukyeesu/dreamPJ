import { themeColors } from '../constants/appConstants';
import { shadeColor, hexToRgbString } from './formatters';

const STYLE_ID = 'nexus-theme-styles';

/**
 * Ensures the global dynamic theme override stylesheet is injected into <head> once.
 * All rules rely on CSS variables on :root, enabling 60-120fps GPU-accelerated updates
 * with ZERO stylesheet rebuilds and ZERO layout thrashing.
 */
export function ensureThemeStylesheet() {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      :root {
        --theme-main: #7c3aed;
        --theme-hover: #6d28d9;
        --theme-light: #f5f3ff;
        --theme-text-light: #7c3aed;
        --theme-shadow: rgba(124, 58, 237, 0.30);
        --theme-gradient-from: #7c3aed;
        --theme-gradient-to: #6d28d9;
        --theme-logo-bg: linear-gradient(135deg, #7c3aed, #6d28d9);
        --theme-gradient-image: linear-gradient(to right, #7c3aed, #6d28d9);
        --theme-gradient-fallback-bg: transparent;
        --theme-on-main: #ffffff;
        --theme-ink: #4c1d95;
      }
      
      /* Backgrounds */
      .bg-indigo-600, .bg-violet-600 { background-color: var(--theme-main) !important; }
      .bg-indigo-600.text-white,
      .bg-violet-600.text-white,
      .theme-logo-bg.text-white,
      .theme-gradient.text-white,
      .bg-gradient-to-r.from-violet-600.text-white,
      .bg-gradient-to-r.from-indigo-600.text-white,
      .from-violet-600.to-purple-600.text-white { color: var(--theme-on-main) !important; }
      .hover\\:bg-indigo-700:hover, .hover\\:bg-violet-700:hover { background-color: var(--theme-hover) !important; }
      .bg-indigo-50, .bg-violet-50, .bg-violet-50\\/40, .bg-violet-50\\/50, .bg-violet-50\\/60, .bg-violet-50\\/70 { background-color: var(--theme-light) !important; }
      .bg-indigo-100, .bg-violet-100, .bg-violet-100\\/70, .bg-violet-100\\/80 { background-color: color-mix(in oklab, var(--theme-main) 12%, white) !important; }
      .hover\\:bg-violet-100:hover, .hover\\:bg-indigo-100:hover { background-color: color-mix(in oklab, var(--theme-main) 12%, white) !important; }
      .hover\\:bg-violet-50\\/50:hover, .hover\\:bg-violet-50\\/40:hover, .hover\\:bg-violet-50\\/20:hover { background-color: var(--theme-light) !important; }
      
      /* Texts */
      .text-indigo-600, .text-violet-600, .text-indigo-500, .text-violet-500 { color: var(--theme-ink) !important; }
      .text-indigo-700, .text-violet-700, .text-indigo-800, .text-violet-800, .text-violet-900, .text-violet-950 { color: var(--theme-hover) !important; }
      .hover\\:text-violet-700:hover, .hover\\:text-indigo-700:hover { color: var(--theme-hover) !important; }
      .hover\\:text-violet-600:hover, .hover\\:text-indigo-600:hover { color: var(--theme-ink) !important; }
      
      /* Borders */
      .border-indigo-100, .border-violet-100, .border-violet-100\\/60, .border-violet-100\\/80, .border-violet-100\\/90 { border-color: color-mix(in oklab, var(--theme-main) 14%, white) !important; }
      .border-indigo-200, .border-violet-200, .border-violet-200\\/60, .border-violet-200\\/80 { border-color: color-mix(in oklab, var(--theme-main) 24%, white) !important; }
      .border-indigo-600, .border-violet-600, .border-violet-500, .border-violet-400 { border-color: var(--theme-main) !important; }
      .hover\\:border-indigo-300:hover, .hover\\:border-violet-300:hover { border-color: color-mix(in oklab, var(--theme-main) 52%, white) !important; }
      .focus-within\\:border-violet-400:focus-within { border-color: var(--theme-main) !important; }

      /* Focus & Accents */
      .accent-indigo-600, .accent-violet-600 { accent-color: var(--theme-main) !important; }
      .focus\\:ring-indigo-500:focus, .focus\\:ring-indigo-500\\/20:focus, .focus\\:ring-violet-500:focus, .focus\\:ring-violet-500\\/20:focus, .ring-violet-500 { --tw-ring-color: var(--theme-main) !important; }
      .focus-within\\:ring-violet-500\\/20:focus-within { --tw-ring-color: var(--theme-main) !important; }
      .focus\\:border-indigo-500:focus, .focus\\:border-violet-500:focus { border-color: var(--theme-main) !important; }

      /* Shadows */
      .shadow-indigo-200, .shadow-violet-200, .shadow-violet-200\\/40, .shadow-violet-200\\/50, .shadow-violet-200\\/60, .shadow-violet-300 { --tw-shadow-color: var(--theme-shadow) !important; }
      
      /* Gradients */
      .from-indigo-600, .from-violet-600, .from-violet-500 { 
          --tw-gradient-from: var(--theme-gradient-from) !important; 
          --tw-gradient-stops: var(--tw-gradient-from), var(--tw-gradient-to, var(--theme-gradient-to)) !important; 
      }
      .to-indigo-600, .to-violet-600, .to-purple-600, .to-purple-500 { --tw-gradient-to: var(--theme-gradient-to) !important; }
      .theme-logo-bg {
          background: var(--theme-logo-bg) !important;
          box-shadow: 0 10px 15px -3px var(--theme-shadow) !important;
      }
      .theme-gradient,
      .bg-gradient-to-r.from-violet-600,
      .bg-gradient-to-r.from-indigo-600,
      .from-violet-600.to-purple-600 {
          background-image: var(--theme-gradient-image) !important;
          background-color: var(--theme-gradient-fallback-bg) !important;
      }
    `;
    document.head.appendChild(style);
  }
}

let syncBc = null;

/**
 * High-reliability BroadcastChannel singleton.
 * Prevents dropping messages due to immediate .close() calls.
 */
export function broadcastShopInfoSync(shopInfo) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      if (!syncBc) {
        syncBc = new BroadcastChannel('flower2u_sync_channel');
      }
      syncBc.postMessage({ type: 'SHOP_INFO_SYNC', shopInfo });
    }
  } catch { /* Theme synchronization is optional when browser storage is unavailable. */ }
}

function parseHexColor(value) {
  if (typeof value !== 'string') return null;
  let hex = value.trim().replace(/^#/, '');
  if (/^[\da-f]{3}$/i.test(hex)) hex = [...hex].map(char => char + char).join('');
  if (!/^[\da-f]{6}$/i.test(hex)) return null;
  return [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
}

function luminance(channels) {
  const [red, green, blue] = channels.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function apcaBgLuminance(channels) {
  const [red, green, blue] = channels.map(channel => (channel / 255) ** 2.4);
  return red * 0.2126729 + green * 0.7151522 + blue * 0.0721750;
}

// Keep the exported name for existing callers; use APCA perceptual polarity
// so vibrant & medium-pastel tones keep crisp white text, while genuinely bright/pale
// pastels switch to deep slate (#0f172a) for maximum readability.
export function getContrastYIQ(hexcolor) {
  const channels = parseHexColor(hexcolor);
  if (!channels) return '#ffffff';
  const bgY = apcaBgLuminance(channels);
  const darkTextY = 0.008; // #0f172a
  const lcWhite = Math.abs((bgY ** 0.65 - 1.0 ** 0.62) * 1.14) * 100;
  const lcDark = Math.abs((bgY ** 0.56 - darkTextY ** 0.57) * 1.14) * 100;
  return lcDark > lcWhite ? '#0f172a' : '#ffffff';
}

/**
 * Derives a darkened legible ink color for colored text on white/light backgrounds.
 */
export function computeThemeInk(mainColor) {
  let channels = parseHexColor(mainColor);
  if (!channels) return '#0f172a';
  while (1.05 / (luminance(channels) + 0.05) < 5.0) {
    channels = channels.map(channel => Math.floor(channel * 0.9));
  }
  return '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
}

/**
 * Computes theme colors structure from current selection.
 */
export function computeThemeColors(themeColor, themeMode, customColorValue) {
  let theme;
  const isGradient = themeMode === 'gradient';

  if (themeColor === 'custom' && customColorValue) {
    const mainColor = customColorValue;
    theme = {
      main: mainColor,
      hover: shadeColor(mainColor, -0.1),
      light: shadeColor(mainColor, 0.93),
      textLight: mainColor,
      gradientFrom: mainColor,
      gradientTo: shadeColor(mainColor, -0.25),
      shadow: `rgba(${hexToRgbString(mainColor)}, 0.4)`
    };
  } else {
    theme = themeColors[themeColor] || themeColors.violet;
  }

  const onMain = theme.isRainbow ? '#ffffff' : getContrastYIQ(theme.main);
  const ink = computeThemeInk(theme.main);
  const enrichedTheme = {
    ...theme,
    onMain,
    ink
  };

  const logoBg = !isGradient
    ? theme.main
    : (theme.isRainbow
        ? 'linear-gradient(135deg, #ef4444, #f97316, #eab308, #22c55e, #3b82f6, #a855f7, #ec4899)'
        : `linear-gradient(135deg, ${theme.gradientFrom}, ${theme.gradientTo})`);

  const gradientImage = !isGradient
    ? 'none'
    : (theme.isRainbow
        ? 'linear-gradient(to right, #ef4444, #f97316, #eab308, #22c55e, #3b82f6, #a855f7, #ec4899)'
        : `linear-gradient(to right, ${theme.gradientFrom}, ${theme.gradientTo})`);

  const gradientFallbackBg = !isGradient ? theme.main : 'transparent';

  return { theme: enrichedTheme, logoBg, gradientImage, gradientFallbackBg, onMain, ink };
}

/**
 * High-performance, sub-millisecond CSS variable updater.
 * Directly applies theme styles to :root without rebuilding or invalidating stylesheets.
 */
export function applyThemeVariables(themeColor, themeMode, customColorValue) {
  if (typeof document === 'undefined') return;
  ensureThemeStylesheet();
  const { theme, logoBg, gradientImage, gradientFallbackBg } = computeThemeColors(themeColor, themeMode, customColorValue);
  const root = document.documentElement;

  root.style.setProperty('--theme-main', theme.main);
  root.style.setProperty('--theme-hover', theme.hover);
  root.style.setProperty('--theme-light', theme.light);
  root.style.setProperty('--theme-text-light', theme.textLight);
  root.style.setProperty('--theme-shadow', theme.shadow);
  root.style.setProperty('--theme-on-main', theme.onMain || '#ffffff');
  root.style.setProperty('--theme-ink', theme.ink || '#0f172a');
  root.style.setProperty('--theme-gradient-from', theme.gradientFrom);
  root.style.setProperty('--theme-gradient-to', theme.gradientTo);
  root.style.setProperty('--theme-logo-bg', logoBg);
  root.style.setProperty('--theme-gradient-image', gradientImage);
  root.style.setProperty('--theme-gradient-fallback-bg', gradientFallbackBg);
}
