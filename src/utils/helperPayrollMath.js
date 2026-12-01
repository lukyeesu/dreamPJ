/**
 * Pure Helper Payroll Math & Statement Engine (Zero Side Effects)
 */

const WAGE_CATEGORY_KEYWORDS = ['ค่าจ้าง', 'ค่าแรง', 'เงินเดือน', 'เบี้ยเลี้ยง', 'โอที', 'พาร์ทไทม์'];

export function isWageExpenseCategory(category = '') {
  const norm = String(category || '').trim().toLowerCase();
  if (!norm) return false;
  return WAGE_CATEGORY_KEYWORDS.some((kw) => norm.includes(kw));
}

export function normalizeDateStr(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

export function getMonthBoundsDateStr(yearMonth) {
  const ym = /^\d{4}-\d{2}$/.test(String(yearMonth || ''))
    ? String(yearMonth)
    : new Date().toISOString().slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  return {
    startDate: `${y}-${mm}-01`,
    endDate: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`
  };
}

export function mergeProjectWageItems(remoteProjectWages = [], activities = []) {
  const byId = new Map();

  for (const row of remoteProjectWages || []) {
    if (!row || row.is_voided) continue;
    const staffId = String(row.helper_staff_id || row.helperStaffId || '').trim();
    if (!staffId) continue;
    const proj = row.projects || {};
    const effectiveDate =
      normalizeDateStr(row.item_date || row.date) ||
      normalizeDateStr(proj.raw_delivery_start) ||
      normalizeDateStr(proj.project_datetime) ||
      normalizeDateStr(proj.payment_date) ||
      '';
    const qty = Number(row.quantity) || 1;
    const unitPrice = Number(row.unit_price ?? row.unitPrice) || 0;
    const amount = Number(row.price) || qty * unitPrice;
    byId.set(String(row.id), {
      id: String(row.id),
      source: 'PROJECT_WAGE',
      staffId,
      projectId: String(row.project_id || row.projectId || proj.id || ''),
      projectName: proj.name || row.projectName || '',
      customerName: proj.customer_name || row.customerName || '',
      category: row.category || 'ค่าจ้าง',
      detail: row.detail || '',
      date: effectiveDate,
      amount: Math.max(0, amount),
      payoutStatus: (row.payout_status || row.payoutStatus) === 'paid' ? 'paid' : 'unpaid',
      settlementId: row.settlement_id || row.settlementId || null
    });
  }

  for (const act of activities || []) {
    if (!act || !Array.isArray(act.expenses)) continue;
    const actFallbackDate =
      normalizeDateStr(act.rawDeliveryStart) ||
      normalizeDateStr(act.rawDateTime) ||
      normalizeDateStr(act.paymentDate) ||
      '';

    for (const [existingId, existingVal] of byId.entries()) {
      if (existingVal.projectId === String(act.id)) {
        const stillPresent = act.expenses.some(
          (ex) =>
            String(ex.id) === existingId &&
            !ex.is_voided &&
            String(ex.helperStaffId || ex.helper_staff_id || '').trim()
        );
        if (!stillPresent) {
          byId.delete(existingId);
        }
      }
    }

    for (const ex of act.expenses) {
      if (!ex || ex.is_voided) continue;
      const staffId = String(ex.helperStaffId || ex.helper_staff_id || '').trim();
      if (!staffId || !ex.id) continue;
      const qty = Number(ex.quantity) || 1;
      const unitPrice = Number(ex.unitPrice ?? ex.unit_price) || 0;
      const amount = Number(ex.price) || qty * unitPrice;
      byId.set(String(ex.id), {
        id: String(ex.id),
        source: 'PROJECT_WAGE',
        staffId,
        projectId: String(act.id || ''),
        projectName: act.name || '',
        customerName: act.customer || act.customerName || '',
        category: ex.category || 'ค่าจ้าง',
        detail: ex.detail || '',
        date: normalizeDateStr(ex.date || ex.item_date) || actFallbackDate,
        amount: Math.max(0, amount),
        payoutStatus: (ex.payoutStatus || ex.payout_status) === 'paid' ? 'paid' : 'unpaid',
        settlementId: ex.settlementId || ex.settlement_id || null
      });
    }
  }

  return Array.from(byId.values());
}

export function detectSameDayWageOverlap({
  staffId,
  dateStr,
  addingType,
  excludeId = null,
  projectWageItems = [],
  ledgerEntries = []
}) {
  const sid = String(staffId || '').trim();
  const day = normalizeDateStr(dateStr);
  if (!sid || !day) return { hasOverlap: false, message: '' };

  const matchingDaily = (ledgerEntries || []).filter(
    (e) =>
      String(e.staff_id || e.staffId) === sid &&
      e.entry_type === 'DAILY_WAGE' &&
      normalizeDateStr(e.entry_date || e.date) === day &&
      (!excludeId || String(e.id) !== String(excludeId))
  );

  const matchingProjects = (projectWageItems || []).filter(
    (p) =>
      String(p.staffId || p.helper_staff_id) === sid &&
      normalizeDateStr(p.date || p.item_date) === day &&
      (!excludeId || String(p.id) !== String(excludeId))
  );

  if (addingType === 'DAILY_WAGE') {
    if (matchingDaily.length > 0) {
      return {
        hasOverlap: true,
        type: 'duplicate_daily',
        message: `วันที่ ${day} มีบันทึกค่าจ้างเหมาทั้งวันไว้แล้ว (${matchingDaily.length} รายการ)`
      };
    }
    if (matchingProjects.length > 0) {
      return {
        hasOverlap: true,
        type: 'mixed_same_day',
        message: `วันที่ ${day} มีค่าจ้างรายโปรเจกต์ของคนนี้อยู่แล้ว ${matchingProjects.length} งาน (ลงคู่กันได้หากเป็นงานเพิ่มพิเศษ)`
      };
    }
  } else if (addingType === 'PROJECT_WAGE') {
    if (matchingDaily.length > 0) {
      const dailySum = matchingDaily.reduce((s, d) => s + (Number(d.amount) || 0), 0);
      return {
        hasOverlap: true,
        type: 'mixed_same_day',
        message: `วันที่ ${day} คนนี้มีลงค่าจ้างเหมาทั้งวันไว้แล้ว ฿${dailySum.toLocaleString()} (ลงคู่กันได้)`
      };
    }
  }

  return { hasOverlap: false, message: '' };
}

export function computeHelperStatement({
  staffId,
  projectWageItems = [],
  ledgerEntries = [],
  startDate = '',
  endDate = ''
}) {
  const sid = String(staffId || '').trim();
  const start = normalizeDateStr(startDate);
  const end = normalizeDateStr(endDate);

  const personProjects = (projectWageItems || []).filter(
    (p) => String(p.staffId || p.helper_staff_id || '').trim() === sid
  );
  const personLedger = (ledgerEntries || []).filter(
    (e) => String(e.staff_id || e.staffId || '').trim() === sid
  );

  const allEvents = [];
  const dailyDates = new Set();
  const projectDates = new Set();

  for (const e of personLedger) {
    const d = normalizeDateStr(e.entry_date || e.date);
    if (e.entry_type === 'DAILY_WAGE' && d) dailyDates.add(d);
  }
  for (const p of personProjects) {
    const d = normalizeDateStr(p.date);
    if (d) projectDates.add(d);
  }

  for (const e of personLedger) {
    const d = normalizeDateStr(e.entry_date || e.date);
    const amt = Math.max(0, Number(e.amount) || 0);
    const status = e.payout_status || 'unpaid';
    const settlementId = e.settlement_id || null;
    const isDirectPaid = e.entry_type === 'DAILY_WAGE' && status === 'paid' && !settlementId;

    let netDelta = 0;
    if (e.entry_type === 'DAILY_WAGE') {
      netDelta = isDirectPaid ? 0 : amt;
    } else if (e.entry_type === 'ADVANCE' || e.entry_type === 'SETTLEMENT') {
      netDelta = -amt;
    }

    allEvents.push({
      id: String(e.id),
      kind: e.entry_type,
      date: d,
      amount: amt,
      note: e.note || '',
      payoutStatus: status,
      settlementId,
      voucherNo: e.voucher_no || e.voucherNo || '',
      slipUrl: e.slip_url || e.slipUrl || '',
      isDirectPaid,
      hasSameDayMix: e.entry_type === 'DAILY_WAGE' && Boolean(d && projectDates.has(d)),
      netDelta,
      createdAt: e.created_at || ''
    });
  }

  for (const p of personProjects) {
    const d = normalizeDateStr(p.date);
    const amt = Math.max(0, Number(p.amount) || 0);
    const status = p.payoutStatus === 'paid' ? 'paid' : 'unpaid';
    const settlementId = p.settlementId || null;
    const isDirectPaid = status === 'paid' && !settlementId;

    allEvents.push({
      id: String(p.id),
      kind: 'PROJECT_WAGE',
      date: d,
      amount: amt,
      projectId: p.projectId || '',
      projectName: p.projectName || '',
      customerName: p.customerName || '',
      category: p.category || 'ค่าจ้าง',
      note: p.detail || '',
      payoutStatus: status,
      settlementId,
      isDirectPaid,
      hasSameDayMix: Boolean(d && dailyDates.has(d)),
      netDelta: isDirectPaid ? 0 : amt,
      createdAt: ''
    });
  }

  allEvents.sort((a, b) => {
    const da = a.date || '0000-00-00';
    const dbDate = b.date || '0000-00-00';
    if (da !== dbDate) return da.localeCompare(dbDate);
    const orderRank = { DAILY_WAGE: 1, PROJECT_WAGE: 2, ADVANCE: 3, SETTLEMENT: 4 };
    return (orderRank[a.kind] || 9) - (orderRank[b.kind] || 9);
  });

  let priorCarryOver = 0;
  let allTimeNetBalance = 0;
  const periodEvents = [];

  for (const ev of allEvents) {
    allTimeNetBalance += ev.netDelta;

    const beforeStart = Boolean(start && ev.date && ev.date < start);
    const afterEnd = Boolean(end && ev.date && ev.date > end);

    if (beforeStart) {
      priorCarryOver += ev.netDelta;
    } else if (!afterEnd) {
      periodEvents.push(ev);
    }
  }

  const dailyItems = periodEvents.filter((e) => e.kind === 'DAILY_WAGE');
  const projectItems = periodEvents.filter((e) => e.kind === 'PROJECT_WAGE');
  const advanceItems = periodEvents.filter((e) => e.kind === 'ADVANCE');
  const settlementItems = periodEvents.filter((e) => e.kind === 'SETTLEMENT');

  const dailyTotal = dailyItems.reduce((s, e) => s + e.amount, 0);
  const projectTotal = projectItems.reduce((s, e) => s + e.amount, 0);
  const earnedTotal = dailyTotal + projectTotal;

  const paidDirectlyItems = periodEvents.filter(
    (e) => (e.kind === 'DAILY_WAGE' || e.kind === 'PROJECT_WAGE') && e.isDirectPaid
  );
  const paidDirectlyTotal = paidDirectlyItems.reduce((s, e) => s + e.amount, 0);
  const advanceTotal = advanceItems.reduce((s, e) => s + e.amount, 0);
  const settlementTotal = settlementItems.reduce((s, e) => s + e.amount, 0);

  const periodNetDelta = periodEvents.reduce((s, e) => s + e.netDelta, 0);
  const closingBalance = priorCarryOver + periodNetDelta;

  const settleableWorkItems = allEvents.filter(
    (e) =>
      (e.kind === 'DAILY_WAGE' || e.kind === 'PROJECT_WAGE') &&
      e.payoutStatus === 'unpaid' &&
      (!end || !e.date || e.date <= end)
  );

  return {
    staffId: sid,
    startDate: start,
    endDate: end,
    priorCarryOver,
    dailyCount: dailyItems.length,
    dailyTotal,
    projectCount: projectItems.length,
    projectTotal,
    earnedTotal,
    paidDirectlyCount: paidDirectlyItems.length,
    paidDirectlyTotal,
    advanceCount: advanceItems.length,
    advanceTotal,
    settlementCount: settlementItems.length,
    settlementTotal,
    closingBalance,
    allTimeNetBalance,
    dailyItems,
    projectItems,
    advanceItems,
    settlementItems,
    timeline: periodEvents,
    settleableWorkItems
  };
}

export function sumDailyWagesInRange(ledgerEntries = [], startDate = '', endDate = '') {
  const start = normalizeDateStr(startDate);
  const end = normalizeDateStr(endDate);
  let total = 0;
  for (const e of ledgerEntries || []) {
    if (!e || e.entry_type !== 'DAILY_WAGE') continue;
    const d = normalizeDateStr(e.entry_date || e.date);
    if (start && (!d || d < start)) continue;
    if (end && (!d || d > end)) continue;
    total += Math.max(0, Number(e.amount) || 0);
  }
  return total;
}

/**
 * Generate sequential ERP Payment Voucher number: PAY-YYMM-001 (e.g. PAY-2612-001)
 */
export function generateNextVoucherNo(ledgerEntries = [], dateStr = '') {
  const d = normalizeDateStr(dateStr) || new Date().toISOString().slice(0, 10);
  const yymm = `${d.slice(2, 4)}${d.slice(5, 7)}`;
  const prefix = `PAY-${yymm}-`;
  let maxSeq = 0;
  for (const row of ledgerEntries || []) {
    const v = String(row?.voucher_no || row?.voucherNo || '').trim().toUpperCase();
    if (v.startsWith(prefix)) {
      const seq = parseInt(v.slice(prefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function buildHelperLineSummaryText({ staffName, periodLabel, statement }) {
  if (!statement) return '';
  const lines = [];
  lines.push(`📋 สรุปค่าจ้าง: ${staffName || 'ทีมงาน'}`);
  if (periodLabel) lines.push(`งวด: ${periodLabel}`);
  lines.push('━━━━━━━━━━━━━━');

  if (statement.priorCarryOver !== 0) {
    const sign = statement.priorCarryOver > 0 ? '+' : '-';
    const tag = statement.priorCarryOver > 0 ? 'ยอดค้างจ่ายยกมา' : 'ยอดเบิกล่วงหน้ายกมาหัก';
    lines.push(`📌 ${tag}: ${sign}${Math.abs(statement.priorCarryOver).toLocaleString()} บ.`);
  }

  lines.push(
    `📅 จ้างเหมาทั้งวัน (${statement.dailyCount} วัน): ${statement.dailyTotal.toLocaleString()} บ.`
  );
  for (const d of statement.dailyItems) {
    const paidMark = d.isDirectPaid ? ' (จ่ายแล้ว ✓)' : '';
    lines.push(`  • ${d.date || '-'}${d.note ? ` ${d.note}` : ''}: ${d.amount.toLocaleString()} บ.${paidMark}`);
  }

  lines.push(
    `🌸 จ้างรายโปรเจกต์ (${statement.projectCount} งาน): ${statement.projectTotal.toLocaleString()} บ.`
  );
  for (const p of statement.projectItems) {
    const paidMark = p.isDirectPaid ? ' (จ่ายแล้ว ✓)' : '';
    const title = [p.projectId ? `[${p.projectId}]` : '', p.projectName, p.note]
      .filter(Boolean)
      .join(' ');
    lines.push(`  • ${p.date || '-'} ${title}: ${p.amount.toLocaleString()} บ.${paidMark}`);
  }

  lines.push('━━━━━━━━━━━━━━');
  lines.push(`💰 รวมค่าแรงในงวดนี้: ${statement.earnedTotal.toLocaleString()} บ.`);

  if (statement.paidDirectlyTotal > 0) {
    lines.push(
      `➖ หัก รับแยกเป็นงาน/รายวันไปแล้ว (${statement.paidDirectlyCount} รายการ): -${statement.paidDirectlyTotal.toLocaleString()} บ.`
    );
  }
  if (statement.advanceTotal > 0) {
    lines.push(
      `➖ หัก เบิกล่วงหน้าระหว่างงวด (${statement.advanceCount} ครั้ง): -${statement.advanceTotal.toLocaleString()} บ.`
    );
  }
  if (statement.settlementTotal > 0) {
    lines.push(
      `➖ หัก โอนเคลียร์ยอดแล้วในงวดนี้: -${statement.settlementTotal.toLocaleString()} บ.`
    );
  }

  lines.push('━━━━━━━━━━━━━━');
  if (statement.closingBalance > 0) {
    lines.push(`✅ ยอดคงเหลือต้องโอนสุทธิ: ${statement.closingBalance.toLocaleString()} บาท`);
  } else if (statement.closingBalance < 0) {
    lines.push(
      `📌 ยอดเบิกเกินคงเหลือ (ยกไปหักงวดถัดไป): -${Math.abs(statement.closingBalance).toLocaleString()} บาท`
    );
  } else {
    lines.push('✅ เคลียร์ยอดครบถ้วน (คงเหลือ 0 บาท)');
  }

  return lines.join('\n');
}
