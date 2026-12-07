import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Box,
  Cake,
  Check,
  ExternalLink,
  FolderKanban,
  Gift,
  LayoutTemplate,
  Loader2,
  Sparkles,
  StickyNote,
  Tag
} from 'lucide-react';
import ModalShell from '../common/ModalShell';
import DbCombobox from '../common/DbCombobox';
import Studio3DIcon from '../common/Studio3DIcon';
import { createInitialStudio3DScene } from '../../services/studio3dService';

const STARTER_TEMPLATES = [
  {
    id: 'blank_studio',
    title: 'ฉากสตูดิโอเปล่า',
    description: 'พื้นพรม + ไฟ 2 ดวง เริ่มจัดเอง',
    icon: Box
  },
  {
    id: 'midnight_backdrop',
    title: 'บูธ Backdrop + สแตนดี้',
    description: 'ฉากหลัง สแตนดี้ ซุ้มโค้ง และดอกไม้',
    icon: LayoutTemplate
  },
  {
    id: 'money_cake_giftbox',
    title: 'เค้กเงินกล่องอะคริลิก',
    description: 'เค้กเงิน 2 ชั้น + กล่องใสและป้ายปัก',
    icon: Gift
  },
  {
    id: 'combo_giant_cake_booth',
    title: 'บูธ Backdrop + เค้กเงินยักษ์',
    description: 'ฉากหลัง 4 ม. คู่เค้กเงิน 6 ชั้น',
    icon: Cake
  }
];

const QUICK_TAGS = ['Backdrop', 'เค้กเงิน', 'สแตนดี้', 'ซุ้มดอกไม้', 'กล่องของขวัญ'];

