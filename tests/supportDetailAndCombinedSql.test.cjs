const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createProductionPgHarness,
  setAuthUser,
  ADMIN_AUTH_ID,
  TECH_AUTH_ID
} = require('./helpers/productionFixture.cjs');

const COMBINED_SQL_PATH = path.resolve(
  __dirname,
  '../database_scripts/sync_all_latest_schemas_once.sql'
);
const COMBINED_SQL = fs.readFileSync(COMBINED_SQL_PATH, 'utf8');

async function createLegacyHarness(t) {
  const pg = await createProductionPgHarness({ staffIdType: 'text' });
  t.after(async () => {
    await pg.close();
  });

  await setAuthUser(pg, null, null);

  // Seed realistic legacy DB missing newer columns (projects.location_id,
  // project_quotation_items.is_voided, project_customer_support.detail,
  // project_expenses.helper_staff_id, etc.)
  await pg.exec(`
    ALTER TABLE public.roles
      ADD COLUMN IF NOT EXISTS code TEXT DEFAULT '11';

    ALTER TABLE public.staff_users
      ADD COLUMN IF NOT EXISTS email TEXT,
      ADD COLUMN IF NOT EXISTS password TEXT DEFAULT 'secret123',
      ADD COLUMN IF NOT EXISTS ban_reason TEXT;

    ALTER TABLE public.projects
      ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'งานจัดดอกไม้',
      ADD COLUMN IF NOT EXISTS payment_date DATE,
      ADD COLUMN IF NOT EXISTS artist_name TEXT,
      ADD COLUMN IF NOT EXISTS customer_name TEXT,
      ADD COLUMN IF NOT EXISTS customer_phone TEXT,
      ADD COLUMN IF NOT EXISTS customer_line TEXT,
      ADD COLUMN IF NOT EXISTS customer_social TEXT,
      ADD COLUMN IF NOT EXISTS customer_email TEXT,
      ADD COLUMN IF NOT EXISTS customer_tax_id TEXT,
      ADD COLUMN IF NOT EXISTS customer_address TEXT,
      ADD COLUMN IF NOT EXISTS recipient_name TEXT,
      ADD COLUMN IF NOT EXISTS recipient_phone TEXT,
      ADD COLUMN IF NOT EXISTS location_name TEXT,
      ADD COLUMN IF NOT EXISTS map_link TEXT,
      ADD COLUMN IF NOT EXISTS raw_delivery_start TEXT,
      ADD COLUMN IF NOT EXISTS raw_delivery_end TEXT,
      ADD COLUMN IF NOT EXISTS delivery_date_display TEXT,
      ADD COLUMN IF NOT EXISTS transport_status TEXT DEFAULT 'preparing',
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
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.project_customer_support (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      denomination INT NOT NULL,
      quantity INT NOT NULL DEFAULT 0,
      price NUMERIC(14,2) NOT NULL DEFAULT 0,
      item_date DATE,
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.project_expenses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      detail TEXT DEFAULT '',
      quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
      unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
      price NUMERIC(12,2) NOT NULL DEFAULT 0,
      item_date DATE,
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.shop_settings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      shop_name TEXT DEFAULT 'Flower2you',
      updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.quotations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    CREATE TABLE IF NOT EXISTS public.material_rates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT DEFAULT '',
      rate NUMERIC(12,2) DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now())
    );

    -- Match production grants & RLS policies on project tables
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.project_quotation_items TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.project_customer_support TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.project_expenses TO authenticated;

    ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow authenticated full access" ON public.projects;
    CREATE POLICY "Allow authenticated full access"
      ON public.projects FOR ALL TO authenticated USING (true) WITH CHECK (true);

    ALTER TABLE public.project_quotation_items ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow authenticated full access" ON public.project_quotation_items;
    CREATE POLICY "Allow authenticated full access"
      ON public.project_quotation_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

    ALTER TABLE public.project_expenses ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow authenticated full access" ON public.project_expenses;
    CREATE POLICY "Allow authenticated full access"
      ON public.project_expenses FOR ALL TO authenticated USING (true) WITH CHECK (true);

    UPDATE public.staff_users
    SET email = 'admin@flower2u.test', password = 'admin_pass_2026'
    WHERE auth_user_id = '${ADMIN_AUTH_ID}';

    UPDATE public.staff_users
    SET email = 'tech@flower2u.test', password = 'tech_pass_2026'
    WHERE auth_user_id = '${TECH_AUTH_ID}';
  `);

  // Execute combined SQL TWICE back-to-back to prove 100% idempotency
  await pg.exec(COMBINED_SQL);
  await pg.exec(COMBINED_SQL);

  // Grant technician Tasks/Tutorials access for cross-module assertions
  await pg.exec(`
    UPDATE public.roles
    SET allowed_pages = array_cat(allowed_pages, ARRAY['Tasks', 'Tutorials']),
        can_manage_tasks = false,
        can_manage_tutorials = false
    WHERE lower(name) = 'technician';
  `);

  const staffRes = await pg.query(
    `SELECT id, auth_user_id::TEXT AS auth_user_id, username, full_name FROM public.staff_users`
  );
  const byAuth = {};
  for (const row of staffRes.rows) {
    byAuth[row.auth_user_id] = row;
  }

  return {
    pg,
    staff: {
      admin: byAuth[ADMIN_AUTH_ID],
      tech: byAuth[TECH_AUTH_ID]
    }
  };
}

