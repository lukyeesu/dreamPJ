const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  createCompactFixture,
  setAuthUser,
  recipientId,
  ADMIN_AUTH_ID,
  ACCOUNTANT_AUTH_ID,
  TECH_AUTH_ID,
  DRIVER_AUTH_ID,
  UNMAPPED_AUTH_ID
} = require('./helpers/compactRuntimeHarness.cjs');

const CHECKLIST_SQL_PATH = path.resolve(__dirname, '../database_scripts/add_project_checklist_system.sql');
const CHECKLIST_SQL = fs.readFileSync(CHECKLIST_SQL_PATH, 'utf8');

const FORBIDDEN_FINANCIAL_KEYS = new Set([
  'wage',
  'delivery_fee',
  'deposit_amount',
  'total_revenue',
  'total_expenses',
  'net_profit',
  'payment_status',
  'slips',
  'unit_price',
  'price',
  'backdrop_cost',
  'floral_cost',
  'total_cost',
  'markup_percent',
  'final_price',
  'customer_support_total'
]);

function assertNoFinancialFields(obj, pathPrefix = 'root') {
  if (obj === null || obj === undefined || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertNoFinancialFields(item, `${pathPrefix}[${idx}]`));
    return;
  }
  for (const [key, value] of Object.entries(obj)) {
    assert.ok(
      !FORBIDDEN_FINANCIAL_KEYS.has(key),
      `Forbidden financial field "${key}" leaked at ${pathPrefix}.${key}`
    );
    assertNoFinancialFields(value, `${pathPrefix}.${key}`);
  }
}

