import React from 'react';
import { processImageUrl } from '../../utils/formatters';

const MONTHS_SHORT_TH = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.'
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount) {
  const num = Number(amount) || 0;
  return num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatThaiDate(raw) {
  if (!raw) return '-';
  const s = String(raw).trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    const monthName = MONTHS_SHORT_TH[(m || 1) - 1] || '';
    return `${d} ${monthName} ${y + 543}`;
  }
  return s;
}

function getStaffFullName(staff) {
  if (!staff) return '-';
  return String(staff.name || staff.full_name || staff.nickname || staff.username || 'ทีมงาน').trim();
}

export function buildPayrollVoucherHtml({
  shopInfo = {},
  staff = {},
  voucherNo = '',
  voucherDate = '',
  periodLabel = '',
  items = [],
  statement = null,
  amountPaid = 0,
  note = '',
  slipUrl = ''
} = {}) {
  const shopName = shopInfo?.shopName || shopInfo?.name || 'Flower2U';
  const shopLogoRaw = shopInfo?.logo || shopInfo?.logoUrl || '';
  const shopLogo = shopLogoRaw ? processImageUrl(shopLogoRaw) : '';
  const shopAddress = String(shopInfo?.address || '').trim();
  const shopPhone = String(shopInfo?.phone || '').trim();
  const shopEmail = String(shopInfo?.email || '').trim();

  const staffName = getStaffFullName(staff);
  const staffNickname = String(staff?.nickname || '').trim();
  const staffCode = String(staff?.staff_code || staff?.staffCode || staff?.code || '').trim();
  const staffRole = String(staff?.role_label || staff?.role || 'ทีมงานพาร์ทไทม์').trim();
  const staffPhone = String(staff?.phone || '').trim();

  const docNo = String(voucherNo || '').trim() || (periodLabel ? `งวด ${periodLabel}` : '-');
  const displayDate = formatThaiDate(voucherDate || new Date().toISOString().slice(0, 10));
  const safeItems = Array.isArray(items) ? items : [];

  const sortedItems = [...safeItems].sort((a, b) =>
    String(a?.date || '').localeCompare(String(b?.date || ''))
  );

  const itemsEarnedSum = sortedItems.reduce((sum, it) => sum + (Number(it?.amount) || 0), 0);
  const totalEarned = statement ? Number(statement.earnedTotal) || 0 : itemsEarnedSum;
  const priorCarryOver = statement ? Number(statement.priorCarryOver) || 0 : 0;
  const earlyDeducted = statement
    ? (Number(statement.paidDirectlyTotal) || 0) +
      (Number(statement.advanceTotal) || 0) +
      (Number(statement.settlementTotal) || 0)
    : 0;

  const netPaid =
    amountPaid !== null && amountPaid !== undefined
      ? Number(amountPaid) || 0
      : Math.max(0, Number(statement?.closingBalance) || totalEarned);

  const processedSlipUrl = slipUrl ? processImageUrl(slipUrl) : '';

  const rowsHtml =
    sortedItems.length > 0
      ? sortedItems
          .map((item, idx) => {
            const isProject = item.kind === 'PROJECT_WAGE' || item.source === 'PROJECT_WAGE';
            const typeLabel = isProject ? 'จ้างรายโปรเจกต์' : 'จ้างเหมาทั้งวัน';
            const typeClass = isProject ? 'badge-project' : 'badge-daily';

            let descMain = '';
            let descSub = '';
            if (isProject) {
              const codePrefix = item.projectId ? `[${item.projectId}] ` : '';
              descMain = `${codePrefix}${item.projectName || 'งานโปรเจกต์'}`;
              const subParts = [];
              if (item.note || item.detail) subParts.push(item.note || item.detail);
              if (item.customerName) subParts.push(`ลูกค้า: ${item.customerName}`);
              descSub = subParts.join(' · ');
            } else {
              descMain = item.note || 'ค่าจ้างเหมาเต็มวัน';
            }

            const directPaidTag = item.isDirectPaid
              ? '<span class="tag-paid">จ่ายแยกแล้ว</span>'
              : '';

            return `
              <tr>
                <td class="col-idx">${idx + 1}</td>
                <td class="col-date">${escapeHtml(formatThaiDate(item.date))}</td>
                <td class="col-type"><span class="badge ${typeClass}">${escapeHtml(typeLabel)}</span></td>
                <td class="col-desc">
                  <div class="desc-main">${escapeHtml(descMain)} ${directPaidTag}</div>
                  ${descSub ? `<div class="desc-sub">${escapeHtml(descSub)}</div>` : ''}
                </td>
                <td class="col-amt">${escapeHtml(formatMoney(item.amount))}</td>
              </tr>
            `;
          })
          .join('')
      : `
          <tr>
            <td class="col-idx">1</td>
            <td class="col-date">${escapeHtml(displayDate)}</td>
            <td class="col-type"><span class="badge badge-voucher">รายการจ่าย</span></td>
            <td class="col-desc">
              <div class="desc-main">${escapeHtml(note || 'จ่ายค่าจ้าง / เบิกล่วงหน้า')}</div>
              ${periodLabel ? `<div class="desc-sub">งวด: ${escapeHtml(periodLabel)}</div>` : ''}
            </td>
            <td class="col-amt">${escapeHtml(formatMoney(netPaid))}</td>
          </tr>
        `;

  const summaryRows = [];
  if (sortedItems.length > 0 || statement) {
    summaryRows.push(`
      <tr>
        <td class="sum-label">รวมค่าแรงทั้งหมด (Total Earned)</td>
        <td class="sum-val">฿${escapeHtml(formatMoney(totalEarned))}</td>
      </tr>
    `);
  }
  if (priorCarryOver !== 0) {
    const carryLabel =
      priorCarryOver > 0
        ? 'ยอดค้างจ่ายยกมาจากงวดก่อน (Prior Carry-Over)'
        : 'หัก ยอดเบิกเกินยกมาจากงวดก่อน (Prior Over-Advance)';
    const carryPrefix = priorCarryOver > 0 ? '+' : '-';
    summaryRows.push(`
      <tr>
        <td class="sum-label">${escapeHtml(carryLabel)}</td>
        <td class="sum-val ${priorCarryOver < 0 ? 'text-neg' : ''}">${carryPrefix}฿${escapeHtml(
      formatMoney(Math.abs(priorCarryOver))
    )}</td>
      </tr>
    `);
  }
  if (earlyDeducted > 0) {
    summaryRows.push(`
      <tr>
        <td class="sum-label">หัก จ่ายแยก / เบิกล่วงหน้า / โอนแล้ว (Deductions)</td>
        <td class="sum-val text-neg">-฿${escapeHtml(formatMoney(earlyDeducted))}</td>
      </tr>
    `);
  }

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>ใบสำคัญจ่าย ${escapeHtml(docNo)} - ${escapeHtml(staffName)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 15mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Sarabun", "Noto Sans Thai", "Tahoma", system-ui, -apple-system, sans-serif;
      color: #0f172a;
      font-size: 12px;
      line-height: 1.45;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .voucher-page {
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #0f172a;
    }
    .shop-brand {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      max-width: 58%;
    }
    .shop-logo {
      width: 52px;
      height: 52px;
      border-radius: 10px;
      object-fit: contain;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      flex-shrink: 0;
    }
    .shop-name {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 3px 0;
    }
    .shop-meta {
      font-size: 11px;
      color: #475569;
      margin: 0;
      white-space: pre-line;
    }
    .doc-box {
      text-align: right;
      min-width: 230px;
    }
    .doc-title-th {
      font-size: 16px;
      font-weight: 800;
      color: #1e293b;
      margin: 0;
    }
    .doc-title-en {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #4f46e5;
      margin: 1px 0 8px 0;
    }
    .doc-meta-table {
      margin-left: auto;
      border-collapse: collapse;
      font-size: 11.5px;
    }
    .doc-meta-table td {
      padding: 2px 0;
    }
    .doc-meta-label {
      color: #64748b;
      padding-right: 10px !important;
      text-align: right;
    }
    .doc-meta-val {
      font-weight: 700;
      color: #0f172a;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .payee-card {
      margin-top: 14px;
      padding: 11px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #f8fafc;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 18px;
      font-size: 12px;
    }
    .payee-row {
      display: flex;
      gap: 6px;
    }
    .payee-label {
      color: #64748b;
      min-width: 82px;
      font-weight: 600;
    }
    .payee-val {
      color: #0f172a;
      font-weight: 700;
    }

    .section-title {
      margin: 16px 0 8px 0;
      font-size: 12.5px;
      font-weight: 800;
      color: #1e293b;
    }

    table.items-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      font-size: 11.5px;
    }
    table.items-table th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      padding: 8px 9px;
      border-bottom: 1.5px solid #cbd5e1;
      text-align: left;
    }
    table.items-table td {
      padding: 7px 9px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    table.items-table tr:last-child td {
      border-bottom: none;
    }
    .col-idx { width: 34px; text-align: center !important; color: #64748b; }
    .col-date { width: 92px; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .col-type { width: 108px; white-space: nowrap; }
    .col-amt { width: 110px; text-align: right !important; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .desc-main { font-weight: 600; color: #0f172a; }
    .desc-sub { font-size: 10.5px; color: #64748b; margin-top: 2px; }

    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
      border: 1px solid transparent;
    }
    .badge-daily { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; }
    .badge-project { background: #f0fdfa; color: #0f766e; border-color: #99f6e4; }
    .badge-voucher { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .tag-paid {
      display: inline-block;
      margin-left: 4px;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9.5px;
      font-weight: 700;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
    }

    .summary-grid {
      margin-top: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 18px;
    }
    .note-box {
      flex: 1;
      min-height: 60px;
      padding: 10px 12px;
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
      font-size: 11px;
      color: #475569;
    }
    .note-title {
      font-weight: 700;
      color: #334155;
      margin-bottom: 3px;
    }
    .summary-table-wrap {
      width: 310px;
      flex-shrink: 0;
    }
    table.summary-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
    }
    table.summary-table td {
      padding: 5px 8px;
    }
    .sum-label { color: #475569; font-weight: 600; }
    .sum-val { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .text-neg { color: #be123c; }
    .net-row td {
      background: #ecfdf5;
      border-top: 1.5px solid #10b981;
      border-bottom: 1.5px solid #10b981;
      padding: 9px 10px;
      color: #065f46;
      font-size: 13.5px;
      font-weight: 800;
    }

    .slip-section {
      margin-top: 16px;
      padding: 10px 12px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      page-break-inside: avoid;
    }
    .slip-title {
      font-size: 11px;
      font-weight: 700;
      color: #475569;
      margin-bottom: 8px;
    }
    .slip-img {
      display: block;
      max-width: 240px;
      max-height: 220px;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
    }

    .signatures {
      margin-top: 32px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 40px;
      page-break-inside: avoid;
    }
    .sig-box {
      text-align: center;
      padding-top: 28px;
    }
    .sig-line {
      border-top: 1px solid #334155;
      width: 82%;
      margin: 0 auto 6px auto;
    }
    .sig-role {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
    }
    .sig-name {
      font-size: 11px;
      color: #475569;
      margin-top: 2px;
    }
    .sig-date {
      font-size: 11px;
      color: #64748b;
      margin-top: 6px;
    }
  </style>
</head>
<body>
  <div class="voucher-page">
    <div class="header">
      <div class="shop-brand">
        ${shopLogo ? `<img src="${escapeHtml(shopLogo)}" alt="" referrerpolicy="no-referrer" class="shop-logo" />` : ''}
        <div>
          <h1 class="shop-name">${escapeHtml(shopName)}</h1>
          ${shopAddress ? `<p class="shop-meta">${escapeHtml(shopAddress)}</p>` : ''}
          ${
            shopPhone || shopEmail
              ? `<p class="shop-meta">${escapeHtml(
                  [shopPhone ? `โทร. ${shopPhone}` : '', shopEmail].filter(Boolean).join(' · ')
                )}</p>`
              : ''
          }
        </div>
      </div>

      <div class="doc-box">
        <h2 class="doc-title-th">ใบสำคัญจ่าย / สลิปค่าจ้าง</h2>
        <div class="doc-title-en">PAYMENT VOUCHER</div>
        <table class="doc-meta-table">
          <tr>
            <td class="doc-meta-label">เลขที่เอกสาร:</td>
            <td class="doc-meta-val">${escapeHtml(docNo)}</td>
          </tr>
          <tr>
            <td class="doc-meta-label">วันที่ออกเอกสาร:</td>
            <td class="doc-meta-val">${escapeHtml(displayDate)}</td>
          </tr>
          ${
            periodLabel
              ? `<tr>
                  <td class="doc-meta-label">งวดค่าจ้าง:</td>
                  <td class="doc-meta-val">${escapeHtml(periodLabel)}</td>
                </tr>`
              : ''
          }
        </table>
      </div>
    </div>

    <div class="payee-card">
      <div class="payee-row">
        <span class="payee-label">ผู้รับเงิน:</span>
        <span class="payee-val">${escapeHtml(staffName)}${
    staffNickname && staffNickname !== staffName ? ` (${escapeHtml(staffNickname)})` : ''
  }</span>
      </div>
      <div class="payee-row">
        <span class="payee-label">ตำแหน่ง:</span>
        <span class="payee-val">${escapeHtml(staffRole)}</span>
      </div>
      ${
        staffCode
          ? `<div class="payee-row">
              <span class="payee-label">รหัสพนักงาน:</span>
              <span class="payee-val">${escapeHtml(staffCode)}</span>
            </div>`
          : ''
      }
      ${
        staffPhone
          ? `<div class="payee-row">
              <span class="payee-label">เบอร์ติดต่อ:</span>
              <span class="payee-val">${escapeHtml(staffPhone)}</span>
            </div>`
          : ''
      }
    </div>

    <div class="section-title">รายละเอียดรายการค่าจ้าง (${sortedItems.length > 0 ? sortedItems.length : 1} รายการ)</div>
    <table class="items-table">
      <thead>
        <tr>
          <th class="col-idx">#</th>
          <th class="col-date">วันที่</th>
          <th class="col-type">ประเภท</th>
          <th>รหัสงาน / รายละเอียด</th>
          <th class="col-amt">จำนวนเงิน (บาท)</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="summary-grid">
      <div class="note-box">
        <div class="note-title">หมายเหตุ (Note)</div>
        <div>${escapeHtml(note || '-')}</div>
      </div>

      <div class="summary-table-wrap">
        <table class="summary-table">
          <tbody>
            ${summaryRows.join('')}
            <tr class="net-row">
              <td>ยอดโอนสุทธิ (Net Paid)</td>
              <td style="text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap;">฿${escapeHtml(
                formatMoney(netPaid)
              )}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    ${
      processedSlipUrl
        ? `<div class="slip-section">
            <div class="slip-title">หลักฐานการโอนเงิน (Transfer Slip)</div>
            <img src="${escapeHtml(processedSlipUrl)}" alt="หลักฐานการโอนเงิน" referrerpolicy="no-referrer" class="slip-img" />
          </div>`
        : ''
    }

    <div class="signatures">
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-role">ผู้จ่ายเงิน (ผู้อนุมัติ)</div>
        <div class="sig-name">(${escapeHtml(shopName)})</div>
        <div class="sig-date">วันที่ ______ / ______ / ________</div>
      </div>
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-role">ผู้รับเงิน</div>
        <div class="sig-name">(${escapeHtml(staffName)})</div>
        <div class="sig-date">วันที่ ______ / ______ / ________</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Trigger clean A4 print for a Payroll Payment Voucher / Payslip.
 * Uses hidden iframe (matching ChecklistPrintSheet.jsx) to avoid popup blockers.
 */
export function printPayrollVoucher(options = {}) {
  if (typeof document === 'undefined') return false;
  const html = buildPayrollVoucherHtml(options);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1200);
  };

  try {
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();

    let printed = false;
    const doPrint = () => {
      if (printed) return;
      printed = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        cleanup();
      }
    };

    const waitForImagesAndPrint = () => {
      const imgs = Array.from(doc.querySelectorAll('img'));
      if (imgs.length === 0) {
        setTimeout(doPrint, 200);
        return;
      }
      let settled = 0;
      const checkDone = () => {
        settled += 1;
        if (settled >= imgs.length) {
          setTimeout(doPrint, 180);
        }
      };
      imgs.forEach((img) => {
        if (img.complete) {
          checkDone();
        } else {
          img.onload = checkDone;
          img.onerror = checkDone;
        }
      });
    };

    iframe.onload = waitForImagesAndPrint;
    setTimeout(doPrint, 1400);
    return true;
  } catch {
    cleanup();
    return false;
  }
}

export default function PayrollVoucherPrintSheet(props) {
  const html = buildPayrollVoucherHtml(props || {});
  return (
    <div
      className="hidden print:block"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
