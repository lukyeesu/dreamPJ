import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isWageExpenseCategory,
  mergeProjectWageItems,
  detectSameDayWageOverlap,
  computeHelperStatement,
  sumDailyWagesInRange,
  generateNextVoucherNo,
  buildHelperLineSummaryText
} from '../src/utils/helperPayrollMath.js';
import {
  dailyWageFormSchema,
  advanceFormSchema,
  voucherSettlementFormSchema,
  attendanceFormSchema
} from '../src/schemas/payrollAndAttendanceSchema.js';

test('1. 10 Daily Wages + 40 Per-Project Wages + Early Per-Job Payouts + Mid-Month Advance', () => {
  const staffId = '2659006';

  // 10 full-day wages @ 500 THB = 5,000 THB (1 paid cash on the spot = 500 THB)
  const ledgerEntries = Array.from({ length: 10 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    return {
      id: `dw-${idx + 1}`,
      staff_id: staffId,
      entry_type: 'DAILY_WAGE',
      entry_date: `2026-11-${day}`,
      amount: 500,
      note: 'เตรียมของทั้งวัน',
      payout_status: idx === 0 ? 'paid' : 'unpaid',
      settlement_id: null
    };
  });

  // 1 mid-month advance of 3,000 THB
  ledgerEntries.push({
    id: 'adv-1',
    staff_id: staffId,
    entry_type: 'ADVANCE',
    entry_date: '2026-11-15',
    amount: 3000,
    note: 'เบิกงวดกลางเดือน',
    payout_status: 'applied',
    settlement_id: null
  });

  // 40 project jobs with varying rates:
  // 20 jobs @ 300 THB (6,000) + 20 jobs @ 600 THB (12,000) = 18,000 THB total
  // Suppose first 2 jobs (2 * 300 = 600 THB) were paid immediately per-job!
  const remoteProjectWages = Array.from({ length: 40 }, (_, idx) => {
    const day = String((idx % 28) + 1).padStart(2, '0');
    const rate = idx < 20 ? 300 : 600;
    return {
      id: `pw-${idx + 1}`,
      project_id: `P-${String(idx + 1).padStart(4, '0')}`,
      category: 'ค่าจ้าง',
      detail: idx < 20 ? 'พับแบงก์' : 'จัดฉากใหญ่',
      quantity: 1,
      unit_price: rate,
      price: rate,
      item_date: `2026-11-${day}`,
      is_voided: false,
      helper_staff_id: staffId,
      payout_status: idx < 2 ? 'paid' : 'unpaid',
      settlement_id: null,
      projects: { id: `P-${String(idx + 1).padStart(4, '0')}`, name: `งานที่ ${idx + 1}` }
    };
  });

  const mergedProjects = mergeProjectWageItems(remoteProjectWages, []);
  const stmt = computeHelperStatement({
    staffId,
    projectWageItems: mergedProjects,
    ledgerEntries,
    startDate: '2026-11-01',
    endDate: '2026-11-30'
  });

  assert.equal(stmt.dailyCount, 10);
  assert.equal(stmt.dailyTotal, 5000);
  assert.equal(stmt.projectCount, 40);
  assert.equal(stmt.projectTotal, 18000);
  assert.equal(stmt.earnedTotal, 23000, 'Total earned = 5,000 daily + 18,000 project');
  assert.equal(stmt.paidDirectlyCount, 3, '1 daily + 2 project paid directly');
  assert.equal(stmt.paidDirectlyTotal, 1100, '500 + 300 + 300 = 1,100 paid directly');
  assert.equal(stmt.advanceTotal, 3000, 'Mid-month advance = 3,000');
  assert.equal(
    stmt.closingBalance,
    23000 - 1100 - 3000,
    'Net month-end balance must automatically deduct early payouts and advances (18,900)'
  );

  // Shop P&L expense check: ONLY daily wages count as extra shop overhead (5,000), NEVER advances!
  assert.equal(
    sumDailyWagesInRange(ledgerEntries, '2026-11-01', '2026-11-30'),
    5000,
    'Shop P&L must count ONLY DAILY_WAGE (5,000) and never double-count ADVANCE (3,000)'
  );
});

