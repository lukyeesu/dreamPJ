const { loadProductionComponent } = require('./helpers/productionUiHarness.cjs');
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { render, cleanup } = require('@testing-library/react');

afterEach(() => {
  cleanup();
  document.body.innerHTML = '<div id="root"></div>';
});

test('SuspendStaffModal portals its overlay directly to document.body outside animated parent stacking contexts', async () => {
  const SuspendStaffModal = await loadProductionComponent('src/components/modals/SuspendStaffModal.jsx');

  const ui = render(
    React.createElement(
      'div',
      { 'data-testid': 'trapped-parent', className: 'animate-fadeIn' },
      React.createElement(SuspendStaffModal, {
        isOpen: true,
        onClose: () => {},
        staff: {
          id: 'EMP-001',
          staff_code: 'EMP-001',
          name: 'สมชาย ใจดี',
          nickname: 'ชาย',
          username: 'somchai',
          is_active: true,
          is_banned_permanent: false,
        },
        currentUser: {
          staffCode: 'ADM-001',
          username: 'admin',
        },
        onConfirmSuspend: () => {},
        onConfirmUnban: () => {},
        isProcessing: false,
      })
    )
  );

  const trappedParent = ui.getByTestId('trapped-parent');
  const dialog = document.body.querySelector('[role="dialog"]');
  assert.ok(dialog, 'SuspendStaffModal must render a [role="dialog"] element');

  const fixedOverlay = dialog.closest('.fixed');
  assert.ok(fixedOverlay, 'SuspendStaffModal dialog must be inside a .fixed overlay');
  assert.equal(
    fixedOverlay.parentElement,
    document.body,
    'SuspendStaffModal fixed overlay must portal directly to document.body'
  );
  assert.equal(
    trappedParent.contains(dialog),
    false,
    'SuspendStaffModal dialog must not be trapped inside an animated parent container'
  );
});

test('Staff page and attendance modals portal to document.body, avoid root animate-fadeIn traps, and keep dialog semantics & close guard', () => {
  const rootDir = process.cwd();
  const files = [
    { relPath: 'src/Staff.jsx', minPortals: 2, minDialogs: 2 },
    { relPath: 'src/components/modals/SuspendStaffModal.jsx', minPortals: 1, minDialogs: 1 },
    { relPath: 'src/components/staff/StaffAttendanceTab.jsx', minPortals: 2, minDialogs: 2 },
  ];

  const sources = {};

  for (const { relPath, minPortals, minDialogs } of files) {
    const src = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
    sources[relPath] = src;

    assert.match(
      src,
      /import\s*\{\s*createPortal\s*\}\s*from\s*['"]react-dom['"]/,
      `${relPath} must import createPortal from 'react-dom'`
    );

    const portalMatches = src.match(/createPortal\s*\(/g) || [];
    assert.ok(
      portalMatches.length >= minPortals,
      `${relPath} must call createPortal( at least ${minPortals} time(s), found ${portalMatches.length}`
    );

    const bodyTargetMatches = src.match(/document\.body\s*\)/g) || [];
    assert.ok(
      bodyTargetMatches.length >= minPortals,
      `${relPath} must target document.body in at least ${minPortals} createPortal call(s), found ${bodyTargetMatches.length}`
    );

    const roleDialogMatches = src.match(/role="dialog"/g) || [];
    const ariaModalMatches = src.match(/aria-modal="true"/g) || [];
    assert.ok(
      roleDialogMatches.length >= minDialogs,
      `${relPath} must declare role="dialog" at least ${minDialogs} time(s), found ${roleDialogMatches.length}`
    );
    assert.ok(
      ariaModalMatches.length >= minDialogs,
      `${relPath} must declare aria-modal="true" at least ${minDialogs} time(s), found ${ariaModalMatches.length}`
    );
  }

  // Root wrappers in Staff.jsx and StaffAttendanceTab.jsx must not have animate-fadeIn
  const staffSrc = sources['src/Staff.jsx'];
  const staffMainStart = staffSrc.indexOf('function Staff(');
  assert.ok(staffMainStart !== -1, 'Staff.jsx must declare function Staff(');
  const staffRootMatch = staffSrc
    .slice(staffMainStart)
    .match(/return\s*\(\s*\r?\n\s*(<div[^>]+max-w-\[1600px\][^>]*>)/);
  assert.ok(staffRootMatch, 'Staff.jsx must have its page root wrapper div');
  assert.equal(
    staffRootMatch[1].includes('animate-fadeIn'),
    false,
    'Staff.jsx root wrapper must not include animate-fadeIn'
  );

  const attendanceSrc = sources['src/components/staff/StaffAttendanceTab.jsx'];
  const attendanceMainStart = attendanceSrc.indexOf('export default function StaffAttendanceTab');
  assert.ok(attendanceMainStart !== -1, 'StaffAttendanceTab.jsx must export default function StaffAttendanceTab');
  const attendanceRootMatch = attendanceSrc
    .slice(attendanceMainStart)
    .match(/return\s*\(\s*\r?\n\s*(<div[^>]+flex flex-col gap-6[^>]*>)/);
  assert.ok(attendanceRootMatch, 'StaffAttendanceTab.jsx must have its tab root wrapper div');
  assert.equal(
    attendanceRootMatch[1].includes('animate-fadeIn'),
    false,
    'StaffAttendanceTab.jsx root wrapper must not include animate-fadeIn'
  );

  // Verify every fixed inset-0 modal overlay container in all 3 files is wrapped in createPortal(
  for (const { relPath } of files) {
    const src = sources[relPath];
    const modalContainerMatches = [...src.matchAll(/<div className="fixed inset-0 z-\[\d+\][^"]*">/g)];
    assert.ok(modalContainerMatches.length > 0, `${relPath} must contain at least one fixed inset-0 z-[...] modal overlay`);
    for (const m of modalContainerMatches) {
      const lookbehind = src.slice(Math.max(0, m.index - 80), m.index);
      assert.match(
        lookbehind,
        /createPortal\s*\(\s*\(?\s*$/,
        `${relPath} modal overlay "${m[0]}" must be directly wrapped in createPortal(`
      );
    }
  }

  // Staff.jsx Create/Edit modal must still use useModalCloseGuard and keep its gray backdrop without onClick dismissal
  assert.ok(
    staffSrc.includes('useModalCloseGuard'),
    'Staff.jsx must still use useModalCloseGuard'
  );
  const createEditSection = staffSrc.slice(
    staffSrc.indexOf('{/* 5. Create / Edit Staff Modal */}'),
    staffSrc.indexOf('{/* 6. Staff Detail Dossier Modal */}')
  );
  assert.ok(createEditSection.length > 0, 'Staff.jsx must contain Create / Edit Staff Modal section');
  const backdropMatch = createEditSection.match(/\{\/\*\s*Backdrop\s*\*\/\}\s*<div([\s\S]*?)\/>/);
  assert.ok(backdropMatch, 'Staff.jsx Create/Edit modal must render its gray backdrop element');
  assert.equal(
    backdropMatch[1].includes('onClick'),
    false,
    'Staff.jsx Create/Edit modal backdrop must not have onClick dismissal'
  );
});
