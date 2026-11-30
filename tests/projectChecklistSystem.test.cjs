const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');

function makeDexieTable(keyName = 'id') {
  const map = new Map();
  return {
    map,
    toArray: async () => Array.from(map.values()).map((r) => structuredClone(r)),
    get: async (id) => (map.has(id) ? structuredClone(map.get(id)) : undefined),
    put: async (row) => {
      map.set(row[keyName], structuredClone(row));
      return row[keyName];
    },
    bulkPut: async (rows) => {
      for (const row of rows) {
        map.set(row[keyName], structuredClone(row));
      }
    },
    delete: async (id) => map.delete(id),
    clear: async () => map.clear(),
    where: (field) => ({
      equals: (val) => ({
        toArray: async () =>
          Array.from(map.values())
            .filter((r) => r[field] === val)
            .map((r) => structuredClone(r)),
        delete: async () => {
          let count = 0;
          for (const [k, v] of map.entries()) {
            if (v[field] === val) {
              map.delete(k);
              count++;
            }
          }
          return count;
        }
      })
    })
  };
}

async function loadChecklistServiceHarness({
  rpcHandler = async () => ({ data: null, error: null }),
  loadWarehouseUnits = async () => ({ units: [] }),
  createIssue = async () => ({ success: true, data: { document_id: 'doc-iss-1' } }),
  resolveWarehousePerson = async () => ({ recipient_id: 'rec-1', name: 'ช่างเอก' }),
  fetchProjectDetailOnDemand = async () => null
} = {}) {
  const checklistDocs = makeDexieTable('id');
  const checklistItems = makeDexieTable('id');
  const projects = makeDexieTable('id');
  const bcMessages = [];
  const rpcCalls = [];
  const issueCalls = [];

  const mockDb = {
    checklist_documents: checklistDocs,
    project_checklist_items: checklistItems,
    projects,
    transaction: async (_mode, ...args) => {
      const fn = args[args.length - 1];
      return await fn();
    }
  };

  const mockClient = {
    rpc: async (fnName, params) => {
      rpcCalls.push({ fnName, params });
      return rpcHandler(fnName, params);
    },
    channel: () => ({
      on() { return this; },
      subscribe() { return this; },
      send: async () => 'ok'
    }),
    removeChannel: () => {}
  };

  class MockBroadcastChannel {
    constructor(name) {
      this.name = name;
    }
    postMessage(msg) {
      bcMessages.push({ channel: this.name, msg });
    }
    close() {}
  }

  const context = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    URL,
    crypto: require('node:crypto').webcrypto,
    BroadcastChannel: MockBroadcastChannel,
    window: {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {}
    },
    CustomEvent: class {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
  });

  const sourcePath = path.join(root, 'src', 'services', 'checklistService.js');
  const code = fs.readFileSync(sourcePath, 'utf8');
  const mod = new vm.SourceTextModule(code, {
    identifier: pathToFileURL(sourcePath).href,
    context
  });

  const deps = {
    './db.js': { db: mockDb, default: mockDb },
    './supabaseClient.js': { getActiveClient: () => mockClient },
    './syncService.js': {
      sanitizeRemoteImageUrl: (val) => {
        if (!val || typeof val !== 'string') return '';
        const trimmed = val.trim();
        if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
        return trimmed;
      },
      fetchProjectDetailOnDemand
    },
    './warehouseService.js': {
      loadWarehouseUnits,
      createIssue: async (args) => {
        issueCalls.push(args);
        return createIssue(args);
      },
      subscribeWarehouseInventoryDocuments: () => () => {},
      generateIdempotencyKey: () => '11111111-1111-4111-8111-111111111111'
    },
    './productionService.js': {
      resolveWarehousePerson
    }
  };

  await mod.link(async (specifier) => {
    const exportsObj = deps[specifier];
    if (!exportsObj) throw new Error(`Unexpected import: ${specifier}`);
    const exportNames = Object.keys(exportsObj);
    const syn = new vm.SyntheticModule(
      exportNames,
      function () {
        for (const key of exportNames) {
          this.setExport(key, exportsObj[key]);
        }
      },
      { context }
    );
    return syn;
  });

  await mod.evaluate();

  return {
    svc: mod.namespace,
    db: mockDb,
    rpcCalls,
    issueCalls,
    bcMessages
  };
}

