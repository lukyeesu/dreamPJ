const { test } = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');

const compiled = esbuild.buildSync({ entryPoints: ['src/utils/themeManager.js'], bundle: true,
  platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
const loaded = { exports: {} };
new Function('module', 'exports', 'require', compiled)(loaded, loaded.exports, require);
const theme = loaded.exports;

function contrast(a, b) {
  const light = hex => {
    const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const values = [light(a), light(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

function apcaScore(bgHex, textHex) {
  const yOf = hex => {
    const [r, g, b] = hex.slice(1).match(/../g).map(v => (parseInt(v, 16) / 255) ** 2.4);
    return r * 0.2126729 + g * 0.7151522 + b * 0.0721750;
  };
  const bgY = yOf(bgHex);
  const txtY = yOf(textHex);
  const score = txtY > bgY
    ? Math.abs((bgY ** 0.65 - txtY ** 0.62) * 1.14) * 100
    : Math.abs((bgY ** 0.56 - txtY ** 0.57) * 1.14) * 100;
  return score;
}

test('warehouse text remains readable on preset and custom theme colors', () => {
  // Vibrant & medium-pastel tones prefer crisp white text (APCA polarity)
  for (const color of ['#7c3aed', '#8b5cf6', '#a855f7', '#a78bfa', '#c084fc', '#f43f5e', '#f472b6', '#10b981', '#000000', '#777777']) {
    const result = theme.computeThemeColors('custom', 'solid', color);
    assert.equal(result.onMain, '#ffffff', `expected white text on ${color}`);
    assert.ok(apcaScore(color, result.onMain) >= 55, `APCA button contrast on ${color}`);
    assert.ok(contrast('#ffffff', result.ink) >= 4.5, `ink ${color}`);
  }
  // Very bright / pale pastel tones switch to deep slate dark text
  for (const color of ['#ffffff', '#fde047', '#eab308', '#d8b4fe', '#f9a8d4', '#00ffff', '#34d399']) {
    const result = theme.computeThemeColors('custom', 'solid', color);
    assert.equal(result.onMain, '#0f172a', `expected dark text on ${color}`);
    assert.ok(apcaScore(color, result.onMain) >= 65, `APCA button contrast on ${color}`);
    assert.ok(contrast('#ffffff', result.ink) >= 4.5, `ink ${color}`);
  }
  assert.equal(theme.getContrastYIQ('#fff'), '#0f172a');
  assert.equal(theme.getContrastYIQ('#000'), '#ffffff');
  assert.equal(theme.computeThemeInk('invalid'), '#0f172a');
});

test('changing theme updates live variables without duplicating the stylesheet', () => {
  const dom = new JSDOM('<html><head></head><body></body></html>');
  global.document = dom.window.document;
  try {
    theme.applyThemeVariables('custom', 'solid', '#8b5cf6');
    assert.equal(document.documentElement.style.getPropertyValue('--theme-on-main'), '#ffffff');
    theme.applyThemeVariables('custom', 'solid', '#fde047');
    assert.equal(document.documentElement.style.getPropertyValue('--theme-on-main'), '#0f172a');
    theme.applyThemeVariables('custom', 'solid', '#000000');
    assert.equal(document.documentElement.style.getPropertyValue('--theme-on-main'), '#ffffff');
    assert.equal(document.documentElement.style.getPropertyValue('--theme-main'), '#000000');
    assert.equal(document.querySelectorAll('#nexus-theme-styles').length, 1);
  } finally {
    delete global.document;
    dom.window.close();
  }
});