export default function CreateStudio3DModal({
  isOpen,
  onClose,
  allProjects = [],
  initialProjectId = '',
  userDisplayLabel = '',
  showToast,
  onCreatedAndOpen
}) {
  const formId = useId();
  const titleInputId = useId();
  const projectSelectId = useId();
  const customTagInputId = useId();
  const notesInputId = useId();

  const titleInputRef = useRef(null);
  const lastAutoFilledTitleRef = useRef('');

  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [projectId, setProjectId] = useState('');
  const [projectSearchText, setProjectSearchText] = useState('');
  const [selectedProjectName, setSelectedProjectName] = useState('');
  const [templateId, setTemplateId] = useState('blank_studio');
  const [selectedTags, setSelectedTags] = useState([]);
  const [customTagsInput, setCustomTagsInput] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const projectsById = useMemo(() => {
    const map = new Map();
    for (const proj of allProjects) {
      if (proj?.id) map.set(String(proj.id), proj);
    }
    return map;
  }, [allProjects]);

  const projectsByIdRef = useRef(projectsById);
  projectsByIdRef.current = projectsById;

  const projectOptions = useMemo(
    () =>
      allProjects
        .filter((p) => p?.id)
        .map((p) => ({
          id: String(p.id),
          value: String(p.id),
          label: p.name ? String(p.name) : String(p.id),
          badge: String(p.id),
          sublabel: [
            p.artist ? `ศิลปิน: ${p.artist}` : '',
            p.customer ? `ลูกค้า: ${p.customer}` : ''
          ]
            .filter(Boolean)
            .join(' • '),
          keywords: `${p.id} ${p.name || ''} ${p.artist || ''} ${p.customer || ''}`,
          raw: p
        })),
    [allProjects]
  );

  useEffect(() => {
    if (!isOpen) return;
    const cleanInitialProjectId = initialProjectId ? String(initialProjectId).trim() : '';
    const matched = cleanInitialProjectId ? projectsByIdRef.current.get(cleanInitialProjectId) : null;
    const initialName = String(matched?.name || '').trim();
    setTitle('');
    setTitleError('');
    setProjectId(cleanInitialProjectId);
    setSelectedProjectName(initialName);
    setProjectSearchText(cleanInitialProjectId ? initialName || cleanInitialProjectId : '');
    setTemplateId('blank_studio');
    setSelectedTags([]);
    setCustomTagsInput('');
    setNotes('');
    setIsSubmitting(false);
    lastAutoFilledTitleRef.current = '';
  }, [isOpen, initialProjectId]);

  const handleClose = () => {
    if (isSubmitting) return;
    onClose?.();
  };

  const handleToggleTag = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setTitleError('กรุณาระบุชื่องาน 3 มิติ');
      titleInputRef.current?.focus();
      return;
    }

    const customTags = customTagsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const combinedTags = Array.from(new Set([...selectedTags, ...customTags]));
    const cleanNotes = notes.trim();
    const cleanProjectId = projectId ? String(projectId).trim() : null;
    const matchedProject = cleanProjectId ? projectsById.get(cleanProjectId) : null;

    setTitleError('');
    setIsSubmitting(true);
    try {
      const res = await createInitialStudio3DScene({
        title: cleanTitle,
        projectId: cleanProjectId,
        templateId,
        tags: combinedTags,
        notes: cleanNotes,
        userLabel: userDisplayLabel
      });

      onCreatedAndOpen?.({
        createdScene: res?.scene || null,
        title: cleanTitle,
        projectId: cleanProjectId,
        projectName: selectedProjectName || matchedProject?.name || '',
        templateId,
        notes: cleanNotes
      });
    } catch (err) {
      showToast?.(
        err?.message || 'ไม่สามารถสร้างแบบงาน 3 มิติได้ กรุณาลองใหม่อีกครั้ง',
        'error'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = (
    <div className="grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2 sm:gap-2.5">
      <button
        type="button"
        onClick={handleClose}
        disabled={isSubmitting}
        className="h-11 px-4 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-bold whitespace-nowrap transition-colors disabled:opacity-50 cursor-pointer"
      >
        ยกเลิก
      </button>
      <button
        type="submit"
        form={formId}
        disabled={isSubmitting}
        className="h-11 px-3.5 sm:px-5 rounded-xl bg-[var(--theme-main,#6366f1)] hover:bg-[var(--theme-hover,#4f46e5)] text-[var(--theme-on-main,#ffffff)] text-sm font-bold whitespace-nowrap min-w-0 inline-flex items-center justify-center gap-2 shadow-sm transition-colors active:scale-[0.98] disabled:opacity-65 cursor-pointer"
      >
        {isSubmitting ? (
          <>
            <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin shrink-0" />
            <span>กำลังสร้าง...</span>
          </>
        ) : (
          <>
            <Studio3DIcon aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="truncate sm:hidden">สร้างและเปิด 3D</span>
            <span className="hidden sm:inline">สร้างและเปิดหน้า Studio 3D</span>
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 shrink-0 opacity-90" />
          </>
        )}
      </button>
    </div>
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdrop={!isSubmitting}
      title="สร้างแบบงาน 3 มิติใหม่"
      subtitle="ระบุรายละเอียดเบื้องต้นแล้วเปิดหน้า Studio 3D เพื่อเริ่มจัดฉากได้ทันที"
      size="max-w-xl"
      footer={footer}
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* 1. Scene Title */}
        <div className="space-y-1.5">
          <label
            htmlFor={titleInputId}
            className="text-xs font-extrabold text-slate-700 flex items-center gap-1"
          >
            <span>ชื่องาน 3 มิติ</span>
            <span className="text-rose-500" aria-hidden="true">
              *
            </span>
          </label>
          <input
            ref={titleInputRef}
            id={titleInputId}
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError('');
            }}
            data-autofocus="true"
            autoFocus
            disabled={isSubmitting}
            placeholder="เช่น บูธ Backdrop วันเกิดโทนแดง-ทอง หรือ เค้กเงิน 3 ชั้น"
            aria-invalid={Boolean(titleError)}
            aria-describedby={titleError ? `${titleInputId}-error` : undefined}
            className={`w-full h-11 px-3.5 rounded-xl bg-white border text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors disabled:opacity-60 ${
              titleError
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                : 'border-slate-200 focus:border-violet-500 focus:ring-violet-500/25'
            }`}
          />
          {titleError && (
            <p
              id={`${titleInputId}-error`}
              role="alert"
              className="text-xs font-bold text-rose-600"
            >
              {titleError}
            </p>
          )}
        </div>

        {/* 2. Optional Project Link */}
        <div className="space-y-1.5">
          <label
            htmlFor={projectSelectId}
            className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"
          >
            <FolderKanban aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
            <span>ผูกกับโปรเจกต์งาน (ไม่บังคับ)</span>
            {projectId && (
              <span className="ml-auto px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200 text-[11px] font-bold font-mono">
                {projectId}
              </span>
            )}
          </label>
          <DbCombobox
            id={projectSelectId}
            dbTable="projects"
            options={projectOptions}
            value={projectSearchText}
            leftIcon={FolderKanban}
            disabled={isSubmitting}
            placeholder="ค้นหารหัสงาน ชื่อโปรเจกต์ หรือศิลปิน... (เว้นว่าง = แบบงานอิสระ)"
            emptyText="ไม่พบโปรเจกต์ที่ค้นหา (เว้นว่างเพื่อสร้างแบบงานอิสระได้)"
            inputClassName="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500 disabled:opacity-60 transition-colors"
            onChange={(val) => {
              const nextText = String(val || '');
              setProjectSearchText(nextText);
              const trimmed = nextText.trim();
              if (!trimmed || (trimmed !== selectedProjectName && trimmed !== projectId)) {
                setProjectId('');
                setSelectedProjectName('');
              }
            }}
            onSelectOption={(opt) => {
              if (!opt) {
                setProjectId('');
                setProjectSearchText('');
                setSelectedProjectName('');
                return;
              }
              const nextId = String(opt.raw?.id || opt.value || '').trim();
              const nextName = String(opt.raw?.name || opt.label || '').trim();
              setProjectId(nextId);
              setSelectedProjectName(nextName);
              setProjectSearchText(nextName || nextId);
              if (nextName) {
                const currentTrimmed = title.trim();
                if (!currentTrimmed || currentTrimmed === lastAutoFilledTitleRef.current) {
                  setTitle(nextName);
                  setTitleError('');
                  lastAutoFilledTitleRef.current = nextName;
                }
              }
            }}
          />
        </div>

        {/* 3. Starter Template (2x2 Grid) */}
        <div className="space-y-1.5">
          <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
            <Sparkles aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
            <span>รูปแบบฉากเริ่มต้น</span>
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
            {STARTER_TEMPLATES.map((tpl) => {
              const Icon = tpl.icon;
              const isSelected = templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={isSubmitting}
                  aria-pressed={isSelected}
                  onClick={() => setTemplateId(tpl.id)}
                  className={`relative text-left p-2.5 sm:p-3 rounded-2xl border transition-all flex items-start gap-2.5 sm:gap-3 cursor-pointer disabled:opacity-60 ${
                    isSelected
                      ? 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20 shadow-2xs'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon aria-hidden="true" className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 pr-5">
                    <p
                      className={`text-xs sm:text-sm font-extrabold leading-snug ${
                        isSelected ? 'text-violet-950' : 'text-slate-800'
                      }`}
                    >
                      {tpl.title}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 mt-0.5 leading-snug">
                      {tpl.description}
                    </p>
                  </div>
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-violet-600 text-white flex items-center justify-center"
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Optional Tags */}
        <div className="space-y-2">
          <label
            htmlFor={customTagInputId}
            className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"
          >
            <Tag aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
            <span>แท็กงาน (ไม่บังคับ)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={isSubmitting}
                  aria-pressed={active}
                  onClick={() => handleToggleTag(tag)}
                  className={`h-8 px-3 rounded-full text-xs font-bold border inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                    active
                      ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  {active && <Check aria-hidden="true" className="w-3 h-3 stroke-[2.5]" />}
                  <span>{tag}</span>
                </button>
              );
            })}
          </div>
          <input
            id={customTagInputId}
            type="text"
            value={customTagsInput}
            onChange={(e) => setCustomTagsInput(e.target.value)}
            disabled={isSubmitting}
            placeholder="เพิ่มแท็กเพิ่มเติม คั่นด้วยเครื่องหมายจุลภาค (เช่น วันเกิด, งานแต่ง)"
            className="w-full h-10 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500 disabled:opacity-60"
          />
        </div>

        {/* 5. Optional Notes */}
        <div className="space-y-1.5">
          <label
            htmlFor={notesInputId}
            className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5"
          >
            <StickyNote aria-hidden="true" className="w-3.5 h-3.5 text-violet-600" />
            <span>หมายเหตุ / โทนสี (ไม่บังคับ)</span>
          </label>
          <textarea
            id={notesInputId}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={isSubmitting}
            placeholder="เช่น โทนสีแดง-ทอง ขนาดหน้างาน 4 เมตร"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500 resize-none disabled:opacity-60"
          />
        </div>
      </form>
    </ModalShell>
  );
}