test('Combined SQL: 100% idempotent double-run + save_project_with_items persists support detail, quotation is_voided, expense helper/payout', async (t) => {
  const { pg, staff } = await createLegacyHarness(t);

  // Verify defensive columns added to legacy tables
  const colCheck = await pg.query(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('projects', 'location_id'),
        ('project_quotation_items', 'is_voided'),
        ('project_customer_support', 'detail'),
        ('project_customer_support', 'sort_order'),
        ('project_expenses', 'helper_staff_id'),
        ('project_expenses', 'payout_status'),
        ('shop_settings', 'studio3d_app_url'),
        ('shop_settings', 'studio3d_media_script_url'),
        ('tutorials', 'item_type'),
        ('work_assignments', 'compensation_type'),
        ('work_assignments', 'attendance_id')
      )
  `);
  assert.equal(colCheck.rows.length, 11);

  // Call save_project_with_items as authenticated Admin
  await setAuthUser(pg, ADMIN_AUTH_ID, 'authenticated');

  const projectPayload = {
    id: 'P-SYNC-01',
    name: 'งานคอนเสิร์ตทดสอบ Sync',
    category: 'งานคอนเสิร์ต',
    project_datetime: '2026-12-20T10:00:00+07:00',
    payment_date: '2026-12-18',
    artist_name: 'PP Krit',
    customer_name: 'PP Fanclub',
    location_name: 'Impact Arena',
    deal_status: 'confirmed',
    transport_status: 'preparing',
    payment_status: 'paid',
    wage: 15000,
    delivery_fee: 1000,
    deposit_amount: 5000,
    total_revenue: 16000,
    total_expenses: 2000,
    net_profit: 14000,
    customer_support_total: 15000,
    note: 'ทดสอบบันทึก detail เงินสนับสนุน'
  };

  const quotationItems = [
    {
      category: 'แบคดรอป',
      detail: 'ฉากขนาด 2x2 ม.',
      quantity: 1,
      unit_price: 15000,
      price: 15000,
      item_date: '2026-12-18',
      sort_order: 0,
      is_voided: false
    },
    {
      category: 'รายการยกเลิก',
      detail: 'รายการเดิมที่ยกเลิกแล้ว',
      quantity: 1,
      unit_price: 3000,
      price: 3000,
      item_date: '2026-12-18',
      sort_order: 1,
      is_voided: true
    }
  ];

  const customerSupport = [
    {
      denomination: 1000,
      quantity: 10,
      price: 10000,
      detail: 'โอนรอบแรก แบงค์ใหม่',
      item_date: '2026-12-18',
      sort_order: 0
    },
    {
      denomination: 500,
      quantity: 10,
      price: 5000,
      detail: '',
      item_date: '2026-12-18',
      sort_order: 1
    }
  ];

  const expenses = [
    {
      category: 'ค่าจ้าง',
      detail: 'ค่าแรงจัดช่อผู้ช่วย',
      quantity: 1,
      unit_price: 1200,
      price: 1200,
      item_date: '2026-12-19',
      sort_order: 0,
      is_voided: false,
      helper_staff_id: staff.tech.id,
      payout_status: 'paid'
    }
  ];

  await pg.query(
    `SELECT public.save_project_with_items($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)`,
    [
      JSON.stringify(projectPayload),
      JSON.stringify(quotationItems),
      JSON.stringify(customerSupport),
      JSON.stringify(expenses)
    ]
  );

  // Assert project_customer_support.detail & sort_order persisted accurately
  const supportRes = await pg.query(
    `SELECT denomination, quantity, price, detail, sort_order
     FROM public.project_customer_support
     WHERE project_id = 'P-SYNC-01'
     ORDER BY sort_order ASC`
  );
  assert.equal(supportRes.rows.length, 2);
  assert.equal(supportRes.rows[0].denomination, 1000);
  assert.equal(supportRes.rows[0].detail, 'โอนรอบแรก แบงค์ใหม่');
  assert.equal(supportRes.rows[0].sort_order, 0);
  assert.equal(supportRes.rows[1].denomination, 500);
  assert.equal(supportRes.rows[1].detail, '');
  assert.equal(supportRes.rows[1].sort_order, 1);

  // Assert project_quotation_items.is_voided persisted
  const quotRes = await pg.query(
    `SELECT category, is_voided, sort_order
     FROM public.project_quotation_items
     WHERE project_id = 'P-SYNC-01'
     ORDER BY sort_order ASC`
  );
  assert.equal(quotRes.rows.length, 2);
  assert.equal(quotRes.rows[0].is_voided, false);
  assert.equal(quotRes.rows[1].is_voided, true);

  // Assert project_expenses.helper_staff_id & payout_status persisted
  const expRes = await pg.query(
    `SELECT helper_staff_id, payout_status, is_voided, price
     FROM public.project_expenses
     WHERE project_id = 'P-SYNC-01'`
  );
  assert.equal(expRes.rows.length, 1);
  assert.equal(expRes.rows[0].helper_staff_id, staff.tech.id);
  assert.equal(expRes.rows[0].payout_status, 'paid');
  assert.equal(expRes.rows[0].is_voided, false);
  assert.equal(Number(expRes.rows[0].price), 1200);
});

test('Combined SQL: all bundled modules work end-to-end (payroll, attendance pending, studio3d, work hub daily_wage + cancel waiting_payout, products, tutorials.item_type, verify_staff_login)', async (t) => {
  const { pg, staff } = await createLegacyHarness(t);

  // 1. employee_payroll (Admin insert + Tech self-read)
  await setAuthUser(pg, ADMIN_AUTH_ID, 'authenticated');
  const payrollIns = await pg.query(
    `INSERT INTO public.employee_payroll (staff_id, staff_name_snapshot, entry_type, entry_date, amount, voucher_no)
     VALUES ($1, $2, 'DAILY_WAGE', '2026-12-20', 600, 'PAY-2612-001')
     RETURNING id, voucher_no`,
    [staff.tech.id, staff.tech.full_name]
  );
  assert.equal(payrollIns.rows[0].voucher_no, 'PAY-2612-001');

  await setAuthUser(pg, TECH_AUTH_ID, 'authenticated');
  const ownPayroll = await pg.query(`SELECT id, amount FROM public.employee_payroll`);
  assert.equal(ownPayroll.rows.length, 1);
  assert.equal(Number(ownPayroll.rows[0].amount), 600);

  // 2. staff_attendance accepting status = 'pending' by worker
  const attIns = await pg.query(
    `INSERT INTO public.staff_attendance (staff_id, staff_name_snapshot, work_date, clock_in, status)
     VALUES ($1, $2, '2026-12-20', '09:00', 'pending')
     RETURNING id, status`,
    [staff.tech.id, staff.tech.full_name]
  );
  assert.equal(attIns.rows[0].status, 'pending');
  const attendanceId = attIns.rows[0].id;

  // 3. studio3d_scenes works for Admin
  await setAuthUser(pg, ADMIN_AUTH_ID, 'authenticated');
  const sceneIns = await pg.query(
    `INSERT INTO public.studio3d_scenes (scene_code, title, project_id, scene_json, created_by)
     VALUES ('S3D-001', 'Backdrop 3D Test', 'P-0001', '{"objects":[]}'::jsonb, $1)
     RETURNING id, scene_code`,
    [staff.admin.id]
  );
  assert.equal(sceneIns.rows[0].scene_code, 'S3D-001');

  // 4. tutorials.item_type + products catalog
  const tutIns = await pg.query(
    `INSERT INTO public.tutorials (title, item_type, expense_category, created_by)
     VALUES ('ดอกไม้สดพรีเมียม', 'material', 'ค่าดอกไม้', $1)
     RETURNING id, item_type`,
    [staff.admin.id]
  );
  assert.equal(tutIns.rows[0].item_type, 'material');

  const prodIns = await pg.query(
    `INSERT INTO public.products (code, name, category, default_sell_price, created_by)
     VALUES ('BD-SYNC-01', 'Backdrop Master', 'Backdrop', 18000, $1)
     RETURNING id, code`,
    [staff.admin.id]
  );
  assert.equal(prodIns.rows[0].code, 'BD-SYNC-01');

  // 5. work_assignments accepting compensation_type = 'daily_wage' & attendance_id
  const dailyTaskIns = await pg.query(
    `INSERT INTO public.work_assignments (
       project_id, title, assignee_staff_id, assigned_date,
       quantity, unit_rate, total_amount, compensation_type, attendance_id, attendance_date, status
     )
     VALUES ('P-0001', 'ช่วยงานหน้าร้านรายวัน', $1, '2026-12-20', 1, 0, 0, 'daily_wage', $2, '2026-12-20', 'assigned')
     RETURNING id, compensation_type, attendance_id`,
    [staff.tech.id, attendanceId]
  );
  assert.equal(dailyTaskIns.rows[0].compensation_type, 'daily_wage');
  assert.equal(dailyTaskIns.rows[0].attendance_id, attendanceId);

  // 6. transition_work_assignment cancelling a waiting_payout task
  const waitingTaskIns = await pg.query(
    `INSERT INTO public.work_assignments (
       project_id, task_code, title, assignee_staff_id, assigned_date,
       quantity, unit_rate, total_amount, status, payout_status
     )
     VALUES ('P-0001', 'WT-SYNC-1', 'งานรอจ่ายทดสอบยกเลิก', $1, '2026-12-20', 1, 750, 750, 'waiting_payout', 'ready')
     RETURNING id`,
    [staff.tech.id]
  );
  const waitingTaskId = waitingTaskIns.rows[0].id;

  const cancelRes = await pg.query(
    `SELECT public.transition_work_assignment($1, 'cancel', 'ทดสอบยกเลิก waiting_payout') AS res`,
    [waitingTaskId]
  );
  assert.equal(cancelRes.rows[0].res.ok, true);
  assert.equal(cancelRes.rows[0].res.to_status, 'cancelled');
  assert.equal(Number(cancelRes.rows[0].res.effective_amount), 0);
  assert.equal(cancelRes.rows[0].res.payout_status, 'unpaid');

  // 7. verify_staff_login returning user.id
  await setAuthUser(pg, null, 'anon');
  const loginRes = await pg.query(
    `SELECT public.verify_staff_login('admin_user', 'admin_pass_2026') AS res`
  );
  assert.equal(loginRes.rows[0].res.success, true);
  assert.equal(loginRes.rows[0].res.user.id, staff.admin.id);
  assert.equal(loginRes.rows[0].res.user.staffCode, staff.admin.id);
});