async function createChecklistHarness(t) {
  const { pg, cmd, rpc } = await createCompactFixture(t);

  // Enrich fixture projects + child tables to match production schema
  await setAuthUser(pg, null, null);
  await pg.exec(`
    ALTER TABLE public.projects
      ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'งานจัดดอกไม้',
      ADD COLUMN IF NOT EXISTS artist_name TEXT,
      ADD COLUMN IF NOT EXISTS location_name TEXT,
      ADD COLUMN IF NOT EXISTS map_link TEXT,
      ADD COLUMN IF NOT EXISTS raw_delivery_start TEXT,
      ADD COLUMN IF NOT EXISTS raw_delivery_end TEXT,
      ADD COLUMN IF NOT EXISTS delivery_date_display TEXT,
      ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid',
      ADD COLUMN IF NOT EXISTS wage NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS total_revenue NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS total_expenses NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS net_profit NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS customer_support_total NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS note TEXT,
      ADD COLUMN IF NOT EXISTS primary_image_url TEXT,
      ADD COLUMN IF NOT EXISTS images TEXT[] DEFAULT '{}',
      ADD COLUMN IF NOT EXISTS slips TEXT[] DEFAULT '{}';

    CREATE TABLE IF NOT EXISTS public.project_quotation_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      detail TEXT DEFAULT '',
      quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
      unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
      price NUMERIC(12,2) NOT NULL DEFAULT 0,
      item_date DATE,
      sort_order INT DEFAULT 0,
      is_voided BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.project_customer_support (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      denomination INT NOT NULL,
      quantity INT NOT NULL DEFAULT 0,
      price NUMERIC(14,2) NOT NULL DEFAULT 0,
      item_date DATE,
      sort_order INT DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.quotations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      quote_no TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      client_name TEXT,
      project_code TEXT,
      backdrop_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      floral_items JSONB NOT NULL DEFAULT '[]'::jsonb,
      backdrop_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
      floral_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
      total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
      markup_percent NUMERIC(5,2) NOT NULL DEFAULT 30,
      final_price NUMERIC(12,2) NOT NULL DEFAULT 0,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

    UPDATE public.projects
    SET category = 'งานคอนเสิร์ต',
        artist_name = 'Billkin',
        location_name = 'Impact Arena',
        map_link = 'https://maps.google.com/?q=impact',
        raw_delivery_start = '2026-12-01T08:00:00+07:00',
        delivery_date_display = '1 ธ.ค. 2569 08:00',
        payment_status = 'deposit',
        wage = 50000,
        delivery_fee = 3500,
        deposit_amount = 20000,
        total_revenue = 53500,
        total_expenses = 21000,
        net_profit = 32500,
        customer_support_total = 4500,
        note = 'เข้าช่องโหลดฝั่งหลังฮอลล์',
        primary_image_url = 'https://drive.google.com/uc?id=cover1',
        images = ARRAY['https://drive.google.com/uc?id=img1', 'https://drive.google.com/uc?id=img2'],
        slips = ARRAY['https://drive.google.com/uc?id=secret_slip']
    WHERE id = 'P-0001';

    INSERT INTO public.project_quotation_items (project_id, category, detail, quantity, unit_price, price, sort_order, is_voided)
    VALUES
      ('P-0001', 'Backdrop', 'แบคดรอปโค้ง 3x2.4m สีฟ้าพาสเทล', 1, 25000, 25000, 1, false),
      ('P-0001', 'ซุ้มเงิน', 'พวงมาลัยเงินทรงปีกนก', 2, 5000, 10000, 2, false),
      ('P-0001', 'ยกเลิกแล้ว', 'รายการที่ลูกค้ายกเลิก', 1, 9999, 9999, 3, true);

    INSERT INTO public.quotations (
      quote_no, title, client_name, project_code,
      backdrop_items, floral_items,
      backdrop_cost, floral_cost, total_cost, markup_percent, final_price, note
    ) VALUES (
      'QT-2026-001', 'งานแฟนมีต Billkin', 'บ้านเบส BK', 'P-0001',
      '[{"id":"bd-1","materialName":"พลาสวูด 5 มม.","detail":"ไดคัทซุ้มโค้ง","width":3,"height":2.4,"qty":1,"price":5400,"cost":3200}]'::jsonb,
      '[{"id":"fl-1","name":"ดอกไฮเดรนเยียฟ้า","unit":"ก้าน","qty":40,"inventory_id":"inv-1","unit_price":180,"price":7200}]'::jsonb,
      5400, 7200, 12600, 40, 17640, 'เน้นโทนฟ้าขาว'
    );

    INSERT INTO public.project_customer_support (project_id, denomination, quantity, price, sort_order)
    VALUES
      ('P-0001', 100, 10, 1000, 1),
      ('P-0001', 100, 15, 1500, 2),
      ('P-0001', 500, 4, 2000, 3);
  `);

  const tablesBefore = (await pg.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `)).rows.map(r => r.table_name);

  await pg.exec(CHECKLIST_SQL);

  const tablesAfter = (await pg.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `)).rows.map(r => r.table_name);

  return { pg, cmd, rpc, tablesBefore, tablesAfter };
}

