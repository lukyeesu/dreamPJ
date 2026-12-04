import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  X,
  Package,
  Layers,
  Wrench,
  AlertTriangle,
  QrCode,
  Loader2
} from 'lucide-react';
import Toast from '../common/Toast.jsx';
import StatusDropdown from '../common/StatusDropdown.jsx';
import InventoryItemImage from './InventoryItemImage.jsx';
import { useWarehouseCommandKey } from '../../hooks/useWarehouseCommandKey.js';
import { useModalCloseGuard } from '../../hooks/useModalCloseGuard.jsx';
import { inventoryItemFormSchema } from '../../schemas/inventorySchema.js';

const buildItemDefaults = (editingItem, defaultItemType) => ({
  id: editingItem?.id,
  name: editingItem?.name || '',
  code: editingItem?.code || '',
  category_id: editingItem?.category_id || '',
  item_type: editingItem?.item_type || defaultItemType || 'consumable',
  unit: editingItem?.unit || 'ชิ้น',
  current_stock: editingItem?.current_stock ?? 0,
  min_alert_threshold: editingItem?.min_alert_threshold ?? 5,
  average_cost: editingItem?.average_cost ?? 0,
  storage_location: editingItem?.storage_location || '',
  color: editingItem?.color || '',
  size: editingItem?.size || '',
  status: editingItem?.status || 'in_service'
});

/**
 * ItemFormModal Component
 * Add / Edit catalog items:
 * - Handling types: consumable, reusable, asset
 * - Independent category_id mapping
 * - Prevents stale stock overwriting on edit (must adjust through audited flow)
 * - Allows initialStock and openingStockReason only upon initial creation with integer validation
 * - Serialized unit code addition for tools with stable idempotencyKey
 * - Fully responsive modal portal z-[110] with reachable flex footer
 */
