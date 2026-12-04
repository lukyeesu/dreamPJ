import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Images,
  Loader2,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { processImageUrl, getFileId } from '../../utils/formatters';
import {
  uploadChecklistPhotoToDrive,
  deleteChecklistDrivePhotoSilently
} from '../../services/checklistService';

function normalizeUploadedEntries(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .map((entry) => {
      if (typeof entry === 'string' && entry.trim()) {
        return { url: '', fileId: entry.trim() };
      }
      if (entry && typeof entry === 'object' && entry.fileId) {
        return {
          url: typeof entry.url === 'string' ? entry.url : '',
          fileId: String(entry.fileId).trim()
        };
      }
      return null;
    })
    .filter(Boolean);
}

/**
 * ChecklistPhotoPickerModal (z-[115])
 * Allows attaching photos to any checklist parent or sub-item:
 *  1) Select directly from linked Project Reference Album (0 re-upload, 0 deletion of project files)
 *  2) Upload new photo from device / camera directly into Google Drive checklist folder (Zero-Base64)
 */
export default function ChecklistPhotoPickerModal({
  isOpen,
  onClose,
  itemTitle = '',
  projectAlbumImages = [],
  currentImageUrls = [],
  uploadedDriveIds = [],
  checklistDriveFolderId = '',
  driveUploadUrl = '',
  onChangePhotos,
  showToast
}) {
  const albumList = useMemo(() => {
    const seen = new Set();
    return (Array.isArray(projectAlbumImages) ? projectAlbumImages : []).filter((u) => {
      const clean = typeof u === 'string' ? u.trim() : '';
      if (!clean || seen.has(clean)) return false;
      seen.add(clean);
      return true;
    });
  }, [projectAlbumImages]);

  const [activeTab, setActiveTab] = useState(() => (albumList.length > 0 ? 'album' : 'upload'));
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(albumList.length > 0 ? 'album' : 'upload');
      setIsDragOver(false);
      dragDepthRef.current = 0;
    }
  }, [isOpen, albumList.length]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!isUploading) onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isUploading, onClose]);

  if (!isOpen) return null;

  const selectedUrls = Array.isArray(currentImageUrls) ? currentImageUrls.filter(Boolean) : [];
  const normalizedUploaded = normalizeUploadedEntries(uploadedDriveIds);
  const albumSet = new Set(albumList);

  const toggleAlbumUrl = (url) => {
    const exists = selectedUrls.includes(url);
    const nextUrls = exists
      ? selectedUrls.filter((u) => u !== url)
      : [...selectedUrls, url];
    onChangePhotos?.(nextUrls, normalizedUploaded);
  };

  const handleRemoveAttachedUrl = (url) => {
    const nextUrls = selectedUrls.filter((u) => u !== url);
    let nextUploaded = normalizedUploaded;

    // Only clean up Drive file if it was uploaded inside Checklist AND is NOT part of the project album
    if (!albumSet.has(url)) {
      const urlFileId = getFileId(url);
      const matched = normalizedUploaded.find(
        (entry) =>
          (entry.url && entry.url === url) ||
          (urlFileId && entry.fileId === urlFileId)
      );
      if (matched?.fileId) {
        deleteChecklistDrivePhotoSilently(matched.fileId, driveUploadUrl);
        nextUploaded = normalizedUploaded.filter((entry) => entry.fileId !== matched.fileId);
      }
    }

    onChangePhotos?.(nextUrls, nextUploaded);
  };

  const uploadFiles = async (rawFiles) => {
    if (isUploading) return;
    const files = Array.from(rawFiles || []).filter(
      (f) => f && (!f.type || f.type.startsWith('image/'))
    );
    if (files.length === 0) {
      if (rawFiles && rawFiles.length > 0) {
        showToast?.('กรุณาเลือกหรือลากไฟล์รูปภาพ (JPG, PNG, WebP)', 'error');
      }
      return;
    }

    setActiveTab('upload');
    setIsUploading(true);
    let nextUrls = [...selectedUrls];
    let nextUploaded = [...normalizedUploaded];
    let uploadedCount = 0;

    try {
      for (const file of files) {
        const res = await uploadChecklistPhotoToDrive(
          file,
          checklistDriveFolderId,
          driveUploadUrl
        );
        if (res?.url) {
          if (!nextUrls.includes(res.url)) {
            nextUrls = [...nextUrls, res.url];
          }
          if (res.fileId) {
            nextUploaded = [
              ...nextUploaded.filter((entry) => entry.fileId !== res.fileId),
              { url: res.url, fileId: res.fileId }
            ];
          }
          uploadedCount += 1;
        }
      }

      if (uploadedCount > 0) {
        onChangePhotos?.(nextUrls, nextUploaded);
        showToast?.(
          uploadedCount === 1
            ? 'อัปโหลดรูปภาพเรียบร้อยแล้ว'
            : `อัปโหลดรูปภาพ ${uploadedCount} รูปเรียบร้อยแล้ว`,
          'success'
        );
      }
    } catch (err) {
      showToast?.(err?.message || 'อัปโหลดรูปภาพไม่สำเร็จ กรุณาลองใหม่', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await uploadFiles(files);
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isUploading) return;
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isUploading && !isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (isUploading) return;
    const droppedFiles = e.dataTransfer?.files;
    if (droppedFiles && droppedFiles.length > 0) {
      await uploadFiles(droppedFiles);
    }
  };

  const handlePaste = async (e) => {
    if (isUploading) return;
    const items = Array.from(e.clipboardData?.items || []);
    const pastedImages = items
      .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (pastedImages.length > 0) {
      e.preventDefault();
      await uploadFiles(pastedImages);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[115] bg-slate-900/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="เลือกรูปภาพประกอบรายการ"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      <div className="bg-white w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-violet-600 shrink-0" />
              <span>แนบรูปภาพอ้างอิง</span>
            </h3>
            {itemTitle && (
              <p className="text-xs text-slate-500 truncate mt-0.5">{itemTitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => !isUploading && onClose?.()}
            disabled={isUploading}
            className="w-9 h-9 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            aria-label="ปิดหน้าต่างเลือกรูปภาพ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-5 pt-3.5 pb-2 shrink-0">
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('album')}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'album'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Images className="w-3.5 h-3.5 shrink-0" />
              <span>อัลบั้มโปรเจกต์</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 tabular-nums">
                {albumList.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>อัปโหลดรูปใหม่</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {activeTab === 'album' ? (
            albumList.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  แตะเลือกรูปจากอัลบั้มโปรเจกต์ได้ทันที ระบบเชื่อมลิงก์โดยไม่กระทบไฟล์ต้นฉบับของโปรเจกต์
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {albumList.map((url, idx) => {
                    const isSelected = selectedUrls.includes(url);
                    return (
                      <button
                        key={`${url}-${idx}`}
                        type="button"
                        onClick={() => toggleAlbumUrl(url)}
                        className={`relative aspect-square rounded-2xl overflow-hidden border-2 transition-all cursor-pointer group ${
                          isSelected
                            ? 'border-violet-600 ring-2 ring-violet-500/25'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <img
                          src={processImageUrl(url)}
                          alt={`รูปโปรเจกต์ ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div
                          className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                            isSelected
                              ? 'bg-violet-600 text-white shadow-sm'
                              : 'bg-white/85 text-transparent border border-slate-300 group-hover:border-slate-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center space-y-2.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Images className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">ยังไม่มีรูปภาพในอัลบั้มโปรเจกต์</p>
                <p className="text-xs text-slate-500">
                  สามารถสลับไปแท็บ &ldquo;อัปโหลดรูปใหม่&rdquo; เพื่อถ่ายรูปหรือเลือกรูปจากเครื่องได้
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>ไปหน้าอัปโหลดรูปใหม่</span>
                </button>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                multiple
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className={`w-full py-9 px-4 rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                  isDragOver
                    ? 'border-violet-500 bg-violet-50/80 ring-4 ring-violet-500/15 scale-[1.01]'
                    : 'border-slate-300 hover:border-violet-400 hover:bg-violet-50/40'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center">
                  {isUploading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : isDragOver ? (
                    <Upload className="w-6 h-6" />
                  ) : (
                    <Camera className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    {isUploading
                      ? 'กำลังย่อขนาดและอัปโหลดรูปภาพ...'
                      : isDragOver
                        ? 'ปล่อยรูปภาพที่นี่เพื่ออัปโหลด'
                        : 'ลากรูปมาวาง หรือแตะเพื่อเลือกรูปจากเครื่อง'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    รองรับไฟล์ JPG, PNG, WebP (บีบอัดขนาดอัตโนมัติโดยคงความคมชัด) หรือวางด้วย Ctrl+V
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Attached Preview Strip + Footer */}
        <div className="px-4 py-3 sm:px-6 sm:py-3.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5 border-t border-slate-100 bg-white space-y-3 shrink-0">
          {selectedUrls.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">
                  รูปที่แนบไว้ ({selectedUrls.length})
                </span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {selectedUrls.map((url, idx) => (
                  <div
                    key={`attached-${url}-${idx}`}
                    className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0 group"
                  >
                    <img
                      src={processImageUrl(url)}
                      alt={`รูปที่แนบ ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachedUrl(url)}
                      disabled={isUploading}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      title="ลบรูปนี้ออกจากรายการ"
                      aria-label="ลบรูปนี้ออกจากรายการ"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => !isUploading && onClose?.()}
              disabled={isUploading}
              className="w-full sm:w-auto h-11 px-6 rounded-xl theme-logo-bg border border-transparent text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center shadow-xs hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              เสร็จสิ้น
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
