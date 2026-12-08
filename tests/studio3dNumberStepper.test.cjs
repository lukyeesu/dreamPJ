// 1. Harness must be required FIRST so JSDOM is attached before React loads
require('./helpers/productionUiHarness.cjs');

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const React = require('react');
const { render, fireEvent, cleanup } = require('@testing-library/react');

let cachedModule = null;

async function loadNumberStepper() {
  if (cachedModule) return cachedModule.NumberStepper;

  const absPath = path.resolve(
    __dirname,
    '../studio3d/src/components/ui/RightInspectorPanel.jsx'
  );

  const mockStorePlugin = {
    name: 'mock-studio3d-store',
    setup(build) {
      build.onResolve({ filter: /useSceneStore(\.js)?$/ }, (args) => ({
        path: args.path,
        namespace: 'mock-scene-store',
      }));
      build.onLoad({ filter: /.*/, namespace: 'mock-scene-store' }, () => ({
        contents: `
          const state = {
            recordUndoSnapshot: () => {
              if (typeof global.__STUDIO3D_ON_UNDO_SNAPSHOT__ === 'function') {
                global.__STUDIO3D_ON_UNDO_SNAPSHOT__();
              }
            },
          };
          export const useSceneStore = Object.assign(() => null, {
            getState: () => state,
          });
        `,
        loader: 'js',
      }));
    },
  };

  const result = await esbuild.build({
    entryPoints: [absPath],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    plugins: [mockStorePlugin],
    external: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'lucide-react',
    ],
  });

  const bundledCode = result.outputFiles[0].text;
  const mod = { exports: {} };
  const wrapper = new Function(
    'require',
    'module',
    'exports',
    '__dirname',
    '__filename',
    bundledCode
  );
  wrapper(require, mod, mod.exports, path.dirname(absPath), absPath);
  cachedModule = mod.exports;
  return cachedModule.NumberStepper;
}

function renderControlledStepper(NumberStepper, props = {}) {
  const calls = [];
  const {
    initialValue = 500,
    min = 5,
    max = 1000,
    step = 5,
    label = 'กว้าง',
    unit = 'ซม.',
  } = props;

  function Harness() {
    const [val, setVal] = React.useState(initialValue);
    return React.createElement(NumberStepper, {
      label,
      unit,
      min,
      max,
      step,
      value: val,
      onChange: (next, opts) => {
        calls.push({ value: next, opts });
        setVal(next);
      },
    });
  }

  const view = render(React.createElement(Harness));
  const input = view.getByLabelText(label);
  const incBtn = view.getByLabelText(`เพิ่ม ${label} (กดค้างเพื่อปรับต่อเนื่อง)`);
  const decBtn = view.getByLabelText(`ลด ${label} (กดค้างเพื่อปรับต่อเนื่อง)`);
  return { ...view, input, incBtn, decBtn, calls };
}

test('Studio 3D NumberStepper — local draft editing & deferred clamping', async (suite) => {
  suite.afterEach(() => {
    cleanup();
    global.__STUDIO3D_ON_UNDO_SNAPSHOT__ = undefined;
  });

  const NumberStepper = await loadNumberStepper();
  assert.equal(typeof NumberStepper, 'function', 'NumberStepper must be exported');

  await suite.test('1. Clearing to "" keeps input empty and does not call onChange', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);
    assert.equal(input.value, '500');

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });

    assert.equal(input.value, '');
    assert.equal(calls.length, 0);
  });

  await suite.test('2. Typing "1" keeps "1" without jumping to min=5 or calling onChange', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: '1' } });

    assert.equal(input.value, '1');
    assert.equal(calls.length, 0);
  });

  await suite.test('3. Typing "2" -> "24" -> "240" preserves intermediate drafts and commits 240 once on Enter', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '2' } });
    assert.equal(input.value, '2');
    assert.equal(calls.length, 0);

    fireEvent.change(input, { target: { value: '24' } });
    assert.equal(input.value, '24');
    assert.equal(calls.length, 0);

    fireEvent.change(input, { target: { value: '240' } });
    assert.equal(input.value, '240');
    assert.equal(calls.length, 0);

    fireEvent.keyDown(input, { key: 'Enter' });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, 240);
    assert.equal(input.value, '240');
  });

  await suite.test('4. Typing "4" -> "40" -> "400" then blurring commits 400 once', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '4' } });
    assert.equal(input.value, '4');
    fireEvent.change(input, { target: { value: '40' } });
    assert.equal(input.value, '40');
    fireEvent.change(input, { target: { value: '400' } });
    assert.equal(input.value, '400');
    assert.equal(calls.length, 0);

    fireEvent.blur(input);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, 400);
    assert.equal(input.value, '400');
  });

  await suite.test('5. Typing "1" (below min=5) and pressing Enter clamps to 5 only on commit', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1' } });
    assert.equal(input.value, '1');
    assert.equal(calls.length, 0);

    fireEvent.keyDown(input, { key: 'Enter' });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, 5);
    assert.equal(input.value, '5');
  });

  await suite.test('6. Typing "1500" (above max=1000) and blurring clamps to 1000 only on commit', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1500' } });
    assert.equal(input.value, '1500');
    assert.equal(calls.length, 0);

    fireEvent.blur(input);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, 1000);
    assert.equal(input.value, '1000');
  });

  await suite.test('7. Typing "999" and pressing Escape reverts to previous value without calling onChange', () => {
    const { input, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '999' } });
    assert.equal(input.value, '999');

    fireEvent.keyDown(input, { key: 'Escape' });

    assert.equal(calls.length, 0);
    assert.equal(input.value, '500');
  });

  await suite.test('8. Typing "240" (still focused) and pointerDown on + button steps from 240 to 245', () => {
    let undoCount = 0;
    global.__STUDIO3D_ON_UNDO_SNAPSHOT__ = () => {
      undoCount += 1;
    };

    const { input, incBtn, calls } = renderControlledStepper(NumberStepper);

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '240' } });
    assert.equal(input.value, '240');
    assert.equal(calls.length, 0);

    fireEvent.pointerDown(incBtn, { pointerType: 'mouse', button: 0, pointerId: 1 });
    fireEvent.pointerUp(incBtn, { pointerType: 'mouse', button: 0, pointerId: 1 });

    assert.equal(undoCount, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, 245);
    assert.equal(input.value, '245');
  });

  await suite.test('9. Negative values (min=-1000, max=1000): typing "-" -> "-90" + Enter commits -90', () => {
    const { input, calls } = renderControlledStepper(NumberStepper, {
      initialValue: 0,
      min: -1000,
      max: 1000,
      step: 5,
      label: 'ตำแหน่ง X',
    });

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '-' } });
    assert.equal(input.value, '-');
    assert.equal(calls.length, 0);

    fireEvent.change(input, { target: { value: '-90' } });
    assert.equal(input.value, '-90');
    assert.equal(calls.length, 0);

    fireEvent.keyDown(input, { key: 'Enter' });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].value, -90);
    assert.equal(input.value, '-90');
  });
});
