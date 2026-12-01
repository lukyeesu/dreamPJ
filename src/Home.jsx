import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Eye,
  EyeOff,
  Calendar,
  Briefcase,
  Wallet,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  X,
  LogIn,
  LogOut,
  RefreshCw,
  Sparkles,
  Receipt
} from 'lucide-react';
import ModernDateTimePicker from './components/common/ModernDateTimePicker';
import Toast from './components/common/Toast';
import { processImageUrl } from './utils/formatters';
import {
  loadMyOwnPayrollBundleLocalFirst,
  mergeProjectWageItems,
  computeHelperStatement,
  getMonthBoundsDateStr,
  normalizeDateStr
} from './services/helperPayrollService';
import {
  loadAttendanceLocalFirst,
  upsertAttendanceRecord,
  computeWorkHours,
  getCurrentTimeHHMM,
  getTodayDateStr
} from './services/attendanceService';

const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const THAI_MONTHS_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
];
const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
];

function formatThaiDate(dateStr, mode = 'short') {
  const norm = normalizeDateStr(dateStr);
  if (!norm) return '-';
  const [y, m, d] = norm.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return norm;
  const buddhistYear = y + 543;
  if (mode === 'full') {
    const dayName = THAI_DAYS[dt.getDay()];
    return `วัน${dayName}ที่ ${d} ${THAI_MONTHS_FULL[m - 1]} ${buddhistYear}`;
  }
  const shortYear = String(buddhistYear).slice(-2);
  return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${shortYear}`;
}

function getYearMonthOffset(baseYearMonth, offsetMonths) {
  const [y, m] = String(baseYearMonth || '').split('-').map(Number);
  if (!y || !m) {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  const d = new Date(y, m - 1 + offsetMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getCurrentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function resolveRoleLabel(profile) {
  if (!profile) return 'พนักงาน';
  if (profile.position) return profile.position;
  if (profile.roleLabel) return profile.roleLabel;
  const r = String(profile.role || '').trim().toLowerCase();
  if (r === 'admin' || r === 'owner') return 'ผู้ดูแลระบบ';
  if (r === 'manager') return 'ผู้จัดการ';
  if (r === 'finance' || r === 'accountant') return 'การเงิน / บัญชี';
  if (r === 'helper' || r === 'freelance' || r === 'parttime') return 'ทีมงาน';
  if (r === 'staff' || r === 'employee') return 'พนักงาน';
  return profile.role || 'พนักงาน';
}

const Home = ({ userProfile = null, activities = [], shopInfo = {}, isActive = true }) => {
  const myStaffId = useMemo(
    () => String(userProfile?.staffCode || userProfile?.staff_code || userProfile?.id || '').trim(),
    [userProfile]
  );
  const displayName = useMemo(
    () => userProfile?.nickname || userProfile?.name || userProfile?.username || 'พนักงาน',
    [userProfile]
  );
  const roleLabel = useMemo(() => resolveRoleLabel(userProfile), [userProfile]);

  const currentYearMonth = useMemo(() => getCurrentYearMonth(), []);
  const todayStr = useMemo(() => getTodayDateStr(), []);

  const [bundle, setBundle] = useState({ ledgerEntries: [], remoteProjectWages: [] });
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [clockBusy, setClockBusy] = useState(false);
  const [headerSlotEl, setHeaderSlotEl] = useState(null);

  const [hideAmounts, setHideAmounts] = useState(false);
  const [selectedYearMonth, setSelectedYearMonth] = useState(currentYearMonth);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unpaid' | 'paid' | 'voucher'

  const [slipLightbox, setSlipLightbox] = useState(null); // { url, title, subtitle }
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!isActive) {
      setHeaderSlotEl(null);
      return undefined;
    }
    const attach = () => {
      const el = document.getElementById('home-header-action-slot');
      setHeaderSlotEl(el || null);
      return Boolean(el);
    };
    if (attach()) return undefined;
    const rafId = window.requestAnimationFrame(attach);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive]);

  const refreshData = useCallback(
    async (force = false) => {
      if (!myStaffId) return;
      setIsSyncing(true);
      try {
        await Promise.all([
          loadMyOwnPayrollBundleLocalFirst(myStaffId, setBundle, {
            yearMonth: selectedYearMonth,
            force
          }),
          loadAttendanceLocalFirst(setAttendanceRows, {
            staffId: myStaffId,
            workDate: todayStr,
            force
          })
        ]);
      } finally {
        setIsSyncing(false);
      }
    },
    [myStaffId, selectedYearMonth, todayStr]
  );

  useEffect(() => {
    if (isActive && myStaffId) {
      refreshData(false);
    }
  }, [isActive, myStaffId, refreshData]);

  useEffect(() => {
    if (!myStaffId) return undefined;
    const onPayrollUpdated = () => {
      loadMyOwnPayrollBundleLocalFirst(myStaffId, setBundle, {
        yearMonth: selectedYearMonth,
        force: false
      });
    };
    const onAttendanceUpdated = () => {
      loadAttendanceLocalFirst(setAttendanceRows, {
        staffId: myStaffId,
        workDate: todayStr,
        force: false
      });
    };
    window.addEventListener('f2u_helper_payroll_updated', onPayrollUpdated);
    window.addEventListener('f2u_attendance_updated', onAttendanceUpdated);
    return () => {
      window.removeEventListener('f2u_helper_payroll_updated', onPayrollUpdated);
      window.removeEventListener('f2u_attendance_updated', onAttendanceUpdated);
    };
  }, [myStaffId, selectedYearMonth, todayStr]);

  const { startDate, endDate } = useMemo(
    () => getMonthBoundsDateStr(selectedYearMonth),
    [selectedYearMonth]
  );

  const mergedProjectWages = useMemo(
    () => mergeProjectWageItems(bundle.remoteProjectWages, activities),
    [bundle.remoteProjectWages, activities]
  );

  const statement = useMemo(
    () =>
      computeHelperStatement({
        staffId: myStaffId,
        projectWageItems: mergedProjectWages,
        ledgerEntries: bundle.ledgerEntries,
        startDate,
        endDate
      }),
    [myStaffId, mergedProjectWages, bundle.ledgerEntries, startDate, endDate]
  );

  const todayRecord = useMemo(() => {
    if (!myStaffId) return null;
    return (
      (attendanceRows || []).find(
        (r) =>
          String(r.staff_id || '').trim() === myStaffId &&
          normalizeDateStr(r.work_date) === todayStr
      ) || null
    );
  }, [attendanceRows, myStaffId, todayStr]);

  const todayHours = useMemo(() => {
    if (!todayRecord?.clock_in || !todayRecord?.clock_out) return 0;
    return Number(todayRecord.work_hours) || computeWorkHours(todayRecord.clock_in, todayRecord.clock_out);
  }, [todayRecord]);

  const handleClockIn = async () => {
    if (!myStaffId || clockBusy) return;
    setClockBusy(true);
    try {
      const nowTime = getCurrentTimeHHMM();
      await upsertAttendanceRecord({
        staffId: myStaffId,
        staffName: displayName,
        workDate: todayStr,
        clockIn: nowTime,
        status: 'present'
      });
      setToast({ type: 'success', message: `ลงเวลาเข้างาน ${nowTime} น. เรียบร้อย` });
    } catch (err) {
      setToast({
        type: 'error',
        message: err?.message || 'ไม่สามารถบันทึกเวลาเข้างานได้ กรุณาลองใหม่'
      });
    } finally {
      setClockBusy(false);
    }
  };

  const handleClockOut = async () => {
    if (!myStaffId || !todayRecord || clockBusy) return;
    setClockBusy(true);
    try {
      const nowTime = getCurrentTimeHHMM();
      await upsertAttendanceRecord({
        id: todayRecord.id,
        staffId: myStaffId,
        staffName: displayName,
        workDate: todayStr,
        clockIn: todayRecord.clock_in,
        clockOut: nowTime,
        status: todayRecord.status || 'present',
        note: todayRecord.note || '',
        payrollEntryId: todayRecord.payroll_entry_id || null
      });
      setToast({ type: 'success', message: `ลงเวลาออกงาน ${nowTime} น. เรียบร้อย` });
    } catch (err) {
      setToast({
        type: 'error',
        message: err?.message || 'ไม่สามารถบันทึกเวลาออกงานได้ กรุณาลองใหม่'
      });
    } finally {
      setClockBusy(false);
    }
  };

  const timeline = statement.timeline || [];

  const counts = useMemo(() => {
    let unpaid = 0;
    let paid = 0;
    let voucher = 0;
    for (const ev of timeline) {
      if (ev.kind === 'DAILY_WAGE' || ev.kind === 'PROJECT_WAGE') {
        if (ev.payoutStatus === 'paid') paid += 1;
        else unpaid += 1;
      } else if (ev.kind === 'ADVANCE' || ev.kind === 'SETTLEMENT') {
        voucher += 1;
      }
    }
    return { all: timeline.length, unpaid, paid, voucher };
  }, [timeline]);

  const filteredTimeline = useMemo(() => {
    const list = timeline.filter((ev) => {
      if (statusFilter === 'unpaid') {
        return (ev.kind === 'DAILY_WAGE' || ev.kind === 'PROJECT_WAGE') && ev.payoutStatus !== 'paid';
      }
      if (statusFilter === 'paid') {
        return (ev.kind === 'DAILY_WAGE' || ev.kind === 'PROJECT_WAGE') && ev.payoutStatus === 'paid';
      }
      if (statusFilter === 'voucher') {
        return ev.kind === 'ADVANCE' || ev.kind === 'SETTLEMENT';
      }
      return true;
    });
    return [...list].reverse();
  }, [timeline, statusFilter]);

  const totalReceivedOrAdvanced =
    (statement.paidDirectlyTotal || 0) +
    (statement.advanceTotal || 0) +
    (statement.settlementTotal || 0);

  const formatMoney = (amount, { signed = false, negative = false } = {}) => {
    if (hideAmounts) return '฿••••';
    const num = Number(amount) || 0;
    const absText = Math.abs(num).toLocaleString();
    if (negative) return num > 0 ? `-฿${absText}` : '฿0';
    if (signed) {
      if (num > 0) return `+฿${absText}`;
      if (num < 0) return `-฿${absText}`;
      return '฿0';
    }
    return num < 0 ? `-฿${absText}` : `฿${absText}`;
  };

  const heroLabel =
    statement.closingBalance > 0
      ? 'ยอดค่าจ้างคงเหลือรอรับโอน'
      : statement.closingBalance < 0
      ? 'ยอดเบิกล่วงหน้ายกหัก'
      : 'รับเงินครบแล้วในงวดนี้ ✓';

  const handleSelectMonth = (ym) => {
    if (!ym) return;
    setSelectedYearMonth(ym);
  };

  const shiftMonth = (delta) => {
    setSelectedYearMonth((prev) => getYearMonthOffset(prev, delta));
  };

  const headerAttendancePortal =
    isActive && headerSlotEl
      ? createPortal(
          <div className="hidden lg:inline-flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              {!todayRecord?.clock_in
                ? 'วันนี้ · ยังไม่ลงเวลา'
                : !todayRecord?.clock_out
                ? `เข้างาน ${todayRecord.clock_in} น.`
                : `ครบแล้ว ${todayHours.toFixed(1)} ชม.`}
            </span>
            {!todayRecord?.clock_in ? (
              <button
                type="button"
                onClick={handleClockIn}
                disabled={clockBusy || !myStaffId}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm shadow-emerald-600/20 transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{clockBusy ? 'กำลังบันทึก...' : 'กดเข้างาน'}</span>
              </button>
            ) : !todayRecord?.clock_out ? (
              <button
                type="button"
                onClick={handleClockOut}
                disabled={clockBusy || !myStaffId}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm shadow-indigo-600/20 transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{clockBusy ? 'กำลังบันทึก...' : 'กดออกงาน'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-bold whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>ลงเวลาครบแล้ว</span>
              </span>
            )}
          </div>,
          headerSlotEl
        )
      : null;

  return (
    <div className="min-h-full bg-slate-50/70 pb-28 md:pb-12">
      {headerAttendancePortal}

      <div className="w-full px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-6 space-y-4">
        {/* ROW 1: Full-Width Hero Wallet Card */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white shadow-[0_14px_40px_-12px_rgba(79,70,229,0.5)] ring-1 ring-white/20 p-5 sm:p-7">
          {/* Decorative Glass Circles */}
          <div className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-14 w-64 h-64 rounded-full bg-fuchsia-400/20 blur-3xl" />
          <div className="pointer-events-none absolute top-1/2 right-12 w-24 h-24 rounded-full border border-white/10 bg-white/5" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            {/* Left: Greeting + Staff Info + Hero Balance */}
            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                      สวัสดี, {displayName}
                    </h1>
                    {myStaffId && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 border border-white/20 text-white/95 backdrop-blur-sm">
                        {myStaffId}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-indigo-100/90 mt-0.5 flex items-center gap-1.5">
                    <span>{roleLabel}</span>
                    {shopInfo?.name ? (
                      <>
                        <span className="opacity-50">•</span>
                        <span className="truncate">{shopInfo.name}</span>
                      </>
                    ) : null}
                  </p>
                </div>

                {/* Mobile/Tablet Utility Buttons */}
                <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => refreshData(true)}
                    disabled={isSyncing}
                    title="รีเฟรชข้อมูล"
                    className="p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white transition active:scale-95 disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHideAmounts((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white backdrop-blur-sm transition active:scale-95"
                  >
                    {hideAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">
                      {hideAmounts ? 'แสดงยอด' : 'ซ่อนยอด'}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <p className="text-xs sm:text-sm font-medium text-indigo-100/90">
                  {heroLabel}
                </p>
                <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-3xl sm:text-5xl font-extrabold tracking-tight tabular-nums leading-none">
                    {formatMoney(statement.closingBalance)}
                  </span>
                </div>

                {statement.priorCarryOver !== 0 && (
                  <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-medium text-white/95 backdrop-blur-sm">
                    <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                    <span>
                      {statement.priorCarryOver > 0
                        ? `ยอดยกมาจากงวดก่อน ${formatMoney(statement.priorCarryOver, { signed: true })}`
                        : `เบิกล่วงหน้ายกมาหัก ${formatMoney(statement.priorCarryOver, { signed: true })}`}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Desktop Utility Buttons + 3-Column Mini-Summary Strip */}
            <div className="lg:min-w-[440px] xl:min-w-[520px] flex flex-col gap-3">
              <div className="hidden lg:flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => refreshData(true)}
                  disabled={isSyncing}
                  title="รีเฟรชข้อมูล"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white backdrop-blur-sm transition active:scale-95 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>รีเฟรช</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHideAmounts((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white backdrop-blur-sm transition active:scale-95"
                >
                  {hideAmounts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{hideAmounts ? 'แสดงยอด' : 'ซ่อนยอด'}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 divide-x divide-white/15 rounded-2xl bg-white/12 border border-white/15 backdrop-blur-md">
                <div className="px-2.5 sm:px-4 py-3 text-center sm:text-left">
                  <p className="text-[11px] sm:text-xs text-indigo-100/85 font-medium truncate">
                    เหมาทั้งวัน
                  </p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate">
                    {formatMoney(statement.dailyTotal)}
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-indigo-100/75 mt-0.5">
                    {statement.dailyCount} วัน
                  </p>
                </div>

                <div className="px-2.5 sm:px-4 py-3 text-center sm:text-left">
                  <p className="text-[11px] sm:text-xs text-indigo-100/85 font-medium truncate">
                    รายโปรเจกต์
                  </p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate">
                    {formatMoney(statement.projectTotal)}
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-indigo-100/75 mt-0.5">
                    {statement.projectCount} งาน
                  </p>
                </div>

                <div className="px-2.5 sm:px-4 py-3 text-center sm:text-left">
                  <p className="text-[11px] sm:text-xs text-indigo-100/85 font-medium truncate">
                    รับ/เบิกไปแล้ว
                  </p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums mt-0.5 truncate">
                    {formatMoney(totalReceivedOrAdvanced, { negative: true })}
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-indigo-100/75 mt-0.5">
                    {statement.paidDirectlyCount + statement.advanceCount + statement.settlementCount} รายการ
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ROW 2 (Mobile & Tablet only): Compact 1-Row Clock-In / Clock-Out Card */}
        <section className="lg:hidden bg-white rounded-2xl border border-slate-200/80 shadow-sm px-3.5 py-3 flex flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                todayRecord?.clock_in && todayRecord?.clock_out
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                  : todayRecord?.clock_in
                  ? 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                  : 'bg-slate-100 text-slate-500 border border-slate-200/70'
              }`}
            >
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">
                {formatThaiDate(todayStr, 'full')}
              </p>
              <p className="text-sm font-bold text-slate-800 truncate">
                {!todayRecord?.clock_in
                  ? 'ยังไม่ลงเวลาเข้างาน'
                  : !todayRecord?.clock_out
                  ? `เข้างานแล้ว ${todayRecord.clock_in} น.`
                  : `${todayRecord.clock_in} – ${todayRecord.clock_out} น. · ${todayHours.toFixed(1)} ชม.`}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {!todayRecord?.clock_in ? (
              <button
                type="button"
                onClick={handleClockIn}
                disabled={clockBusy || !myStaffId}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm shadow-emerald-600/20 transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{clockBusy ? 'บันทึก...' : 'เข้างาน'}</span>
              </button>
            ) : !todayRecord?.clock_out ? (
              <button
                type="button"
                onClick={handleClockOut}
                disabled={clockBusy || !myStaffId}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm shadow-indigo-600/20 transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{clockBusy ? 'บันทึก...' : 'ออกงาน'}</span>
              </button>
            ) : (
              <div className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-bold whitespace-nowrap">
                <span>ครบแล้ว ✓</span>
              </div>
            )}
          </div>
        </section>

        {/* ROW 3: Single Clean Filter Bar (Status Pills + Month Switcher Only) */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Left: Transaction Status Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1">
            {[
              { id: 'all', label: `ทั้งหมด (${counts.all})` },
              { id: 'unpaid', label: `รอรับเงิน (${counts.unpaid})` },
              { id: 'paid', label: `รับเงินแล้ว (${counts.paid})` },
              { id: 'voucher', label: `ประวัติโอน/เบิก (${counts.voucher})` }
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Right: Month Switcher ONLY */}
          <div className="flex items-center gap-1.5 self-stretch sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              title="เดือนก่อนหน้า"
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 sm:w-44">
              <ModernDateTimePicker
                pickerType="month"
                hasTime={false}
                compact
                value={selectedYearMonth}
                placeholder="เลือกเดือน..."
                onChange={(e) => handleSelectMonth(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              title="เดือนถัดไป"
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* ROW 4: Full-Width Transaction & Work Feed (Read-Only) */}
        <section className="w-full bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800">
              รายการเคลื่อนไหวค่าจ้าง
            </h2>
            <span className="text-xs font-semibold text-slate-400">
              {filteredTimeline.length} รายการ
            </span>
          </div>

          {filteredTimeline.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <Receipt className="w-7 h-7" />
              </div>
              <p className="text-sm font-bold text-slate-700">
                ยังไม่มีรายการค่าจ้างในงวดนี้
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {statusFilter !== 'all'
                  ? 'ลองเปลี่ยนตัวกรองด้านบนเพื่อดูรายการประเภทอื่น'
                  : 'เมื่อมีการบันทึกค่าแรงหรือโอนเงิน รายการจะแสดงที่นี่อัตโนมัติ'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTimeline.map((ev) => {
                const isDaily = ev.kind === 'DAILY_WAGE';
                const isProject = ev.kind === 'PROJECT_WAGE';
                const isAdvance = ev.kind === 'ADVANCE';
                const isSettlement = ev.kind === 'SETTLEMENT';
                const isWork = isDaily || isProject;

                let iconBg = 'bg-indigo-50 text-indigo-600 border-indigo-100';
                let IconComp = Calendar;
                if (isProject) {
                  iconBg = 'bg-teal-50 text-teal-600 border-teal-100';
                  IconComp = Briefcase;
                } else if (isAdvance) {
                  iconBg = 'bg-violet-50 text-violet-600 border-violet-100';
                  IconComp = Wallet;
                } else if (isSettlement) {
                  iconBg = 'bg-emerald-50 text-emerald-600 border-emerald-100';
                  IconComp = CheckCircle2;
                }

                let title = 'ค่าจ้างเหมาทั้งวัน';
                if (isProject) {
                  const prefix = ev.projectId ? `[${ev.projectId}] ` : '';
                  title = `${prefix}${ev.projectName || 'งานโปรเจกต์'}`;
                } else if (isAdvance) {
                  title = 'เบิกล่วงหน้า / รับระหว่างงวด';
                } else if (isSettlement) {
                  title = 'รับโอนเคลียร์ยอดค่าจ้าง';
                }

                const amountColor = isWork
                  ? ev.payoutStatus === 'paid'
                    ? 'text-emerald-700'
                    : 'text-slate-900'
                  : isAdvance
                  ? 'text-violet-700'
                  : 'text-emerald-700';

                const amountText = hideAmounts
                  ? '฿••••'
                  : isWork
                  ? `+฿${(Number(ev.amount) || 0).toLocaleString()}`
                  : `-฿${(Number(ev.amount) || 0).toLocaleString()}`;

                return (
                  <div
                    key={`${ev.kind}-${ev.id}`}
                    className="px-4 sm:px-6 py-4 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3"
                  >
                    {/* Left: Icon + Details */}
                    <div className="flex items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border flex items-center justify-center shrink-0 mt-0.5 ${iconBg}`}
                      >
                        <IconComp className="w-5 h-5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                            {title}
                          </p>
                          {ev.voucherNo && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200/80 tabular-nums">
                              {ev.voucherNo}
                            </span>
                          )}
                        </div>

                        {ev.note && (
                          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed break-words">
                            {ev.note}
                          </p>
                        )}

                        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-medium text-slate-400">
                            {formatThaiDate(ev.date, 'short')}
                          </span>

                          {ev.slipUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setSlipLightbox({
                                  url: processImageUrl(ev.slipUrl),
                                  title: ev.voucherNo ? `${title} (${ev.voucherNo})` : title,
                                  subtitle: `${formatThaiDate(ev.date, 'short')} · ${
                                    hideAmounts
                                      ? '฿••••'
                                      : `฿${(Number(ev.amount) || 0).toLocaleString()}`
                                  }`
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>ดูสลิป</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Amount & Status Pill */}
                    <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                      <span className={`text-sm sm:text-base font-extrabold tabular-nums ${amountColor}`}>
                        {amountText}
                      </span>

                      {isWork ? (
                        ev.payoutStatus === 'paid' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                            รับแล้ว
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80">
                            รอรับเงิน
                          </span>
                        )
                      ) : isSettlement ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                          เคลียร์ยอดแล้ว
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-50 text-violet-700 border border-violet-200/70">
                          เบิกล่วงหน้า
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Slip Image Lightbox Modal */}
      {slipLightbox &&
        createPortal(
          <div
            onClick={() => setSlipLightbox(null)}
            className="fixed inset-0 z-[200] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 backdrop-animate-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-white rounded-3xl overflow-hidden shadow-2xl border border-white/20 modal-animate-in"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {slipLightbox.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">{slipLightbox.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSlipLightbox(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 bg-slate-50 flex items-center justify-center max-h-[72vh] overflow-auto">
                <img
                  src={slipLightbox.url}
                  alt={slipLightbox.title}
                  className="max-w-full max-h-[65vh] rounded-2xl object-contain shadow-sm"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

export default Home;