test('2. Over-Advance Carry-Over Across Months (หักทบอัตโนมัติข้ามเดือน)', () => {
  const staffId = '2659006';

  // November: earned only 1,000 THB, but withdrew 3,000 THB advance -> -2,000 THB carry-over!
  // December: earned 5,000 THB in project + daily wages -> net payable in Dec must be 3,000 THB!
  const ledgerEntries = [
    {
      id: 'nov-dw-1',
      staff_id: staffId,
      entry_type: 'DAILY_WAGE',
      entry_date: '2026-11-10',
      amount: 1000,
      payout_status: 'unpaid'
    },
    {
      id: 'nov-adv-1',
      staff_id: staffId,
      entry_type: 'ADVANCE',
      entry_date: '2026-11-12',
      amount: 3000,
      payout_status: 'applied'
    },
    {
      id: 'dec-dw-1',
      staff_id: staffId,
      entry_type: 'DAILY_WAGE',
      entry_date: '2026-12-05',
      amount: 2000,
      payout_status: 'unpaid'
    }
  ];

  const projectWageItems = [
    {
      id: 'dec-pw-1',
      staffId,
      projectId: 'P-0201',
      projectName: 'ซุ้มดอกไม้ ธ.ค.',
      date: '2026-12-08',
      amount: 3000,
      payoutStatus: 'unpaid'
    }
  ];

  const novStmt = computeHelperStatement({
    staffId,
    projectWageItems,
    ledgerEntries,
    startDate: '2026-11-01',
    endDate: '2026-11-30'
  });
  assert.equal(novStmt.closingBalance, -2000, 'Nov ends with -2,000 over-advance');

  const decStmt = computeHelperStatement({
    staffId,
    projectWageItems,
    ledgerEntries,
    startDate: '2026-12-01',
    endDate: '2026-12-31'
  });
  assert.equal(decStmt.priorCarryOver, -2000, 'Dec carries over -2,000 credit from Nov');
  assert.equal(decStmt.earnedTotal, 5000, 'Dec earned 5,000');
  assert.equal(decStmt.closingBalance, 3000, 'Dec net payable automatically deducts -2,000 carry-over -> 3,000');

  const lineText = buildHelperLineSummaryText({
    staffName: 'เพื่อนแม่',
    periodLabel: 'ธันวาคม 2569',
    statement: decStmt
  });
  assert(lineText.includes('ยอดเบิกล่วงหน้ายกมาหัก: -2,000 บ.'));
  assert(lineText.includes('ยอดคงเหลือต้องโอนสุทธิ: 3,000 บาท'));
});

test('3. Same-Day Overlap Detector & Wage Category Matcher', () => {
  assert.equal(isWageExpenseCategory('ค่าจ้างคนช่วย'), true);
  assert.equal(isWageExpenseCategory('ค่าแรงพับแบงก์'), true);
  assert.equal(isWageExpenseCategory('ค่าดอกไม้สด'), false);

  const ledgerEntries = [
    {
      id: 'dw-15',
      staff_id: '2659006',
      entry_type: 'DAILY_WAGE',
      entry_date: '2026-11-15',
      amount: 500
    }
  ];

  const overlap = detectSameDayWageOverlap({
    staffId: '2659006',
    dateStr: '2026-11-15',
    addingType: 'PROJECT_WAGE',
    projectWageItems: [],
    ledgerEntries
  });
  assert.equal(overlap.hasOverlap, true);
  assert.equal(overlap.type, 'mixed_same_day');
  assert(overlap.message.includes('฿500'));
});

