import React from 'react';
import { processImageUrl, formatDate } from '../../utils/formatters';
import { computeChecklistSummary, computeBanknoteSubAllocation } from '../../services/checklistService';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getItemImages(item) {
  const list = [];
  const pushUrl = (u) => {
    if (typeof u === 'string' && u.trim() && !list.includes(u.trim())) {
      list.push(u.trim());
    }
  };
  if (Array.isArray(item?.image_urls)) item.image_urls.forEach(pushUrl);
  if (Array.isArray(item?.metadata?.image_urls)) item.metadata.image_urls.forEach(pushUrl);
  if (item?.image_url) pushUrl(item.image_url);
  return list;
}

function isItemReady(item) {
  if (!item) return false;
  if (typeof item.status === 'string') {
    return item.status.trim().toLowerCase() === 'ready';
  }
  return Boolean(item.is_checked);
}

function isBanknoteItem(item) {
  const kind = String(item?.item_kind || item?.metadata?.item_kind || '').toLowerCase();
  const denom = Number(item?.denomination ?? item?.metadata?.denomination ?? 0);
  return kind === 'banknote' || denom > 0;
}

function formatBanknoteLabel(item) {
  const denom = Number(item?.denomination ?? item?.metadata?.denomination ?? 0);
  const qty = Number(item?.required_qty ?? item?.quantity ?? 0);
  if (denom > 0) {
    return `ธนบัตร ${denom.toLocaleString('th-TH')} บาท จำนวน ${qty.toLocaleString('th-TH')} ใบ`;
  }
  return item?.description || 'ธนบัตรซัพพอร์ต';
}

function formatQuantityDisplay(item) {
  const qty = Number(item?.required_qty ?? item?.quantity ?? 0);
  const unit = String(item?.unit || '').trim();
  if (!qty && !unit) return '-';
  if (unit) return `${qty.toLocaleString('th-TH')} ${unit}`;
  return qty.toLocaleString('th-TH');
}