export default function ItemFormModal({
  isOpen = false,
  onClose,
  editingItem = null,
  categories = [],
  onSaveItem,
  onAddUnit,
  defaultItemType = 'consumable',
  lockItemType = false,
  supportsItemImages = false,
  imageUploadReady = false,
  onUploadImage,
  isSubmitting = false
}) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    setError,
    reset,
    formState: { errors, isDirty }
  } = useForm({
    resolver: zodResolver(inventoryItemFormSchema),
    defaultValues: buildItemDefaults(editingItem, defaultItemType)
  });

  const name = watch('name');
  const itemType = watch('item_type');
  const categoryId = watch('category_id');

  const [imageUrl, setImageUrl] = useState(editingItem?.image_url || '');
  const [initialStock, setInitialStock] = useState('0');
  const [openingStockReason, setOpeningStockReason] = useState(editingItem ? '' : 'ยอดยกมาเริ่มต้น');
  const [initialStockError, setInitialStockError] = useState('');

  // Serialized unit quick-add for tools
  const [newUnitCode, setNewUnitCode] = useState('');
  const [newUnitNotes, setNewUnitNotes] = useState('');
  const [toastMessage, setToastMessage] = useState(null);
  const [isLocalPending, setIsLocalPending] = useState(false);

  const isPendingRef = useRef(false);
  const previouslyFocusedRef = useRef(null);
  const { getKey, clearKey } = useWarehouseCommandKey();

  // Sync form state when editingItem, defaultItemType, or isOpen changes
  useEffect(() => {
    if (!isOpen) return;
    reset(buildItemDefaults(editingItem, defaultItemType));
    setImageUrl(editingItem?.image_url || '');
    setInitialStock('0');
    setOpeningStockReason(editingItem ? '' : 'ยอดยกมาเริ่มต้น');
    setInitialStockError('');
    setNewUnitCode('');
    setNewUnitNotes('');
  }, [editingItem, defaultItemType, isOpen, reset]);

  // Save and restore focus
  useEffect(() => {
    if (isOpen) {
      previouslyFocusedRef.current = typeof document !== 'undefined' ? document.activeElement : null;
    } else if (previouslyFocusedRef.current && previouslyFocusedRef.current.focus) {
      previouslyFocusedRef.current.focus();
    }
  }, [isOpen]);

  const hasExtraDirty = Boolean(
    imageUrl !== (editingItem?.image_url || '') ||
    (!editingItem && (initialStock !== '0' || openingStockReason !== 'ยอดยกมาเริ่มต้น')) ||
    newUnitCode.trim() ||
    newUnitNotes.trim()
  );

  const {
    requestClose,
    closeConfirmDialog,
  } = useModalCloseGuard({
    isOpen,
    onClose,
    shouldConfirm: true,
    dirty: isDirty || hasExtraDirty,
    disabled: isSubmitting || isLocalPending,
    listenEscape: true,
  });

  if (!isOpen) return null;

  const pending = isSubmitting || isLocalPending;

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isPendingRef.current || pending) return;
    isPendingRef.current = true;
    setIsLocalPending(true);
    try {
      if (!supportsItemImages || !imageUploadReady || !onUploadImage) throw new Error('ยังไม่พร้อมอัปโหลดรูปสินค้า');
      const uploaded = await onUploadImage(file);
      if (!uploaded) throw new Error('อัปโหลดรูปไม่สำเร็จ');
      setImageUrl(uploaded);
    } catch (error) { setToastMessage({type: 'error', text: error.message || 'อัปโหลดรูปไม่สำเร็จ'}); }
    finally { isPendingRef.current = false; setIsLocalPending(false); }
  };

  const onValidSubmit = async (data) => {
    if (isPendingRef.current || pending) return;

    if (!Number.isSafeInteger(Number(data.min_alert_threshold)) || Number(data.min_alert_threshold) < 0) {
      setError('min_alert_threshold', {
        type: 'manual',
        message: 'เกณฑ์แจ้งเตือนต้องเป็นจำนวนเต็มตั้งแต่ศูนย์ขึ้นไป'
      });
      return;
    }

    const payload = {
      id: editingItem?.id,
      name: data.name.trim(),
      code: (data.code || '').trim(),
      category_id: data.category_id || null,
      item_type: data.item_type,
      unit: (data.unit || '').trim() || 'ชิ้น',
      min_alert_threshold: Number(data.min_alert_threshold),
      storage_location: (data.storage_location || '').trim(),
      color: (data.color || '').trim(),
      size: (data.size || '').trim(),
      average_cost: Number(data.average_cost),
      status: data.status || 'in_service'
    };
    if (supportsItemImages) payload.image_url = imageUrl || null;

    // Only allow setting initial stock & opening stock reason for brand new items
    if (!editingItem) {
      const rawStock = data.item_type === 'asset' ? '0' : String(initialStock).trim();
      if (rawStock !== '' && (!/^\d+$/.test(rawStock) || Number(rawStock) < 0)) {
        setInitialStockError('ยอดยกมาเริ่มต้นต้องเป็นจำนวนเต็มบวกหรือศูนย์ (ไม่อนุญาตทศนิยม)');
        return;
      }
      setInitialStockError('');
      const parsedStock = Number(rawStock) || 0;
      payload.initial_stock = parsedStock;
      payload.opening_stock_reason = parsedStock > 0 ? (openingStockReason.trim() || 'ยอดยกมาเริ่มต้น') : '';
    }

    const actionName = editingItem ? 'item_update' : 'item_create';
    const idempotencyKey = getKey(actionName, payload);
    const fullPayload = {
      ...payload,
      idempotencyKey
    };

    isPendingRef.current = true;
    setIsLocalPending(true);

    try {
      if (typeof onSaveItem !== 'function') throw new Error('Save is unavailable. Please try again.');
      if (onSaveItem) {
        let callbackFired = false;
        const result = onSaveItem(fullPayload, () => {
          callbackFired = true;
          clearKey(actionName);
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
            isPendingRef.current = false;
            setIsLocalPending(false);
            if (onClose) onClose();
          }
        }
      }
    } catch (err) {
      isPendingRef.current = false;
      setIsLocalPending(false);
      setToastMessage({ type: 'error', text: err.message || 'บันทึกข้อมูลพัสดุไม่สำเร็จ' });
    }
  };

  const handleAddUnitCode = async () => {
    if (!newUnitCode.trim() || !editingItem?.id || isPendingRef.current || pending) return;

    const unitPayload = {
      unit_code: newUnitCode.trim(),
      item_id: editingItem.id,
      notes: newUnitNotes.trim(),
      status: 'AVAILABLE'
    };

    const actionName = 'asset_unit_add';
    const idempotencyKey = getKey(actionName, unitPayload);
    const fullPayload = {
      ...unitPayload,
      idempotencyKey
    };

    isPendingRef.current = true;
    setIsLocalPending(true);

    try {
      if (typeof onAddUnit !== 'function') throw new Error('Save is unavailable. Please try again.');
      if (onAddUnit) {
        let callbackFired = false;
        const result = onAddUnit(fullPayload, () => {
          callbackFired = true;
          clearKey(actionName);
          setToastMessage({ type: 'success', text: `เพิ่มรหัส ${newUnitCode} สำเร็จ` });
          setNewUnitCode('');
          setNewUnitNotes('');
          isPendingRef.current = false;
          setIsLocalPending(false);
        });

        if (!callbackFired && (!result || typeof result.then !== 'function')) throw new Error('Save did not confirm success');
        if (result && typeof result.then === 'function') {
          const confirmedResult = await result;
          if (confirmedResult?.success === false) throw new Error(confirmedResult.error || 'Save failed');
          if (!callbackFired && isPendingRef.current) {
            clearKey(actionName);
            setToastMessage({ type: 'success', text: `เพิ่มรหัส ${newUnitCode} สำเร็จ` });
            setNewUnitCode('');
            setNewUnitNotes('');
            isPendingRef.current = false;
            setIsLocalPending(false);
          }
        }
      }
    } catch (err) {
      isPendingRef.current = false;
      setIsLocalPending(false);
      setToastMessage({ type: 'error', text: err.message || 'บันทึกรหัสประจำชิ้นไม่สำเร็จ' });
    }
  };

  const modalContent = (
    <>
    {closeConfirmDialog}
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-form-modal-title"
      className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      {toastMessage && (
        <Toast
          message={toastMessage.text}
          type={toastMessage.type}
          onClose={() => setToastMessage(null)}
        />
      )}

      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex flex-col shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 min-w-0 overflow-hidden">
        {/* Pinned Header */}
        <header className="flex items-start justify-between border-b border-slate-100 p-4 sm:p-5 shrink-0">
          <div>
            <h3 id="item-form-modal-title" className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Package className="w-5 h-5 text-[var(--theme-main,#8b5cf6)]" />
              <span>{editingItem ? 'แก้ไขข้อมูลพัสดุ' : 'สร้างรายการพัสดุใหม่'}</span>
            </h3>
            <p className="text-sm text-slate-500 mt-0.5">
              {editingItem
                ? 'แก้ไขรายละเอียดพัสดุ (ยอดสต็อกต้องปรับผ่านบันทึกตรวจรับ/ปรับปรุงสต็อก)'
                : 'เพิ่มรายการสินค้า แล้วเลือกเบิกจากรูป ชื่อ สี และหมวดหมู่ได้ทันที'}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={pending}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit(onValidSubmit)} noValidate className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto min-w-0">
            <div className="flex items-start gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <InventoryItemImage item={{name: name || 'รูปสินค้า', image_url: imageUrl}} className="w-20 h-20 sm:w-24 sm:h-24" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-bold text-slate-800">รูปสินค้า</p>
                <label className={`inline-flex min-h-[44px] items-center px-3 rounded-xl text-sm font-bold bg-[var(--theme-main,#8b5cf6)] text-[var(--theme-on-main,#ffffff)] ${pending || !supportsItemImages || !imageUploadReady ? 'opacity-50' : 'cursor-pointer'}`}>
                  {pending ? 'กำลังดำเนินการ…' : imageUrl ? 'เปลี่ยนรูป' : 'เพิ่มรูปสินค้า'}
                  <input aria-label="รูปสินค้า" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={pending || !supportsItemImages || !imageUploadReady} onChange={handlePhotoChange} />
                </label>
                {imageUrl && <button type="button" disabled={pending} onClick={() => setImageUrl('')} className="min-h-[44px] px-3 text-sm text-slate-600 underline cursor-pointer">เอารูปออก</button>}
                <p className="text-xs text-slate-500 break-words">{!supportsItemImages ? 'ฟีเจอร์อัปโหลดรูปสินค้ายังไม่เปิดใช้งาน กรุณาติดต่อผู้ดูแลระบบ' : !imageUploadReady ? 'กำหนดโฟลเดอร์รูปสินค้าใน ตั้งค่า → Google Drive ก่อน' : 'JPG / PNG / WebP ไม่เกิน 8 MB · ย่อรูปและเก็บที่ Google Drive'}</p>
              </div>
            </div>
            {/* Item Type Segmented */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">
                ใช้งานแบบไหน: <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'consumable', label: 'วัสดุสิ้นเปลือง', desc: 'ตัดสต็อกตามใช้จริง', icon: Layers },
                  { id: 'reusable', label: 'วัสดุใช้ซ้ำ', desc: 'เก็บกู้และตรวจสภาพ', icon: Package },
                  { id: 'asset', label: 'เครื่องมือ/อุปกรณ์', desc: 'ระบุรหัสชิ้น ยืม-คืน', icon: Wrench }
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={Boolean(editingItem) || lockItemType || pending}
                      onClick={() => {
                        setValue('item_type', t.id, { shouldDirty: true, shouldValidate: true });
                        if (categoryId) {
                          const selectedCat = categories.find((c) => c.id === categoryId);
                          if (selectedCat && String(selectedCat.type || 'consumable').toLowerCase() !== t.id) {
                            setValue('category_id', '', { shouldDirty: true });
                          }
                        }
                      }}
                      className={`min-h-[44px] p-2.5 rounded-xl border text-left transition flex flex-col justify-between ${
                        itemType === t.id
                          ? 'bg-[var(--theme-light,#ede9fe)] border-[var(--theme-main,#8b5cf6)] text-[var(--theme-ink,#4c1d95)]'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      } ${editingItem ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-sm">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.label}</span>
                      </div>
                      <div className="text-xs opacity-75 mt-1">{t.desc}</div>
                    </button>
                  );
                })}
              </div>
              {editingItem && (
                <p className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>ไม่สามารถเปลี่ยนประเภทพัสดุหลังบันทึกประวัติแล้ว</span>
                </p>
              )}
            </div>

            {/* Basic Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  ชื่อรายการพัสดุ: <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น ดอกกุหลาบประดิษฐ์, กรรไกรตัดแต่ง..."
                  {...register('name')}
                  className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.name ? 'border-rose-400' : 'border-slate-200'}`}
                />
                {errors.name && (
                  <p className="text-xs text-rose-600 mt-1">{errors.name.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">รหัสพัสดุ (SKU/Code):</label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น FLW-001, TOOL-002..."
                  {...register('code')}
                  className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                />
              </div>
            </div>

            {/* Category & Unit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">หมวดหมู่พัสดุ:</label>
                <Controller
                  name="category_id"
                  control={control}
                  render={({ field }) => (
                    <StatusDropdown
                      value={field.value || ''}
                      onChange={(val) => field.onChange(val)}
                      disabled={pending}
                      placeholder="-- ไม่ระบุหมวดหมู่ --"
                      showDot={false}
                      options={[
                        { value: '', label: '-- ไม่ระบุหมวดหมู่ --' },
                        ...categories
                          .filter((c) => {
                            if (!c) return false;
                            if (editingItem?.category_id && c.id === editingItem.category_id) return true;
                            if (c.is_active === false) return false;
                            return (
                              String(c.type || 'consumable').toLowerCase() ===
                              String(itemType || 'consumable').toLowerCase()
                            );
                          })
                          .map((c) => ({
                            value: c.id,
                            label: c.name
                          }))
                      ]}
                      className="w-full"
                    />
                  )}
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  หน่วยนับ (Unit): <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น ชิ้น, ก้าน, ม้วน, แพ็ค, ตัว..."
                  {...register('unit')}
                  className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.unit ? 'border-rose-400' : 'border-slate-200'}`}
                />
                {errors.unit && (
                  <p className="text-xs text-rose-600 mt-1">{errors.unit.message}</p>
                )}
              </div>
            </div>

            {/* Attributes: Color, Size, Storage Location */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">สี (Color):</label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น แดง, ขาว, ชมพู..."
                  {...register('color')}
                  className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">ขนาด (Size):</label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น S, M, L, 60cm..."
                  {...register('size')}
                  className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">ตำแหน่งจัดเก็บ:</label>
                <input
                  type="text"
                  disabled={pending}
                  placeholder="เช่น ชั้น A3, ตู้ B..."
                  {...register('storage_location')}
                  className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                />
              </div>
            </div>

            {/* Initial Stock (Only for new items) */}
            {!editingItem && itemType !== 'asset' && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                <div className="text-sm font-bold text-slate-800 flex items-center justify-between">
                  <span>จำนวนที่มีอยู่ในคลังตอนนี้:</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      disabled={pending}
                      placeholder="จำนวนเริ่มต้น (จำนวนเต็ม)..."
                      value={initialStock}
                      onChange={(e) => {
                        setInitialStock(e.target.value);
                        if (initialStockError) setInitialStockError('');
                      }}
                      className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm font-bold text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${initialStockError ? 'border-rose-400' : 'border-slate-200'}`}
                    />
                    {initialStockError && (
                      <p className="text-xs text-rose-600 mt-1">{initialStockError}</p>
                    )}
                  </div>
                  <div>
                    <input
                      type="text"
                      disabled={pending}
                      placeholder="เหตุผล เช่น ตรวจนับสต็อกเปิดร้าน..."
                      value={openingStockReason}
                      onChange={(e) => setOpeningStockReason(e.target.value)}
                      className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                    />
                  </div>
                </div>
              </div>
            )}

            {!editingItem && itemType === 'asset' && <p className="rounded-xl p-3 bg-[var(--theme-light,#ede9fe)] text-sm text-[var(--theme-ink,#4c1d95)]">บันทึกรายการก่อน แล้วเพิ่มรหัสแต่ละชิ้น เช่น SC-001 เพื่อยืม–คืนและพิมพ์ฉลาก</p>}
            <details open={Boolean(errors.min_alert_threshold || errors.average_cost)} className="rounded-xl border border-slate-200 p-3">
              <summary className="min-h-[44px] flex items-center text-sm font-bold text-slate-700 cursor-pointer">รายละเอียดเพิ่มเติม · จุดเตือนและต้นทุน</summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">จุดเตือนสต็อกต่ำ (Min Alert):</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  disabled={pending}
                  {...register('min_alert_threshold')}
                  className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.min_alert_threshold ? 'border-rose-400' : 'border-slate-200'}`}
                />
                {errors.min_alert_threshold && (
                  <p className="text-xs text-rose-600 mt-1">{errors.min_alert_threshold.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">ต้นทุนเฉลี่ยต่อหน่วย (บาท):</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={pending}
                  {...register('average_cost')}
                  className={`w-full min-h-[44px] px-3 bg-white border rounded-xl text-sm text-slate-900 outline-hidden focus:border-[var(--theme-main,#8b5cf6)] ${errors.average_cost ? 'border-rose-400' : 'border-slate-200'}`}
                />
                {errors.average_cost && (
                  <p className="text-xs text-rose-600 mt-1">{errors.average_cost.message}</p>
                )}
              </div>
            </div>

            </details>
            {/* Serialized Units Quick Add (For Asset Items When Editing) */}
            {editingItem && (editingItem.item_type === 'asset' || itemType === 'asset') && (
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[var(--theme-main,#8b5cf6)]" />
                    <span>เพิ่มรหัสประจำชิ้นเครื่องมือ (Asset Unit Code)</span>
                  </span>
                  <span className="text-[10px] text-slate-500">พิมพ์ฉลาก QR ต่อชิ้น</span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <input
                    type="text"
                    disabled={pending}
                    placeholder="รหัสชิ้น เช่น SC-001, SC-002..."
                    value={newUnitCode}
                    onChange={(e) => setNewUnitCode(e.target.value)}
                    className="flex-1 w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm font-mono font-bold outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                  />
                  <input
                    type="text"
                    disabled={pending}
                    placeholder="หมายเหตุชิ้น (ถ้ามี)..."
                    value={newUnitNotes}
                    onChange={(e) => setNewUnitNotes(e.target.value)}
                    className="flex-1 w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm outline-hidden focus:border-[var(--theme-main,#8b5cf6)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddUnitCode}
                    disabled={pending || !newUnitCode.trim()}
                    className="w-full sm:w-auto min-h-[44px] px-4 bg-[var(--theme-main,#8b5cf6)] hover:bg-[var(--theme-hover,#7c3aed)] text-[var(--theme-on-main,#ffffff)] disabled:opacity-50 rounded-xl text-sm font-bold shadow-xs transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>+ เพิ่มชิ้น</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pinned Reachable Footer */}
          <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 bg-white flex items-center sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={requestClose}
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
              <span>{pending ? 'กำลังบันทึก...' : editingItem ? 'บันทึกการแก้ไข' : 'สร้างรายการพัสดุ'}</span>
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