test('4. UI & Security Compliance: Zero native dialogs/date-inputs, Finance RBAC gate in Staff modal, and SQL RLS', () => {
  const root = process.cwd();
  const filesToAudit = [
    'src/components/finance/HelperPayrollView.jsx',
    'src/Finance.jsx',
    'src/Staff.jsx',
    'src/services/helperPayrollService.js'
  ];

  for (const rel of filesToAudit) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert(!/window\.(alert|confirm|prompt)\s*\(/.test(src), `${rel} must not use native browser dialogs`);
    assert(!/type\s*=\s*["'](date|datetime-local|month)["']/.test(src), `${rel} must not use native date/month inputs`);
  }

  const staffSrc = fs.readFileSync(path.join(root, 'src/Staff.jsx'), 'utf8');
  assert(
    staffSrc.includes('viewerPerms.canManageCash'),
    'Staff.jsx must strictly gate wage history behind viewerPerms.canManageCash'
  );
  assert(
    staffSrc.includes('ประวัติงาน & สรุปค่าจ้าง'),
    'Staff.jsx must render Section 5 wage timeline when authorized'
  );

  const financeSrc = fs.readFileSync(path.join(root, 'src/Finance.jsx'), 'utf8');
  assert(financeSrc.includes('HelperPayrollView'), 'Finance.jsx must mount HelperPayrollView');
  assert(financeSrc.includes('ค่าจ้างทีมงาน'), 'Finance.jsx must expose ค่าจ้างทีมงาน tab');

  const sqlSrc = fs.readFileSync(path.join(root, 'database_scripts/add_employee_payroll_system.sql'), 'utf8');
  assert(sqlSrc.includes('CREATE TABLE IF NOT EXISTS public.employee_payroll'), 'SQL must create employee_payroll');
  assert(sqlSrc.includes('ALTER TABLE public.employee_payroll ENABLE ROW LEVEL SECURITY'), 'SQL must enable RLS');
  assert(sqlSrc.includes('public.fn_can_manage_cash(auth.uid())'), 'SQL RLS must enforce fn_can_manage_cash');
});

test('5. ERP Voucher Sequential Numbering + Zod Schema Validation (Payroll & Attendance)', () => {
  assert.equal(generateNextVoucherNo([], '2026-12-01'), 'PAY-2612-001');
  assert.equal(
    generateNextVoucherNo(
      [{ voucher_no: 'PAY-2612-001' }, { voucher_no: 'PAY-2612-004' }, { voucher_no: 'PAY-2611-009' }],
      '2026-12-15'
    ),
    'PAY-2612-005'
  );

  // Zod schemas accept valid data and reject invalid data
  assert.equal(
    dailyWageFormSchema.safeParse({
      staffId: '2659006',
      dates: ['2026-12-01'],
      amountPerDay: 500,
      note: 'เตรียมของ',
      paidImmediately: false
    }).success,
    true
  );
  assert.equal(
    dailyWageFormSchema.safeParse({ staffId: '', dates: [], amountPerDay: 0 }).success,
    false
  );

  assert.equal(
    advanceFormSchema.safeParse({ staffId: '2659006', dateStr: '2026-12-10', amount: 2000 }).success,
    true
  );
  assert.equal(
    advanceFormSchema.safeParse({ staffId: '2659006', dateStr: 'bad-date', amount: -50 }).success,
    false
  );

  assert.equal(
    voucherSettlementFormSchema.safeParse({
      voucherNo: 'PAY-2612-001',
      settlementDate: '2026-12-31',
      amountToSettle: 15000
    }).success,
    true
  );

  assert.equal(
    attendanceFormSchema.safeParse({
      staffId: '2659006',
      workDate: '2026-12-01',
      clockIn: '09:00',
      clockOut: '18:00',
      status: 'present'
    }).success,
    true
  );
  assert.equal(
    attendanceFormSchema.safeParse({
      staffId: '2659006',
      workDate: '2026-12-01',
      clockIn: '25:99',
      status: 'present'
    }).success,
    false,
    'Invalid HH:MM must be rejected by Zod'
  );

  // Verify StaffAttendanceTab, HelperPayrollView & Home use zero native inputs/dialogs
  const root = process.cwd();
  for (const rel of [
    'src/components/finance/HelperPayrollView.jsx',
    'src/components/staff/StaffAttendanceTab.jsx',
    'src/Home.jsx'
  ]) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    if (rel !== 'src/Home.jsx') {
      assert(src.includes('useForm'), `${rel} must use react-hook-form`);
      assert(src.includes('zodResolver'), `${rel} must use zodResolver`);
    }
    assert(!/window\.(alert|confirm|prompt)\s*\(/.test(src), `${rel} must not use native dialogs`);
    assert(!/type\s*=\s*["'](date|datetime-local|month|time)["']/.test(src), `${rel} must not use native date/time inputs`);
  }

  const homeSrc = fs.readFileSync(path.join(root, 'src/Home.jsx'), 'utf8');
  assert(homeSrc.includes('loadMyOwnPayrollBundleLocalFirst'), 'Home.jsx must load only personal payroll');
  assert(!homeSrc.includes('settleHelperBalance'), 'Home.jsx must be strictly read-only for payroll');

  const homeSql = fs.readFileSync(path.join(root, 'database_scripts/add_staff_home_self_read_rls.sql'), 'utf8');
  assert(homeSql.includes('Staff read own employee_payroll'), 'Home SQL must add self-read SELECT policy');
  assert(homeSql.includes('get_my_project_wages'), 'Home SQL must create get_my_project_wages RPC');
});


