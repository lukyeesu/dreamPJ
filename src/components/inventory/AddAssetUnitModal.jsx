import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  X,
  QrCode,
  Loader2
} from 'lucide-react';
import Toast from '../common/Toast.jsx';
import StatusDropdown from '../common/StatusDropdown.jsx';
import { useWarehouseCommandKey } from '../../hooks/useWarehouseCommandKey.js';
import { useModalCloseGuard } from '../../hooks/useModalCloseGuard.jsx';
import { assetUnitFormSchema } from '../../schemas/miscFormsSchema.js';

/**
 * AddAssetUnitModal Component
 * Adds a new serialized tool unit code (e.g. SC-001, SC-002) for QR label printing and custody.
 * Includes stable idempotencyKey per action and payload.
 * Prevents double submission with synchronous pending ref.
 * Fully responsive portal z-[110] with reachable flex footer.
 */
export default function AddAssetUnitModal({
  isOpen = false,
  onClose,
  targetItem = null,
  items = [],
  onSaveUnit,
  onSearchItems,
  isSubmitting = false
}) {
  // Derive default asset item ID if none manually selected
  const defaultItemId = useMemo(() => {
    if (targetItem?.id) return String(targetItem.id);
    const firstAsset = items.find((it) => it.item_type === 'asset' || it.item_type === 'tool');
    return firstAsset?.id ? String(firstAsset.id) : '';
  }, [targetItem, items]);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    getValues,
    reset,
    formState: { errors, isDirty }
  } = useForm({
    resolver: zodResolver(assetUnitFormSchema),
    defaultValues: {
      item_id: defaultItemId,
      unit_code: '',
      notes: ''
    }
  });

  const unitCode = watch('unit_code');

  const [toastMessage, setToastMessage] = useState(null);
  const [isLocalPending, setIsLocalPending] = useState(false);
  const [search, setSearch] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const hasSearched = useRef(false);
  const searchCallback = useRef(onSearchItems);
  useEffect(() => { searchCallback.current = onSearchItems; }, [onSearchItems]);
  useEffect(() => {
    if (!isOpen || !searchCallback.current) return;
    if (!search && !hasSearched.current) return;
    hasSearched.current = true;
    let active = true;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try { await searchCallback.current(search); }
      catch (error) { if (active) setToastMessage({type: 'error', text: error.message}); }
      finally { if (active) setIsSearching(false); }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [isOpen, search]);

  const isPendingRef = useRef(false);
  const previouslyFocusedRef = useRef(null);
  const { getKey, clearKey } = useWarehouseCommandKey();

  // Sync default item_id when modal opens or items load
  useEffect(() => {
    if (isOpen) {
      reset({
        item_id: defaultItemId,
        unit_code: '',
        notes: ''
      });
    }
  }, [isOpen, targetItem?.id, reset]);

  useEffect(() => {
    if (isOpen && defaultItemId && !getValues('item_id')) {
      setValue('item_id', defaultItemId, { shouldDirty: false });
    }
  }, [isOpen, defaultItemId, getValues, setValue]);

  // Save and restore focus
  useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    } else if (previouslyFocusedRef.current && previouslyFocusedRef.current.focus) {
      previouslyFocusedRef.current.focus();
    }
  }, [isOpen]);

  const pending = isSubmitting || isLocalPending || isSearching;

  const doClose = () => {
    reset({ item_id: defaultItemId, unit_code: '', notes: '' });
    setSearch('');
    if (onClose) onClose();
  };

  const {
    requestClose,
    closeConfirmDialog,
  } = useModalCloseGuard({
    isOpen,
    onClose: doClose,
    shouldConfirm: true,
    dirty: isDirty,
    disabled: pending,
    listenEscape: true,
  });

  if (!isOpen) return null;

  const handleClose = () => {
    if (isPendingRef.current || pending) return;
    requestClose();
  };

  const onValidSubmit = async (data) => {
    if (isPendingRef.current || pending) return;

    const payload = {
      unit_code: data.unit_code.trim(),
      item_id: data.item_id,
      status: 'AVAILABLE',
      notes: (data.notes || '').trim()
    };

    const actionName = 'asset_unit_add';
    const idempotencyKey = getKey(actionName, payload);
    const fullPayload = {
      ...payload,
      idempotencyKey
    };

    isPendingRef.current = true;
    setIsLocalPending(true);

    try {
      if (typeof onSaveUnit !== 'function') throw new Error('Save is unavailable. Please try again.');
      if (onSaveUnit) {
        let callbackFired = false;
        const result = onSaveUnit(fullPayload, () => {
          callbackFired = true;
          clearKey(actionName);
          reset({ item_id: defaultItemId, unit_code: '', notes: '' });
          isPendingRef.current = false;
          setIsLocalPending(false);
          if (onClose) onClose();
        });

        if (!callbackFired && (!result || typeof result.then !== 'function')) throw new Error('Save did not confirm success');
        if (result && typeof result.then === 'function') {
          const confirmedResult = await result;
          if (confirmedResult?.success === false) throw new Error(confirmedResult.error || 'Save failed');
          if (!callbackFired && isPendingRef.current) {
            clearKey(actionName);
            reset({ item_id: defaultItemId, unit_code: '', notes: '' });
            isPendingRef.current = false;
            setIsLocalPending(false);
            if (onClose) onClose();
          }
        }
      }
    } catch (err) {
      isPendingRef.current = false;
      setIsLocalPending(false);
      setToastMessage({ type: 'error', text: err.message || 'บันทึกรหัสเครื่องมือไม่สำเร็จ' });
    }
  };

  const modalContent = (
    <>
    {closeConfirmDialog}
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      {toastMessage && (
        <Toast
          message={toastMessage.text}
          type={toastMessage.type}
          onClose={() => setToastMessage(null)}
        />
      )}

      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex flex-col shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 min-w-0 overflow-hidden">
        {/* Pinned Header */}
        <header className="flex items-start justify-between border-b border-slate-100 p-4 sm:p-5 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[var(--theme-main,#8b5cf6)]" />
              <span>เพิ่มรหัสประจำชิ้นเครื่องมือ</span>
            </h3>
            <p className="text-sm text-slate-500 mt-0.5">
              กำหนดรหัสต่อชิ้น แล้วเลือกพิมพ์เป็น QR หรือบาร์โค้ด
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={pending}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit(onValidSubmit)} noValidate className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-4 sm:p-5 space-y-3.5 flex-1 overflow-y-auto min-w-0">
            {/* Tool Item */}
            <div>
              {onSearchItems && (
                <div className="relative mb-2">
                  <input
                    type="text"
                    aria-label="ค้นหารายการเครื่องมือ"
                    placeholder="ค้นหาชื่อหรือรหัสเครื่องมือ…"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setValue('item_id', '', { shouldDirty: false });
                    }}
                    className="w-full min-h-[44px] pl-3 pr-9 border border-slate-200 rounded-xl text-sm outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setValue('item_id', '', { shouldDirty: false });
                      }}
                      aria-label="ล้างคำค้นหา"
                      title="ล้างคำค้นหา"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
              <label className="block text-sm font-bold text-slate-700 mb-1">
                รายการเครื่องมือ: <span className="text-rose-600">*</span>
              </label>
              <Controller
                name="item_id"
                control={control}
                render={({ field }) => (
                  <StatusDropdown
                    value={field.value || ''}
                    onChange={(val) => field.onChange(val)}
                    disabled={pending}
                    placeholder="-- เลือกรายการเครื่องมือ --"
                    showDot={false}
                    options={[
                      { value: '', label: '-- เลือกรายการเครื่องมือ --' },
                      ...items
                        .filter((it) => it.item_type === 'asset' || it.item_type === 'tool')
                        .map((it) => ({
                          value: it.id,
                          label: `${it.name}${it.color ? ` (สี${it.color})` : ''}${it.code ? ` [${it.code}]` : ''}`
                        }))
                    ]}
                    className="w-full"
                  />
                )}
              />
              {errors.item_id && (
                <p className="text-xs text-rose-600 mt-1">{errors.item_id.message}</p>
              )}
            </div>

            {/* Unit Code */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                รหัสประจำชิ้น (Unique Unit Code): <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                disabled={pending}
                {...register('unit_code')}
                placeholder="เช่น SC-001, SC-002, DR-001..."
                className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm font-mono font-bold text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.unit_code ? 'border-rose-400' : 'border-slate-200'}`}
              />
              {errors.unit_code && (
                <p className="text-xs text-rose-600 mt-1">{errors.unit_code.message}</p>
              )}
              <p className="text-[11px] text-slate-400 mt-1">
                * รหัสนี้จะถูกแปลงเป็น QR รูปแบบ `F2U:T:{unitCode || '<รหัส>'}` และไม่เปลี่ยนตามผู้ถือ
              </p>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">หมายเหตุ:</label>
              <input
                type="text"
                disabled={pending}
                {...register('notes')}
                placeholder="เช่น ด้ามสีฟ้า สติ๊กเกอร์สีส้ม..."
                className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.notes ? 'border-rose-400' : 'border-slate-200'}`}
              />
              {errors.notes && (
                <p className="text-xs text-rose-600 mt-1">{errors.notes.message}</p>
              )}
            </div>
          </div>

          {/* Pinned Reachable Footer */}
          <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 bg-white flex items-center sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={pending}
              className="flex-1 sm:flex-none h-11 px-4 sm:px-5 rounded-xl text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-white hover:bg-slate-50 text-slate-700 border border-slate-200"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-1 sm:flex-none h-11 px-4 sm:px-5 rounded-xl text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--theme-main,#8b5cf6)] hover:bg-[var(--theme-hover,#7c3aed)] text-[var(--theme-on-main,#ffffff)] border border-transparent shadow-xs"
            >
              {pending && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span>{pending ? 'กำลังบันทึก...' : 'บันทึกรหัสประจำชิ้น'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
    </>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