test('1. Dexie db.js includes version(7) with checklist_documents & parent_id indexes', () => {
  const dbSource = fs.readFileSync(path.join(root, 'src', 'services', 'db.js'), 'utf8');
  assert.match(dbSource, /db\.version\(7\)\.stores\(/);
  assert.match(dbSource, /checklist_documents:\s*'id,\s*doc_number,\s*project_id,\s*version,\s*updated_at,\s*readiness_status'/);
  assert.match(dbSource, /project_checklist_items:\s*'id,\s*document_id,\s*project_id,\s*parent_id,/);
});

test('2. Pure 2-way Parent <-> Sub cascade toggle works for both regular items and banknotes', async () => {
  const { svc } = await loadChecklistServiceHarness();
  const baseItems = [
    { id: 'p-bank', parent_id: null, section: 'production', denomination: 100, required_qty: 50, status: 'todo' },
    { id: 'c-1', parent_id: 'p-bank', section: 'production', denomination: 100, required_qty: 20, status: 'todo' },
    { id: 'c-2', parent_id: 'p-bank', section: 'production', denomination: 100, required_qty: 30, status: 'todo' },
    { id: 'p-plain', parent_id: null, section: 'production', required_qty: 1, status: 'todo' }
  ];

  // Ticking parent cascades to all children
  const afterParentTick = svc.applyLocalToggleCascade(baseItems, 'p-bank', true, 'ช่างเอก');
  assert.equal(afterParentTick.find((i) => i.id === 'p-bank').status, 'ready');
  assert.equal(afterParentTick.find((i) => i.id === 'c-1').status, 'ready');
  assert.equal(afterParentTick.find((i) => i.id === 'c-2').status, 'ready');
  assert.equal(afterParentTick.find((i) => i.id === 'p-plain').status, 'todo');

  // Unticking 1 child unchecks parent while leaving sibling checked -> partial progress is 25% (0.5 / 2)
  const afterChildUntick = svc.applyLocalToggleCascade(afterParentTick, 'c-2', false, 'ช่างเอก');
  assert.equal(afterChildUntick.find((i) => i.id === 'c-2').status, 'todo');
  assert.equal(afterChildUntick.find((i) => i.id === 'c-1').status, 'ready');
  assert.equal(afterChildUntick.find((i) => i.id === 'p-bank').status, 'todo');
  const partialSummary = svc.computeChecklistSummary(afterChildUntick);
  assert.equal(partialSummary.readyMain, 0);
  assert.equal(partialSummary.progressPct, 25);

  // Single parent with 2 sub-items, 1 checked -> 50%
  const singleParentHalf = svc.computeChecklistSummary([
    { id: 'p1', parent_id: null, section: 'production', status: 'todo' },
    { id: 's1', parent_id: 'p1', section: 'production', status: 'ready' },
    { id: 's2', parent_id: 'p1', section: 'production', status: 'todo' }
  ]);
  assert.equal(singleParentHalf.progressPct, 50);

  // Re-ticking last child auto-completes parent
  const afterChildRetick = svc.applyLocalToggleCascade(afterChildUntick, 'c-2', true, 'ช่างเอก');
  assert.equal(afterChildRetick.find((i) => i.id === 'p-bank').status, 'ready');

  const summary = svc.computeChecklistSummary(afterChildRetick);
  assert.equal(summary.totalMain, 2);
  assert.equal(summary.readyMain, 1);
  assert.equal(summary.missingMain, 1);
  assert.equal(summary.progressPct, 50);

  // Banknote sub-allocation calculator
  const alloc = svc.computeBanknoteSubAllocation(
    { id: 'p-bank', required_qty: 50 },
    afterChildRetick.filter((i) => i.parent_id === 'p-bank')
  );
  assert.equal(alloc.totalBills, 50);
  assert.equal(alloc.allocatedBills, 50);
  assert.equal(alloc.remainingBills, 0);
  assert.equal(alloc.isExact, true);
  assert.equal(alloc.isOver, false);
});

test('3. Optimistic 0ms toggle writes IndexedDB immediately and rolls back cleanly on server error', async () => {
  const docId = 'doc-100';
  const { svc, db } = await loadChecklistServiceHarness({
    rpcHandler: async (fnName) => {
      if (fnName === 'checklist_toggle_ready') {
        return { data: null, error: { message: 'PGRST500 relation broken' } };
      }
      return { data: null, error: null };
    }
  });

  await db.checklist_documents.put({ id: docId, title: 'งานคุณเงิน', version: 1, progress_pct: 0 });
  await db.project_checklist_items.bulkPut([
    { id: 'line-p', document_id: docId, parent_id: null, section: 'production', status: 'todo', sort_order: 0 },
    { id: 'line-c', document_id: docId, parent_id: 'line-p', section: 'production', status: 'todo', sort_order: 1 }
  ]);

  await assert.rejects(
    () => svc.toggleChecklistItemReadySync(docId, 'line-p', true, { actorName: 'ช่างเอก' }),
    (err) => {
      // Rule #14: error must be clean Thai, NEVER leak PGRST/relation/SQL!
      assert.doesNotMatch(err.message, /pgrst|relation|sql|supabase/i);
      return true;
    }
  );

  // Verify rollback restored 'todo' on both parent & child
  assert.equal((await db.project_checklist_items.get('line-p')).status, 'todo');
  assert.equal((await db.project_checklist_items.get('line-c')).status, 'todo');
});

test('3b. Rapid toggle preserves sort_order, image_urls, denomination and never overwrites sibling toggle', async () => {
  const docId = 'doc-rapid';
  const { svc, db } = await loadChecklistServiceHarness({
    rpcHandler: async (fnName, params) => {
      if (fnName === 'checklist_toggle_ready') {
        // Mimic real SQL RPC returning minimal updated_lines WITHOUT top-level sort_order/image_urls/denomination
        await new Promise((r) => setTimeout(r, params.p_line_id === 'item-1' ? 25 : 5));
        return {
          data: {
            document_id: docId,
            version: 2,
            updated_lines: [
              {
                id: params.p_line_id,
                document_id: docId,
                parent_id: null,
                status: params.p_is_ready ? 'ready' : 'todo',
                metadata: { checked_by: params.p_is_ready ? 'ช่างเอก' : null },
                updated_at: new Date().toISOString()
              }
            ]
          },
          error: null
        };
      }
      return { data: null, error: null };
    }
  });

  await db.checklist_documents.put({ id: docId, title: 'งานเทสรัว', version: 1, progress_pct: 100 });
  await db.project_checklist_items.bulkPut([
    {
      id: 'item-1',
      document_id: docId,
      parent_id: null,
      section: 'production',
      description: 'รายการ 1',
      status: 'ready',
      is_checked: true,
      sort_order: 0,
      image_urls: ['https://drive.google.com/uc?id=abc123']
    },
    {
      id: 'item-2',
      document_id: docId,
      parent_id: null,
      section: 'production',
      description: 'ธนบัตร 100 บาท',
      denomination: 100,
      status: 'ready',
      is_checked: true,
      sort_order: 1,
      image_urls: []
    }
  ]);

  // Rapidly untick item-2 while item-1 stays ready
  const res = await svc.toggleChecklistItemReadySync(docId, 'item-2', false, { actorName: 'ช่างเอก' });
  assert.equal(res.items.map((i) => i.id).join(','), 'item-1,item-2'); // exact order preserved!
  assert.equal(res.items[0].status, 'ready');                         // item-1 untouched!
  assert.equal(res.items[0].image_urls[0], 'https://drive.google.com/uc?id=abc123');
  assert.equal(res.items[1].status, 'todo');                          // item-2 unticked!
  assert.equal(res.items[1].sort_order, 1);                           // sort_order preserved!
  assert.equal(res.items[1].denomination, 100);                       // denomination preserved!
});

test('3c. ChecklistPrintSheet generates valid HTML with cover hero photo and aligned sub-item rows', () => {
  const src = fs.readFileSync(
    path.join(root, 'src', 'components', 'checklists', 'ChecklistPrintSheet.jsx'),
    'utf8'
  );
  // Ensure no undefined helper calls like getFirstImage
  assert.doesNotMatch(src, /\bgetFirstImage\b/);
  assert.match(src, /getItemImages\(sub\)/);
  assert.match(src, /hero-photo-wrap/);
  assert.match(src, /178mm/);
  assert.match(src, /127mm/);
  assert.match(src, /class="sub-tr/);
});

test('4. loadChecklistDocumentsLocalFirst purges ghost rows when server returns empty []', async () => {
  const { svc, db } = await loadChecklistServiceHarness({
    rpcHandler: async (fnName) => {
      if (fnName === 'checklist_list_documents') {
        return { data: { documents: [], total_count: 0, has_more: false }, error: null };
      }
      return { data: null, error: null };
    }
  });

  await db.checklist_documents.put({ id: 'ghost-doc', title: 'ลิสต์ที่ถูกลบไปแล้ว', version: 1 });
  const snapshots = [];
  const res = await svc.loadChecklistDocumentsLocalFirst((rows) => snapshots.push(rows));
  assert.equal(snapshots[0].length, 1); // 0ms cached first
  assert.equal(res.length, 0);          // authoritative empty
  assert.equal((await db.checklist_documents.toArray()).length, 0); // ghost purged!
});

test('5. scanAndBorrowToolForChecklist supports both project-linked (PRODUCTION_ISSUE) and standalone (FIELD_ISSUE)', async () => {
  const { svc, issueCalls } = await loadChecklistServiceHarness({
    loadWarehouseUnits: async ({ unit_code }) => ({
      units: [{ unit_code, status: 'AVAILABLE', item: { id: 'it-1', name: 'กรรไกรสีฟ้า' } }]
    })
  });

  // Project-linked checklist
  const r1 = await svc.scanAndBorrowToolForChecklist({
    documentId: 'doc-1',
    docNumber: 'CHK-261130-AAAA',
    checklistTitle: 'Midnight With Ngern',
    projectId: 'P-0309',
    unitCode: 'SC-001',
    userProfile: { staffCode: '2611001', name: 'ช่างเอก' }
  });
  assert.equal(r1.status, 'borrowed');
  assert.equal(issueCalls[0].issueType, 'PRODUCTION_ISSUE');
  assert.equal(issueCalls[0].projectId, 'P-0309');
  assert.equal(issueCalls[0].recipientName, 'ช่างเอก');

  // Standalone checklist (projectId: null)
  const r2 = await svc.scanAndBorrowToolForChecklist({
    documentId: 'doc-2',
    docNumber: 'CHK-261130-BBBB',
    checklistTitle: 'จัดระเบียบโกดัง',
    projectId: null,
    unitCode: 'SC-002',
    userProfile: { staffCode: '2611001', name: 'ช่างเอก' }
  });
  assert.equal(r2.status, 'borrowed');
  assert.equal(issueCalls[1].issueType, 'FIELD_ISSUE');
  assert.equal(issueCalls[1].roundCode, 'CHK-261130-BBBB');
});

test('6. Permissions, Drive Folder & Zero-Native-Dialog / Zero-Tech-Notice compliance across Checklist UI', () => {
  const settingsSrc = fs.readFileSync(path.join(root, 'src', 'Settings.jsx'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'src', 'services', 'syncService.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
  const invSrc = fs.readFileSync(path.join(root, 'src', 'Inventory.jsx'), 'utf8');

  assert.match(settingsSrc, /id:\s*'Checklists'/);
  assert.match(settingsSrc, /value:\s*'checklists'/);
  assert.match(syncSrc, /'Checklists'/);
  assert.match(appSrc, /name:\s*'Checklists'/);
  assert.match(appSrc, /Checklists:\s*'checklists'/);
  assert.match(invSrc, /CHECKLIST_UPDATED/);

  const uiFiles = [
    path.join(root, 'src', 'Checklists.jsx'),
    path.join(root, 'src', 'components', 'modals', 'ProjectChecklistModal.jsx'),
    path.join(root, 'src', 'components', 'checklists', 'ChecklistPhotoPickerModal.jsx'),
    path.join(root, 'src', 'components', 'checklists', 'ChecklistPrintSheet.jsx')
  ];

  for (const file of uiFiles) {
    assert.ok(fs.existsSync(file), `Missing expected UI file: ${file}`);
    const content = fs.readFileSync(file, 'utf8');
    // Rule #11: No native browser dialogs or native date inputs
    assert.doesNotMatch(content, /\bwindow\.(alert|confirm|prompt)\s*\(/, `Banned native dialog in ${file}`);
    assert.doesNotMatch(content, /<input[^>]+type=["'](date|datetime-local)["']/, `Banned native date input in ${file}`);
    // Rule #14: No developer / SQL notices in UI
    assert.doesNotMatch(content, /กรุณารันสคริปต์|Zero-Egress|Supabase SQL/i, `Banned technical notice in ${file}`);
  }
});
