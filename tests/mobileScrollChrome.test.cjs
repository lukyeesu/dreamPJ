const { test } = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');

const compiled = esbuild.buildSync({
  entryPoints: ['src/hooks/useMobileScrollChrome.js'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['react'],
  write: false,
}).outputFiles[0].text;

const loaded = { exports: {} };
new Function('module', 'exports', 'require', compiled)(loaded, loaded.exports, require);
const { createScrollChromeTracker, useMobileScrollChrome, default: defaultExport } = loaded.exports;

test('exports createScrollChromeTracker and useMobileScrollChrome (named + default)', () => {
  assert.equal(typeof createScrollChromeTracker, 'function');
  assert.equal(typeof useMobileScrollChrome, 'function');
  assert.equal(defaultExport, useMobileScrollChrome);
});

test('createScrollChromeTracker does not hide near top or on short pages (maxScroll < 72)', () => {
  const shortPage = createScrollChromeTracker();
  assert.equal(shortPage.update({ rawY: 0, maxScroll: 71 }), false);
  assert.equal(shortPage.update({ rawY: 65, maxScroll: 71 }), false);
  assert.equal(shortPage.update({ rawY: 71, maxScroll: 71 }), false);
  assert.equal(shortPage.update({ rawY: 40, maxScroll: 40 }), false);
  assert.equal(shortPage.update({ rawY: 0, maxScroll: 0 }), false);

  const nearTop = createScrollChromeTracker();
  assert.equal(nearTop.update({ rawY: 0, maxScroll: 800 }), false);
  assert.equal(nearTop.update({ rawY: 20, maxScroll: 800 }), false);
  assert.equal(nearTop.update({ rawY: 24, maxScroll: 800 }), false);
  assert.equal(nearTop.update({ rawY: 40, maxScroll: 800 }), false);
  assert.equal(nearTop.update({ rawY: 47, maxScroll: 800 }), false);

  // Starting right at 48 without >= 16px downward movement also stays visible
  const atBoundary = createScrollChromeTracker();
  assert.equal(atBoundary.reset(48), false);
  assert.equal(atBoundary.update({ rawY: 48, maxScroll: 800 }), false);
});

test('createScrollChromeTracker hides cleanly after scrolling down >= 16px past 48px', () => {
  const tracker = createScrollChromeTracker();
  tracker.reset(48);

  // Sub-pixel micro-jitter is ignored
  assert.equal(tracker.update({ rawY: 48.4, maxScroll: 800 }), false);
  assert.equal(tracker.update({ rawY: 47.9, maxScroll: 800 }), false);

  // Scrolling down < 16px keeps chrome visible
  assert.equal(tracker.update({ rawY: 54, maxScroll: 800 }), false); // +6px
  assert.equal(tracker.update({ rawY: 63, maxScroll: 800 }), false); // +15px total

  // Crossing >= 16px downward past 48px hides chrome
  assert.equal(tracker.update({ rawY: 64, maxScroll: 800 }), true); // +16px total
  assert.equal(tracker.update({ rawY: 120, maxScroll: 800 }), true);
});

test('createScrollChromeTracker reveals cleanly on small upward scroll (>= 8px) or returning near top (<= 24px)', () => {
  const tracker = createScrollChromeTracker();
  tracker.reset(100);
  assert.equal(tracker.update({ rawY: 130, maxScroll: 800 }), true);

  // Small upward scroll < 8px stays hidden
  assert.equal(tracker.update({ rawY: 126, maxScroll: 800 }), true); // -4px
  assert.equal(tracker.update({ rawY: 123, maxScroll: 800 }), true); // -7px total

  // Reaching >= 8px upward scroll reveals chrome
  assert.equal(tracker.update({ rawY: 122, maxScroll: 800 }), false); // -8px total

  // Hide again, then return near top (<= 24px) -> immediate reveal
  assert.equal(tracker.update({ rawY: 200, maxScroll: 800 }), true);
  assert.equal(tracker.update({ rawY: 24, maxScroll: 800 }), false);

  assert.equal(tracker.update({ rawY: 180, maxScroll: 800 }), true);
  assert.equal(tracker.update({ rawY: 10, maxScroll: 800 }), false);
});

test('createScrollChromeTracker ignores iOS elastic rubber-band overscroll bounce at bottom and top', () => {
  const tracker = createScrollChromeTracker();
  const maxScroll = 600;

  // Scroll down to bottom so chrome is hidden
  assert.equal(tracker.update({ rawY: 120, maxScroll }), true);
  assert.equal(tracker.update({ rawY: 600, maxScroll }), true);

  // Bottom overscroll past maxScroll and elastic spring-back must NOT flip chrome back to visible
  assert.equal(tracker.update({ rawY: 645, maxScroll }), true);
  assert.equal(tracker.update({ rawY: 680, maxScroll }), true);
  assert.equal(tracker.update({ rawY: 635, maxScroll }), true);
  assert.equal(tracker.update({ rawY: 602, maxScroll }), true);
  assert.equal(tracker.update({ rawY: 600, maxScroll }), true);

  // Top rubber-band pull into negative scrollY reveals chrome and rebound back to 0 must NOT hide it
  assert.equal(tracker.update({ rawY: -35, maxScroll }), false);
  assert.equal(tracker.update({ rawY: -12, maxScroll }), false);
  assert.equal(tracker.update({ rawY: 0, maxScroll }), false);
  assert.equal(tracker.update({ rawY: 18, maxScroll }), false);
});

test('createScrollChromeTracker forces visible when locked or reset (tab change)', () => {
  const tracker = createScrollChromeTracker();
  assert.equal(tracker.update({ rawY: 160, maxScroll: 900 }), true);

  // Locked forces visible immediately
  assert.equal(tracker.update({ rawY: 180, maxScroll: 900, locked: true }), false);

  // After unlocking, must scroll down >= 16px again before hiding
  assert.equal(tracker.update({ rawY: 190, maxScroll: 900, locked: false }), false); // +10px
  assert.equal(tracker.update({ rawY: 196, maxScroll: 900, locked: false }), true); // +16px

  // reset() (e.g. tab switch) forces visible and clears accumulated scroll state
  assert.equal(tracker.reset(0), false);
  assert.equal(tracker.update({ rawY: 30, maxScroll: 900 }), false);
  assert.equal(tracker.update({ rawY: 80, maxScroll: 900 }), true);
});

test('useMobileScrollChrome drives DOM dataset with zero re-renders and handles viewport, overlays, custom reveal, and WeakMap inner scrollers', async () => {
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <div id="app-header-mobile-search"></div>
      <div id="app-header-filter-drawer"></div>
      <main id="main-scroll-container">
        <div id="inner-vertical"></div>
        <div id="inner-horizontal"></div>
        <div role="dialog" aria-modal="true" id="modal-root" style="display:none">
          <div id="modal-scroller"></div>
        </div>
      </main>
      <div id="root"></div>
    </body></html>`,
    { url: 'http://localhost/' }
  );

  // Remove aria-modal initially so blocking overlay is inactive until tested
  const modalRoot = dom.window.document.getElementById('modal-root');
  modalRoot.removeAttribute('aria-modal');

  const prevGlobals = {
    window: global.window,
    document: global.document,
    navigator: global.navigator,
    HTMLElement: global.HTMLElement,
    Event: global.Event,
    CustomEvent: global.CustomEvent,
    requestAnimationFrame: global.requestAnimationFrame,
    cancelAnimationFrame: global.cancelAnimationFrame,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };

  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  global.HTMLElement = dom.window.HTMLElement;
  global.Event = dom.window.Event;
  global.CustomEvent = dom.window.CustomEvent;
  global.requestAnimationFrame = (cb) => setTimeout(cb, 0);
  global.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const { render, act, cleanup } = require('@testing-library/react');

  const flushRaf = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  };

  try {
    let scrollY = 0;
    let innerWidth = 390;
    Object.defineProperty(dom.window, 'innerWidth', { configurable: true, get: () => innerWidth });
    Object.defineProperty(dom.window, 'innerHeight', { configurable: true, get: () => 844 });
    Object.defineProperty(dom.window, 'scrollY', { configurable: true, get: () => scrollY });
    Object.defineProperty(dom.window.document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => 2400,
    });

    const isDraggingRef = { current: { isDragging: false } };
    let renderCount = 0;

    function Host({ enabled = true, locked = false, resetKey = 'tab-a' }) {
      renderCount += 1;
      useMobileScrollChrome({ enabled, locked, resetKey, isDraggingRef });
      return React.createElement('div', null, resetKey);
    }

    const ui = render(React.createElement(Host, { resetKey: 'tab-a' }));
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');
    assert.equal(renderCount, 1);

    // 1. Mobile scroll down hides chrome with ZERO React re-renders
    scrollY = 120;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');
    assert.equal(renderCount, 1);

    // 2. Custom reveal event immediately unlocks & reveals
    dom.window.dispatchEvent(new dom.window.CustomEvent('f2u:mobile-chrome-reveal'));
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    // 3. Scroll down again -> hide, then scroll up >= 8px -> reveal
    scrollY = 200;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    scrollY = 188;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    // 4. Blocking overlay (#app-header-mobile-search > *) prevents hiding and reveals
    scrollY = 300;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    const searchInput = document.createElement('input');
    document.getElementById('app-header-mobile-search').appendChild(searchInput);
    scrollY = 360;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');
    searchInput.remove();

    // 5. Dragging ref prevents hiding and reveals
    scrollY = 440;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    isDraggingRef.current.isDragging = true;
    scrollY = 480;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');
    isDraggingRef.current.isDragging = false;

    // 6. Inner vertical scroller works independently while horizontal scroller is ignored
    const innerVertical = document.getElementById('inner-vertical');
    let innerTop = 0;
    Object.defineProperty(innerVertical, 'scrollHeight', { configurable: true, get: () => 1200 });
    Object.defineProperty(innerVertical, 'clientHeight', { configurable: true, get: () => 400 });
    Object.defineProperty(innerVertical, 'scrollTop', { configurable: true, get: () => innerTop });

    const innerHorizontal = document.getElementById('inner-horizontal');
    Object.defineProperty(innerHorizontal, 'scrollHeight', { configurable: true, get: () => 120 });
    Object.defineProperty(innerHorizontal, 'clientHeight', { configurable: true, get: () => 120 });
    Object.defineProperty(innerHorizontal, 'scrollTop', { configurable: true, get: () => 0 });

    innerTop = 100;
    innerVertical.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    // Horizontal scroller event must NOT flip hidden state
    innerHorizontal.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    // Inner vertical scroll up reveals
    innerTop = 80;
    innerVertical.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    // Scroller inside [role="dialog"] is ignored even when tall
    const modalScroller = document.getElementById('modal-scroller');
    Object.defineProperty(modalScroller, 'scrollHeight', { configurable: true, get: () => 1200 });
    Object.defineProperty(modalScroller, 'clientHeight', { configurable: true, get: () => 300 });
    Object.defineProperty(modalScroller, 'scrollTop', { configurable: true, get: () => 200 });
    modalScroller.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    // 7. Resize to desktop (>= 768) immediately reveals and ignores scroll
    scrollY = 560;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    innerWidth = 1024;
    dom.window.dispatchEvent(new dom.window.Event('resize'));
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    scrollY = 700;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    // 8. Tab switch (resetKey) & unmount keep dataset reset to 'false'
    innerWidth = 390;
    scrollY = 820;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');
    assert.equal(renderCount, 1);

    ui.rerender(React.createElement(Host, { resetKey: 'tab-b' }));
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');

    scrollY = 920;
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    await flushRaf();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'true');

    cleanup();
    assert.equal(document.documentElement.dataset.mobileChromeHidden, 'false');
  } finally {
    cleanup();
    for (const [key, val] of Object.entries(prevGlobals)) {
      if (val === undefined) delete global[key];
      else global[key] = val;
    }
    dom.window.close();
  }
});