export function buildChecklistPrintHtml({
  documentData = {},
  items = [],
  projectPreview = null,
  toolsCustody = [],
  shopInfo = {}
}) {
  const activeItems = (Array.isArray(items) ? items : []).filter((it) => it && !it.is_deleted);
  const summary = computeChecklistSummary(activeItems);

  const childrenByParent = new Map();
  activeItems.forEach((it) => {
    if (it.parent_id) {
      const arr = childrenByParent.get(it.parent_id) || [];
      arr.push(it);
      childrenByParent.set(it.parent_id, arr);
    }
  });

  const prodParents = activeItems.filter(
    (it) => !it.parent_id && String(it.section || it.metadata?.section || 'production') !== 'tools'
  );
  const toolParents = activeItems.filter(
    (it) => !it.parent_id && String(it.section || it.metadata?.section || 'production') === 'tools'
  );

  const proj = projectPreview?.project || {};
  const shopName = shopInfo?.name || 'Flower2U';
  const title = documentData?.title || proj.name || 'ใบเช็กลิสต์เตรียมงาน';
  const projectCode = documentData?.project_id || proj.id || '';
  const docNumber = documentData?.doc_number || '';
  const deliveryDate = proj.delivery_date_display || documentData?.delivery_date_display || '';
  const artistName = proj.artist_name || documentData?.artist_name || '';
  const locationName = proj.location_name || documentData?.location_name || '';
  const printedAt = formatDate(new Date().toISOString());

  const renderCheckCircle = (checked) =>
    checked
      ? `<span class="chk chk-done">&#10003;</span>`
      : `<span class="chk chk-todo"></span>`;

  const prodRowsHtml =
    prodParents.length === 0
      ? `<tr><td colspan="5" class="empty-cell">ยังไม่มีรายการชิ้นงานหรือธนบัตร</td></tr>`
      : prodParents
          .map((item, idx) => {
            const subItems = childrenByParent.get(item.id) || [];
            const isBanknote = isBanknoteItem(item);
            const itemReady =
              subItems.length > 0
                ? subItems.every((s) => isItemReady(s))
                : isItemReady(item);
            const imgs = getItemImages(item);
            const thumbUrl = imgs[0] ? processImageUrl(imgs[0]) : '';
            const mainTitle = isBanknote ? formatBanknoteLabel(item) : item.description || '-';
            const qtyLabel = isBanknote
              ? `${Number(item.required_qty ?? item.quantity ?? 0).toLocaleString('th-TH')} ใบ`
              : formatQuantityDisplay(item);

            let allocBadge = '';
            if (isBanknote && subItems.length > 0) {
              const alloc = computeBanknoteSubAllocation(item, subItems);
              if (alloc.isExact) {
                allocBadge = `<span class="pill pill-ok">แบ่งย่อยครบ ${alloc.allocatedBills}/${alloc.totalBills} ใบ</span>`;
              } else if (alloc.isOver) {
                allocBadge = `<span class="pill pill-warn">เกินจำนวน ${alloc.allocatedBills}/${alloc.totalBills} ใบ</span>`;
              } else {
                allocBadge = `<span class="pill pill-info">แบ่งแล้ว ${alloc.allocatedBills}/${alloc.totalBills} ใบ (เหลือ ${alloc.remainingBills} ใบ)</span>`;
              }
            }

            const thumbHtml = thumbUrl
              ? `<img src="${escapeHtml(thumbUrl)}" alt="" referrerpolicy="no-referrer" class="thumb" />`
              : isBanknote
                ? `<div class="thumb-placeholder thumb-banknote">฿</div>`
                : `<div class="thumb-placeholder">—</div>`;

            const subRowsHtml = subItems
              .map((sub, subIdx) => {
                const subReady = isItemReady(sub);
                const subQty = isBanknote
                  ? `${Number(sub.required_qty ?? sub.quantity ?? 0).toLocaleString('th-TH')} ใบ`
                  : formatQuantityDisplay(sub);
                const subThumbRaw = getItemImages(sub)[0] || null;
                const subThumbUrl = subThumbRaw ? processImageUrl(subThumbRaw) : null;
                const isLastSub = subIdx === subItems.length - 1;
                return `
                  <tr class="sub-tr${isLastSub ? ' sub-last' : ''}">
                    <td class="col-num"></td>
                    <td class="col-img sub-num-cell">${idx + 1}.${subIdx + 1}</td>
                    <td class="col-desc sub-desc-cell">
                      <div class="sub-desc-inner">
                        ${
                          subThumbUrl
                            ? `<img src="${escapeHtml(subThumbUrl)}" alt="" referrerpolicy="no-referrer" class="sub-thumb" />`
                            : ''
                        }
                        <span>${escapeHtml(sub.description || '-')}</span>
                      </div>
                    </td>
                    <td class="col-qty sub-qty-cell">${escapeHtml(subQty)}</td>
                    <td class="col-ready">${renderCheckCircle(subReady)}</td>
                  </tr>
                `;
              })
              .join('');

            return `
              <tr${subItems.length > 0 ? ' class="has-subs"' : ''}>
                <td class="col-num">${idx + 1}</td>
                <td class="col-img">${thumbHtml}</td>
                <td class="col-desc">
                  <div class="item-title">
                    ${isBanknote ? '<span class="tag-banknote">ธนบัตร</span>' : ''}
                    ${escapeHtml(mainTitle)}
                  </div>
                  ${item.notes ? `<div class="item-note">${escapeHtml(item.notes)}</div>` : ''}
                  ${allocBadge ? `<div class="item-badges">${allocBadge}</div>` : ''}
                </td>
                <td class="col-qty">${escapeHtml(qtyLabel)}</td>
                <td class="col-ready">${renderCheckCircle(itemReady)}</td>
              </tr>
              ${subRowsHtml}
            `;
          })
          .join('');

  const custodyList = Array.isArray(toolsCustody) ? toolsCustody : [];
  const hasToolsSection = custodyList.length > 0 || toolParents.length > 0;

  const toolsSectionHtml = hasToolsSection
    ? `
      <div class="section-heading">เครื่องมือและอุปกรณ์ (${custodyList.length + toolParents.length} รายการ)</div>
      <table>
        <thead>
          <tr>
            <th style="width: 36px; text-align: center;">#</th>
            <th style="width: 110px;">รหัสอุปกรณ์</th>
            <th>รายการเครื่องมือ / อุปกรณ์</th>
            <th style="width: 120px;">ผู้ยืม / จำนวน</th>
            <th style="width: 90px; text-align: center;">สถานะ</th>
          </tr>
        </thead>
        <tbody>
          ${custodyList
            .map((t, idx) => {
              const isReturned = String(t.status || '').toUpperCase() === 'RETURNED';
              return `
                <tr>
                  <td class="col-num">${idx + 1}</td>
                  <td class="mono">${escapeHtml(t.unit_code || '-')}</td>
                  <td><div class="item-title">${escapeHtml(t.item_name || t.item_code || '-')}</div></td>
                  <td>${escapeHtml(t.borrowed_by || '-')}</td>
                  <td class="col-ready">
                    <span class="pill ${isReturned ? 'pill-muted' : 'pill-ok'}">
                      ${isReturned ? 'คืนคลังแล้ว' : 'อยู่ในงาน'}
                    </span>
                  </td>
                </tr>
              `;
            })
            .join('')}
          ${toolParents
            .map((tp, idx) => {
              const ready = isItemReady(tp);
              return `
                <tr>
                  <td class="col-num">${custodyList.length + idx + 1}</td>
                  <td class="mono">รายการเตรียม</td>
                  <td>
                    <div class="item-title">${escapeHtml(tp.description || '-')}</div>
                    ${tp.notes ? `<div class="item-note">${escapeHtml(tp.notes)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(formatQuantityDisplay(tp))}</td>
                  <td class="col-ready">${renderCheckCircle(ready)}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>ใบเช็กลิสต์ - ${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Sarabun', 'Noto Sans Thai', Inter, system-ui, -apple-system, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.45;
      background: #ffffff;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
      gap: 12px;
    }
    .brand { font-size: 18px; font-weight: 800; letter-spacing: -0.02em; color: #0f172a; }
    .subtitle { font-size: 11px; color: #475569; margin-top: 2px; }
    .meta-right { text-align: right; font-size: 11px; color: #334155; }
    .code-badge {
      display: inline-block;
      background: #f5f3ff;
      color: #5b21b6;
      border: 1px solid #ddd6fe;
      font-weight: 800;
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 6px;
      margin-bottom: 3px;
    }
    .summary-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 14px;
      margin-bottom: 14px;
    }
    .job-title { font-size: 15px; font-weight: 800; color: #0f172a; margin-bottom: 4px; }
    .job-meta { font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; gap: 12px; }
    .progress-pill {
      text-align: right;
      white-space: nowrap;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 6px 12px;
    }
    .progress-pct { font-size: 16px; font-weight: 800; color: #0f172a; }
    .progress-sub { font-size: 10.5px; color: #64748b; }
    .section-heading {
      font-size: 12.5px;
      font-weight: 800;
      color: #0f172a;
      margin: 14px 0 6px;
      padding-left: 8px;
      border-left: 3px solid #6d28d9;
    }
    .hero-photo-wrap {
      width: 178mm;
      max-width: 100%;
      height: 127mm;
      margin: 0 auto 12px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .hero-photo-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      object-position: center;
      display: block;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-size: 11px;
      font-weight: 700;
      text-align: left;
      padding: 7px 8px;
      border: 1px solid #cbd5e1;
    }
    td {
      padding: 7px 8px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tr { page-break-inside: avoid; }
    .col-num { width: 34px; text-align: center; font-weight: 700; color: #475569; }
    .col-img { width: calc(1in + 16px); text-align: center; }
    .col-qty { width: 84px; text-align: right; font-weight: 700; white-space: nowrap; }
    .col-ready { width: 64px; text-align: center; vertical-align: middle; }
    .thumb {
      width: 1in;
      height: 1in;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      display: block;
      margin: 0 auto;
    }
    .thumb-placeholder {
      width: 1in;
      height: 1in;
      border-radius: 6px;
      border: 1px dashed #cbd5e1;
      color: #94a3b8;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto;
      font-size: 14px;
    }
    .thumb-banknote {
      border-style: solid;
      border-color: #a7f3d0;
      background: #ecfdf5;
      color: #047857;
      font-weight: 800;
      font-size: 22px;
    }
    .item-title { font-weight: 700; color: #0f172a; font-size: 12px; }
    .item-note { font-size: 11px; color: #475569; margin-top: 2px; }
    .item-badges { margin-top: 4px; }
    .tag-banknote {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      padding: 0 5px;
      border-radius: 4px;
      margin-right: 4px;
    }
    .pill {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1px solid transparent;
    }
    .pill-ok { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .pill-info { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .pill-warn { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
    .pill-muted { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }
    .has-subs td {
      border-bottom: none;
    }
    .sub-tr td {
      background: #f8fafc;
      padding: 5px 8px;
      vertical-align: middle;
      border-top: none;
      border-bottom: none;
    }
    .sub-tr.sub-last td {
      border-bottom: 1px solid #e2e8f0;
    }
    .sub-num-cell {
      text-align: right;
      padding-right: 8px !important;
      font-size: 10.5px;
      font-weight: 700;
      color: #64748b;
    }
    .sub-desc-inner {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .sub-thumb {
      width: 1in;
      height: 1in;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      display: block;
      flex-shrink: 0;
    }
    .sub-desc-cell {
      position: relative;
      padding-left: 26px !important;
      font-size: 11.5px;
      color: #334155;
    }
    .sub-desc-cell::before {
      content: '';
      position: absolute;
      left: 12px;
      top: 0;
      bottom: 0;
      width: 1.5px;
      background: #94a3b8;
    }
    .sub-tr.sub-last .sub-desc-cell::before {
      bottom: 50%;
    }
    .sub-desc-cell::after {
      content: '';
      position: absolute;
      left: 12px;
      top: 50%;
      width: 9px;
      height: 1.5px;
      background: #94a3b8;
    }
    .sub-qty-cell { font-size: 11.5px; font-weight: 600; color: #334155; }
    .chk {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
    }
    .chk-todo { border: 1.5px solid #94a3b8; background: #ffffff; }
    .chk-done { border: 1.5px solid #059669; background: #059669; color: #ffffff; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 700; }
    .empty-cell { text-align: center; color: #64748b; padding: 16px; }
    .signoff {
      margin-top: 22px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 28px;
      page-break-inside: avoid;
    }
    .sign-box {
      border-top: 1px dashed #94a3b8;
      padding-top: 6px;
      text-align: center;
      font-size: 11px;
      color: #475569;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(shopName)}</div>
      <div class="subtitle">ใบเช็กความพร้อมก่อนออกงาน (Production &amp; Tools Checklist)</div>
    </div>
    <div class="meta-right">
      ${projectCode ? `<div>รหัสงาน: <strong>${escapeHtml(projectCode)}</strong></div>` : `<div>ประเภท: <strong>ลิสต์ทั่วไป</strong></div>`}
      ${docNumber ? `<div>เลขที่เอกสาร: <strong>${escapeHtml(docNumber)}</strong></div>` : ''}
      <div>พิมพ์เมื่อ: ${escapeHtml(printedAt)}</div>
    </div>
  </div>

  <div class="summary-box">
    <div>
      <div class="job-title">${escapeHtml(title)}</div>
      <div class="job-meta">
        ${deliveryDate ? `<span><strong>วันส่งมอบ:</strong> ${escapeHtml(deliveryDate)}</span>` : ''}
        ${artistName ? `<span><strong>ศิลปิน/งาน:</strong> ${escapeHtml(artistName)}</span>` : ''}
        ${locationName ? `<span><strong>สถานที่:</strong> ${escapeHtml(locationName)}</span>` : ''}
      </div>
    </div>
    <div class="progress-pill">
      <div class="progress-pct">สำเร็จ ${summary.progressPct}%</div>
      <div class="progress-sub">${summary.readyMain} / ${summary.totalMain} รายการหลัก</div>
    </div>
  </div>

  ${
    documentData?.metadata?.cover_image_url
      ? `<div class="hero-photo-wrap"><img src="${escapeHtml(processImageUrl(documentData.metadata.cover_image_url))}" alt="รูปหลักโปรเจกต์" referrerpolicy="no-referrer" class="hero-photo-img" /></div>`
      : ''
  }

  <div class="section-heading">รายการชิ้นงาน &amp; ธนบัตรซัพพอร์ต (${prodParents.length} รายการหลัก)</div>
  <table>
    <thead>
      <tr>
        <th style="width: 34px; text-align: center;">#</th>
        <th style="width: calc(1in + 16px); text-align: center;">รูป</th>
        <th>รายการชิ้นงาน / รายละเอียดย่อย</th>
        <th style="width: 84px; text-align: right;">จำนวน</th>
        <th style="width: 64px; text-align: center;">พร้อม</th>
      </tr>
    </thead>
    <tbody>
      ${prodRowsHtml}
    </tbody>
  </table>

  ${toolsSectionHtml}

  <div class="signoff">
    <div class="sign-box">ผู้จัดเตรียมชิ้นงาน (ลงชื่อ / วันที่)</div>
    <div class="sign-box">ผู้ตรวจเช็กก่อนออกรถ (ลงชื่อ / วันที่)</div>
  </div>
</body>
</html>`;
}

/**
 * Trigger clean A4 print using a hidden iframe (avoids popup blockers & never disturbs main UI).
 */
export function printChecklistSheet(options = {}) {
  const html = buildChecklistPrintHtml(options);

  if (typeof document === 'undefined') return false;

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
    }, 1000);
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

    iframe.onload = () => setTimeout(doPrint, 250);
    setTimeout(doPrint, 700);
    return true;
  } catch {
    cleanup();
    return false;
  }
}

export default function ChecklistPrintSheet(props) {
  const html = buildChecklistPrintHtml(props || {});
  return (
    <div
      className="hidden print:block"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