test('1. Idempotency, zero new physical tables, partial indexes, and non-destructive role upgrade', async (t) => {
  const { pg, tablesBefore, tablesAfter } = await createChecklistHarness(t);

  assert.deepEqual(tablesAfter, tablesBefore, 'Migration must not create any new physical tables');

  // Re-run script to confirm full idempotency
  await pg.exec(CHECKLIST_SQL);

  // Verify partial indexes exist
  const idxRes = await pg.query(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname IN ('idx_inv_doc_lines_checklist_doc', 'idx_inv_docs_checklist_active')
    ORDER BY indexname
  `);
  assert.equal(idxRes.rows.length, 2, 'Both partial checklist indexes must exist');

  // Verify roles allowed_pages non-destructive append (no duplicates even after 2 runs)
  const rolesRes = await pg.query(`SELECT name, allowed_pages FROM public.roles ORDER BY name`);
  const rolesMap = Object.fromEntries(rolesRes.rows.map(r => [r.name, r.allowed_pages]));

  for (const roleName of ['admin', 'technician', 'driver']) {
    const count = rolesMap[roleName].filter(p => p === 'Checklists').length;
    assert.equal(count, 1, `Role "${roleName}" must contain "Checklists" exactly once`);
  }
  assert.ok(!rolesMap.accountant.includes('Checklists'), 'Accountant must not receive Checklists by default');

  // Verify driver (who has Checklists but NOT Inventory and can_borrow_tools=false) can now access inventory tools via fn_can_access_inventory
  await setAuthUser(pg, DRIVER_AUTH_ID, 'authenticated');
  const invAccess = (await pg.query(`SELECT public.fn_can_access_inventory(auth.uid()) AS ok`)).rows[0].ok;
  assert.equal(invAccess, true, 'Driver with Checklists page must be allowed to access inventory tools');
});

test('2. Project import preview returns safe metadata, aggregated banknotes, and leaks ZERO financial fields', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  const preview = (await pg.query(`SELECT public.checklist_get_project_import_preview('P-0001') AS res`)).rows[0].res;
  assert.ok(preview, 'Preview should not be null for P-0001');
  assertNoFinancialFields(preview, 'preview');

  assert.equal(preview.project.id, 'P-0001');
  assert.equal(preview.project.artist_name, 'Billkin');
  assert.equal(preview.project.location_name, 'Impact Arena');
  assert.equal(preview.project.images.length, 2);

  // Voided quotation item must be excluded
  assert.equal(preview.quotation_items.length, 2);
  assert.equal(preview.quotation_items[0].category, 'Backdrop');
  assert.equal(preview.quotation_items[1].category, 'ซุ้มเงิน');

  // Sanitized quotation specs
  assert.equal(preview.quotation_specs.length, 1);
  assert.equal(preview.quotation_specs[0].backdrop_items[0].materialName, 'พลาสวูด 5 มม.');
  assert.equal(preview.quotation_specs[0].floral_items[0].name, 'ดอกไฮเดรนเยียฟ้า');

  // Aggregated support banknotes ordered DESC by denomination (100: 10+15=25, 500: 4)
  assert.deepEqual(preview.support_banknotes, [
    { denomination: 500, total_qty: 4 },
    { denomination: 100, total_qty: 25 }
  ]);
});

test('3. Standalone & project-linked save, temp parent_id mapping, idempotency, and list summaries', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  // Standalone checklist with client temp IDs
  const idemKey = randomUUID();
  const standalonePayload = {
    title: 'เช็คลิสต์จัดของออกอีเวนต์พิเศษ',
    project_id: null,
    notes: 'เช็คก่อนขึ้นรถ 06:00',
    items: [
      {
        id: 'tmp-p1',
        section: 'production',
        item_kind: 'task',
        description: 'โครงแบคดรอปไม้',
        required_qty: 1,
        unit: 'ชุด',
        metadata: { image_urls: ['https://drive.google.com/uc?id=ref1'] }
      },
      {
        id: 'tmp-c1',
        parent_id: 'tmp-p1',
        section: 'production',
        description: 'โครงเหล็กฐานตั้ง',
        required_qty: 2,
        unit: 'ขา'
      },
      {
        id: 'tmp-c2',
        parent_id: 'tmp-p1',
        section: 'production',
        description: 'แผ่นพลาสวูดหน้าป้าย',
        required_qty: 3,
        unit: 'แผ่น'
      },
      {
        id: 'tmp-t1',
        section: 'tools',
        item_kind: 'tool',
        description: 'กรรไกรตัดกิ่ง',
        required_qty: 2,
        unit: 'อัน'
      }
    ]
  };

  const created = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb, $2::uuid) AS res`,
    [JSON.stringify(standalonePayload), idemKey]
  )).rows[0].res;

  assertNoFinancialFields(created, 'standalone_detail');
  assert.ok(created.document.id);
  assert.match(created.document.doc_number, /^CHK-\d{6}-[A-F0-9]{4}$/);
  assert.equal(created.document.project_id, null);
  assert.equal(created.document.total_main_items, 2);
  assert.equal(created.document.ready_main_items, 0);
  assert.equal(created.document.missing_main_items, 2);
  assert.equal(created.document.progress_pct, 0);
  assert.equal(created.project_preview, null);

  // Verify temp parent_id mapped cleanly to real UUID
  const parentLine = created.items.find(i => i.description === 'โครงแบคดรอปไม้');
  const childLines = created.items.filter(i => i.parent_id === parentLine.id);
  assert.equal(childLines.length, 2, 'Both child lines must link to parent real UUID');

  // Replay with same idempotency key returns identical response
  const replayed = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb, $2::uuid) AS res`,
    [JSON.stringify(standalonePayload), idemKey]
  )).rows[0].res;
  assert.equal(replayed.document.id, created.document.id);

  // Mismatched payload with same idempotency key must reject
  await assert.rejects(
    pg.query(`SELECT public.checklist_save_document($1::jsonb, $2::uuid)`, [
      JSON.stringify({ ...standalonePayload, title: 'Changed Title' }),
      idemKey
    ]),
    /Idempotency|mismatch/i
  );

  // Create project-linked checklist
  const linked = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      title: 'ใบเช็คของ P-0001',
      project_id: 'P-0001',
      items: [
        {
          id: 'tmp-bd',
          section: 'production',
          description: 'แบคดรอปโค้ง 3x2.4m',
          required_qty: 1,
          unit: 'ชุด'
        }
      ]
    })]
  )).rows[0].res;

  assertNoFinancialFields(linked, 'linked_detail');
  assert.equal(linked.document.project_id, 'P-0001');
  // Auto-sync should have appended both 500 (4) and 100 (25) banknote parent lines automatically!
  assert.equal(linked.document.total_main_items, 3);
  const bn100 = linked.items.find(i => i.denomination === 100);
  const bn500 = linked.items.find(i => i.denomination === 500);
  assert.equal(Number(bn100.required_qty), 25);
  assert.equal(Number(bn500.required_qty), 4);

  // List documents
  const list = (await pg.query(`SELECT public.checklist_list_documents(50, 0) AS res`)).rows[0].res;
  assertNoFinancialFields(list, 'list_documents');
  assert.equal(list.total_count, 2);
  assert.equal(list.has_more, false);
  const linkedRow = list.documents.find(d => d.id === linked.document.id);
  assert.equal(linkedRow.project_name, 'Grand Floral Gala P-0001');
  assert.equal(linkedRow.artist_name, 'Billkin');
  assert.equal(linkedRow.project_images_count, 2);
});

test('4. 2-way Parent <-> Sub-item cascade toggle in View Mode', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  const doc = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      title: 'ทดสอบติ๊ก 2 ทาง',
      items: [
        { id: 'p1', section: 'production', description: 'ซุ้มดอกไม้', required_qty: 1, unit: 'ชุด' },
        { id: 'c1', parent_id: 'p1', description: 'ขาตั้งเหล็ก', required_qty: 2, unit: 'ขา' },
        { id: 'c2', parent_id: 'p1', description: 'โฟมโอเอซิส', required_qty: 6, unit: 'ก้อน' },
        { id: 'p2', section: 'tools', description: 'คีมตัดลวด', required_qty: 1, unit: 'อัน' }
      ]
    })]
  )).rows[0].res;

  const p1 = doc.items.find(i => i.description === 'ซุ้มดอกไม้');
  const c1 = doc.items.find(i => i.description === 'ขาตั้งเหล็ก');
  const c2 = doc.items.find(i => i.description === 'โฟมโอเอซิส');

  // 1) Toggle parent READY -> cascades READY to both children
  const t1 = (await pg.query(`SELECT public.checklist_toggle_ready($1::uuid, true) AS res`, [p1.id])).rows[0].res;
  assert.equal(t1.summary.total_main_items, 2);
  assert.equal(t1.summary.ready_main_items, 1);
  assert.equal(t1.summary.progress_pct, 50);
  assert.equal(t1.updated_lines.length, 3);
  assert.ok(t1.updated_lines.every(l => l.status === 'ready'));
  assert.equal(t1.updated_lines[0].metadata.checked_by, 'Technician Person');

  // 2) Uncheck 1 child -> parent automatically reverts to 'todo', sibling stays 'ready', partial sub-item counts 25% (0.5 / 2)
  const t2 = (await pg.query(`SELECT public.checklist_toggle_ready($1::uuid, false) AS res`, [c1.id])).rows[0].res;
  assert.equal(t2.summary.ready_main_items, 0);
  assert.equal(t2.summary.progress_pct, 25);
  const p1After = t2.updated_lines.find(l => l.id === p1.id);
  const c1After = t2.updated_lines.find(l => l.id === c1.id);
  assert.equal(p1After.status, 'todo');
  assert.equal(c1After.status, 'todo');

  // Confirm sibling c2 is still 'ready'
  const dAfter = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [doc.document.id])).rows[0].res;
  assert.equal(dAfter.items.find(i => i.id === c2.id).status, 'ready');

  // 3) Check c1 READY again -> all children ready, so parent automatically becomes 'ready'
  const t3 = (await pg.query(`SELECT public.checklist_toggle_ready($1::uuid, true) AS res`, [c1.id])).rows[0].res;
  assert.equal(t3.summary.ready_main_items, 1);
  assert.equal(t3.updated_lines.find(l => l.id === p1.id).status, 'ready');

  // 4) Uncheck parent -> cascades 'todo' to all children
  const t4 = (await pg.query(`SELECT public.checklist_toggle_ready($1::uuid, false) AS res`, [p1.id])).rows[0].res;
  assert.equal(t4.summary.ready_main_items, 0);
  assert.ok(t4.updated_lines.every(l => l.status === 'todo'));
});

test('5. Live support banknote auto-sync: increases uncheck parent, preserve children, append new denom, respect dismissal until increase', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  // Create linked checklist with denom 100 (25) + 2 child sub-items
  const created = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      title: 'เช็คซุ้มเงิน P-0001',
      project_id: 'P-0001',
      items: [
        {
          id: 'bn-100',
          section: 'production',
          item_kind: 'banknote',
          denomination: 100,
          description: 'ธนบัตร 100 บาท',
          required_qty: 25,
          unit: 'ใบ',
          metadata: { source_type: 'project_support', section: 'production' }
        },
        {
          id: 'bn-100-c1',
          parent_id: 'bn-100',
          description: 'พับดอกกุหลาบ 15 ใบ',
          required_qty: 15,
          unit: 'ใบ'
        },
        {
          id: 'bn-100-c2',
          parent_id: 'bn-100',
          description: 'พับพัด 10 ใบ',
          required_qty: 10,
          unit: 'ใบ'
        }
      ]
    })]
  )).rows[0].res;

  const bn100 = created.items.find(i => i.denomination === 100 && !i.parent_id);
  const c1 = created.items.find(i => i.description === 'พับดอกกุหลาบ 15 ใบ');
  const c2 = created.items.find(i => i.description === 'พับพัด 10 ใบ');

  // Mark denom 100 parent ready (cascades to both children)
  await pg.query(`SELECT public.checklist_toggle_ready($1::uuid, true)`, [bn100.id]);
  const vBeforeSync = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [created.document.id])).rows[0].res.document.version;

  // Customer adds +10 bills of 100 THB (25 -> 35) AND a brand-new denomination 50 THB (20 bills)
  await setAuthUser(pg, null, null);
  await pg.exec(`
    INSERT INTO public.project_customer_support (project_id, denomination, quantity, price, sort_order)
    VALUES
      ('P-0001', 100, 10, 1000, 4),
      ('P-0001', 50, 20, 1000, 5);
  `);

  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');
  const synced = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [created.document.id])).rows[0].res;

  assert.ok(synced.document.version > vBeforeSync, 'Version must bump on auto-sync');

  const synced100 = synced.items.find(i => i.id === bn100.id);
  assert.equal(Number(synced100.required_qty), 35, 'Denom 100 required_qty must auto-update to 35');
  assert.equal(synced100.status, 'todo', 'Parent must auto-uncheck when bills increase');
  assert.equal(synced100.metadata.project_added_delta, 10, 'project_added_delta must record +10');

  // Children must remain completely untouched and still ready!
  const syncedC1 = synced.items.find(i => i.id === c1.id);
  const syncedC2 = synced.items.find(i => i.id === c2.id);
  assert.equal(syncedC1.status, 'ready');
  assert.equal(syncedC2.status, 'ready');

  // Brand-new denom 50 must be auto-appended
  const synced50 = synced.items.find(i => i.denomination === 50 && !i.parent_id);
  assert.ok(synced50, 'New denom 50 row must be auto-appended');
  assert.equal(Number(synced50.required_qty), 20);
  assert.equal(synced50.status, 'todo');

  // Now user deletes denom 50 in Edit mode -> must NOT immediately resurrect!
  const remainingItems = synced.items.filter(i => i.id !== synced50.id);
  const afterDelete50 = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      id: created.document.id,
      title: synced.document.title,
      project_id: 'P-0001',
      items: remainingItems
    })]
  )).rows[0].res;
  assert.equal(afterDelete50.items.find(i => i.denomination === 50), undefined, 'Dismissed denom 50 must not resurrect while qty unchanged');

  // Customer later adds +5 MORE 50-baht bills (20 -> 25) -> MUST re-appear with delta +5!
  await setAuthUser(pg, null, null);
  await pg.exec(`
    INSERT INTO public.project_customer_support (project_id, denomination, quantity, price, sort_order)
    VALUES ('P-0001', 50, 5, 250, 6);
  `);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');
  const resurfaced = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [created.document.id])).rows[0].res;
  const new50 = resurfaced.items.find(i => i.denomination === 50 && !i.parent_id);
  assert.ok(new50, 'Dismissed denom 50 must re-appear when project later increases total count');
  assert.equal(Number(new50.required_qty), 25);
  assert.equal(new50.metadata.project_added_delta, 5);
});

test('6. Live tools custody and unreturned_tools_count for project-linked and standalone checklists', async (t) => {
  const { pg, cmd } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  const projDoc = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({ title: 'Tools P-0001', project_id: 'P-0001', items: [] })]
  )).rows[0].res;

  const standaloneDoc = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({ title: 'Tools Standalone', project_id: null, items: [] })]
  )).rows[0].res;

  // Borrow SC-001 on project P-0001
  await cmd('issue_create', {
    issue_type: 'PRODUCTION_ISSUE',
    project_id: 'P-0001',
    recipient_id: recipientId(1),
    recipient_name: 'Helper 1',
    tool_units: ['SC-001']
  });

  // Borrow SC-002 on FIELD_ROUND matching standaloneDoc.doc_number
  await cmd('issue_create', {
    issue_type: 'FIELD_ISSUE',
    round_code: standaloneDoc.document.doc_number,
    round_title: standaloneDoc.document.title,
    recipient_id: recipientId(2),
    recipient_name: 'Helper 2',
    tool_units: ['SC-002']
  });

  // Check list counts
  const listBefore = (await pg.query(`SELECT public.checklist_list_documents(50, 0) AS res`)).rows[0].res;
  assert.equal(listBefore.documents.find(d => d.id === projDoc.document.id).unreturned_tools_count, 1);
  assert.equal(listBefore.documents.find(d => d.id === standaloneDoc.document.id).unreturned_tools_count, 1);

  // Check detail tools_custody for standalone
  const standDetail = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [standaloneDoc.document.id])).rows[0].res;
  assert.equal(standDetail.tools_custody.length, 1);
  assert.equal(standDetail.tools_custody[0].unit_code, 'SC-002');
  assert.equal(standDetail.tools_custody[0].status, 'BORROWED');
  assert.ok(standDetail.tools_custody[0].active_custody_line_id);

  // Return SC-001 -> unreturned_tools_count drops to 0, but tools_custody preserves RETURNED record with returned_at
  await cmd('tool_return', { returns: [{ unit_code: 'SC-001', condition: 'good' }] });

  const listAfter = (await pg.query(`SELECT public.checklist_list_documents(50, 0) AS res`)).rows[0].res;
  assert.equal(listAfter.documents.find(d => d.id === projDoc.document.id).unreturned_tools_count, 0);

  const projDetail = (await pg.query(`SELECT public.checklist_get_document_detail($1::uuid) AS res`, [projDoc.document.id])).rows[0].res;
  assert.equal(projDetail.tools_custody.length, 1);
  assert.equal(projDetail.tools_custody[0].unit_code, 'SC-001');
  assert.equal(projDetail.tools_custody[0].status, 'RETURNED');
  assert.ok(projDetail.tools_custody[0].returned_at);
  assert.equal(projDetail.tools_custody[0].active_custody_line_id, null);
});

test('7. Zero-Base64 rejection and soft-delete behavior', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  // Reject data: URL
  await assert.rejects(
    pg.query(`SELECT public.checklist_save_document($1::jsonb)`, [JSON.stringify({
      title: 'Bad Base64 Doc',
      items: [{
        description: 'รูป Base64',
        metadata: { image_urls: ['data:image/png;base64,iVBORw0KGgo='] }
      }]
    })]),
    /Zero-Base64|forbidden|data:/i
  );

  // Reject blob: URL
  await assert.rejects(
    pg.query(`SELECT public.checklist_save_document($1::jsonb)`, [JSON.stringify({
      title: 'Bad Blob Doc',
      items: [{
        description: 'รูป Blob',
        metadata: { image_urls: ['blob:https://flower2u.app/abc-123'] }
      }]
    })]),
    /Zero-Base64|forbidden|blob:/i
  );

  // Save valid doc then soft-delete
  const created = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      title: 'Valid Doc To Delete',
      items: [{ description: 'Item A', metadata: { image_urls: ['https://drive.google.com/uc?id=valid'] } }]
    })]
  )).rows[0].res;

  const delRes = (await pg.query(`SELECT public.checklist_delete_document($1::uuid) AS res`, [created.document.id])).rows[0].res;
  assert.equal(delRes.success, true);
  assert.equal(delRes.status, 'CANCELLED');

  // Must not appear in list & detail must reject
  const listRes = (await pg.query(`SELECT public.checklist_list_documents(50, 0) AS res`)).rows[0].res;
  assert.equal(listRes.documents.find(d => d.id === created.document.id), undefined);
  await assert.rejects(
    pg.query(`SELECT public.checklist_get_document_detail($1::uuid)`, [created.document.id]),
    /not found/i
  );

  // Lines must be soft-deleted
  await setAuthUser(pg, null, null);
  const activeLines = (await pg.query(
    `SELECT count(*)::int AS n FROM public.inventory_document_lines WHERE document_id = $1 AND is_active = true`,
    [created.document.id]
  )).rows[0].n;
  assert.equal(activeLines, 0);
});

test('8. Strict server-side RBAC enforcement across all 6 RPCs', async (t) => {
  const { pg } = await createChecklistHarness(t);

  // Create a checklist as Admin first
  await setAuthUser(pg, ADMIN_AUTH_ID, 'authenticated');
  const created = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      title: 'RBAC Test Checklist',
      items: [{ description: 'Test Item' }]
    })]
  )).rows[0].res;
  const docId = created.document.id;
  const lineId = created.items[0].id;

  const assertAllSixDenied = async (label) => {
    await assert.rejects(pg.query(`SELECT public.checklist_list_documents(10, 0)`), /Unauthorized|permission denied/i, `${label}: list`);
    await assert.rejects(pg.query(`SELECT public.checklist_get_project_import_preview('P-0001')`), /Unauthorized|permission denied/i, `${label}: preview`);
    await assert.rejects(pg.query(`SELECT public.checklist_get_document_detail($1::uuid)`, [docId]), /Unauthorized|permission denied/i, `${label}: detail`);
    await assert.rejects(pg.query(`SELECT public.checklist_save_document('{"title":"x"}'::jsonb)`), /Unauthorized|permission denied/i, `${label}: save`);
    await assert.rejects(pg.query(`SELECT public.checklist_toggle_ready($1::uuid, true)`, [lineId]), /Unauthorized|permission denied/i, `${label}: toggle`);
    await assert.rejects(pg.query(`SELECT public.checklist_delete_document($1::uuid)`, [docId]), /Unauthorized|permission denied/i, `${label}: delete`);
  };

  // 1) Accountant (no Checklists in allowed_pages) must be denied on all 6 RPCs
  await setAuthUser(pg, ACCOUNTANT_AUTH_ID, 'authenticated');
  await assertAllSixDenied('accountant');

  // 2) Unmapped auth user must be denied on all 6 RPCs
  await setAuthUser(pg, UNMAPPED_AUTH_ID, 'authenticated');
  await assertAllSixDenied('unmapped');

  // 3) Anon role must be denied on all 6 RPCs
  await setAuthUser(pg, null, 'anon');
  await assertAllSixDenied('anon');

  // 4) Remove 'Checklists' from technician role in Settings -> technician immediately denied on all 6 RPCs
  //    even though technician still has 'Plans' and 'Inventory'
  await setAuthUser(pg, null, null);
  await pg.exec(`
    UPDATE public.roles
    SET allowed_pages = array_remove(allowed_pages, 'Checklists')
    WHERE name = 'technician';
  `);

  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');
  await assertAllSixDenied('technician without Checklists');
});

test('9. Custom doc_number on create, update, and duplicate rejection', async (t) => {
  const { pg } = await createChecklistHarness(t);
  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');

  // 1) Create with custom doc_number (trimmed)
  const doc1 = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      doc_number: '  JOB-2026-01  ',
      title: 'งานกำหนดรหัสเอง 1',
      items: []
    })]
  )).rows[0].res;
  assert.equal(doc1.document.doc_number, 'JOB-2026-01');

  // 2) Duplicate doc_number on create must reject with 23505
  await assert.rejects(
    pg.query(`SELECT public.checklist_save_document($1::jsonb)`, [JSON.stringify({
      doc_number: 'JOB-2026-01',
      title: 'งานซ้ำ',
      items: []
    })]),
    (err) => err.code === '23505' && /รหัสงาน\/เช็กลิสต์นี้ถูกใช้งานแล้ว/.test(err.message)
  );

  // 3) Create second doc with another custom doc_number
  const doc2 = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      doc_number: 'JOB-2026-02',
      title: 'งานกำหนดรหัสเอง 2',
      items: []
    })]
  )).rows[0].res;
  assert.equal(doc2.document.doc_number, 'JOB-2026-02');

  // 4) Update doc1 to a new unique custom doc_number
  const updated1 = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      id: doc1.document.id,
      doc_number: 'JOB-2026-01-REV',
      title: 'งานกำหนดรหัสเอง 1 (แก้รหัส)',
      items: []
    })]
  )).rows[0].res;
  assert.equal(updated1.document.doc_number, 'JOB-2026-01-REV');

  // 5) Update doc1 with same doc_number succeeds
  const same1 = (await pg.query(
    `SELECT public.checklist_save_document($1::jsonb) AS res`,
    [JSON.stringify({
      id: doc1.document.id,
      doc_number: 'JOB-2026-01-REV',
      title: 'งานกำหนดรหัสเอง 1 (คงรหัสเดิม)',
      items: []
    })]
  )).rows[0].res;
  assert.equal(same1.document.doc_number, 'JOB-2026-01-REV');

  // 6) Update doc1 to doc2's doc_number must reject with 23505
  await assert.rejects(
    pg.query(`SELECT public.checklist_save_document($1::jsonb)`, [JSON.stringify({
      id: doc1.document.id,
      doc_number: 'JOB-2026-02',
      title: 'งานซ้ำตอนแก้ไข',
      items: []
    })]),
    (err) => err.code === '23505' && /รหัสงาน\/เช็กลิสต์นี้ถูกใช้งานแล้ว/.test(err.message)
  );
});
