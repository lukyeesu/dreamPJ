import React, { useState, useEffect, useRef, useId } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { 
  X, 
  Check, 
  User, 
  Camera, 
  Eye, 
  EyeOff, 
  Phone, 
  Mail, 
  MapPin, 
  Shield, 
  KeyRound, 
  AlertCircle,
  Sparkles,
  CreditCard,
  HeartHandshake,
  Calendar,
  Lock,
  Edit
} from 'lucide-react';
import { saveStaffSync } from '../../services/syncService';
import db from '../../services/db';
import ModernDateTimePicker from '../common/ModernDateTimePicker';
import { processImageUrl } from '../../utils/formatters';
import { useModalCloseGuard } from '../../hooks/useModalCloseGuard';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { sanitizeUserError } from '../../utils/sanitizeUserError';
import { userProfileFormSchema } from '../../schemas/miscFormsSchema';

function compressAvatarImage(file, maxWidth = 800, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => reject(err);
      img.src = event.target.result;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

export default function UserProfileModal({
  isOpen,
  onClose,
  userProfile,
  onUpdateProfile,
  showToast = () => {},
  handleProfileImageUpload = null,
  isUploadingProfile = false
}) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    getValues,
    clearErrors,
    formState: { errors }
  } = useForm({
    resolver: zodResolver(userProfileFormSchema),
    defaultValues: {
      name: '',
      nickname: '',
      username: '',
      phone: '',
      email: '',
      citizen_id: '',
      birth_date: '',
      address: '',
      emergency_contact: '',
      avatar_url: '',
      password: '',
      confirmPassword: ''
    }
  });

  const watchedForm = watch();

  const [staffInfo, setStaffInfo] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLocal, setIsUploadingLocal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const wasOpenRef = useRef(false);
  const loadedUsernameRef = useRef(null);
  const prevProfileImageRef = useRef(userProfile?.image);
  const effectiveUploading = Boolean(isUploadingProfile || isUploadingLocal);

  const resolvedAvatarUrl = processImageUrl(watchedForm.avatar_url || '');
  useEffect(() => {
    setAvatarLoadError(false);
  }, [resolvedAvatarUrl]);

  // Load latest staff data from db.staff only when modal opens (or username changes while open)
  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        loadedUsernameRef.current = null;
        setIsEditing(false);
        setShowPassword(false);
        setShowConfirmPassword(false);
        setValue('password', '');
        setValue('confirmPassword', '');
        clearErrors();
      }
      return;
    }

    if (!userProfile?.username) return;

    const shouldReloadFromDb =
      !wasOpenRef.current || loadedUsernameRef.current !== userProfile.username;

    if (!shouldReloadFromDb) {
      if (userProfile.image !== prevProfileImageRef.current) {
        prevProfileImageRef.current = userProfile.image;
        if (
          userProfile.image !== undefined &&
          !String(userProfile.image || '').startsWith('data:image/')
        ) {
          setValue('avatar_url', userProfile.image);
        }
      }
      return;
    }

    wasOpenRef.current = true;
    loadedUsernameRef.current = userProfile.username;
    prevProfileImageRef.current = userProfile.image;
    setIsEditing(false);
    setShowPassword(false);
    setShowConfirmPassword(false);

    let isMounted = true;
    const fetchStaffData = async () => {
      try {
        const staff = await db.staff.where('username').equalsIgnoreCase(userProfile.username).first();
        if (isMounted) {
          if (staff) {
            setStaffInfo(staff);
            reset({
              name: staff.name || userProfile.name || '',
              nickname: staff.nickname || '',
              username: staff.username || userProfile.username || '',
              phone: staff.phone || userProfile.phone || '',
              email: staff.email || userProfile.email || '',
              citizen_id: staff.citizen_id || '',
              birth_date: staff.birth_date || '',
              address: staff.address || '',
              emergency_contact: staff.emergency_contact || '',
              avatar_url: staff.avatar_url || staff.image || userProfile.image || '',
              password: '',
              confirmPassword: ''
            });
          } else {
            reset({
              name: userProfile.name || '',
              nickname: '',
              username: userProfile.username || '',
              phone: userProfile.phone || '',
              email: userProfile.email || '',
              citizen_id: '',
              birth_date: '',
              address: '',
              emergency_contact: '',
              avatar_url: userProfile.image || '',
              password: '',
              confirmPassword: ''
            });
          }
        }
      } catch (err) {
        console.warn('Could not load staff for profile modal:', err);
      }
    };

    fetchStaffData();
    return () => { isMounted = false; };
  }, [isOpen, userProfile, reset, setValue, clearErrors]);

  const titleId = useId();
  const fieldId = useId();
  const dialogRef = useRef(null);

  const {
    requestClose,
    isConfirmOpen,
    closeConfirmDialog,
  } = useModalCloseGuard({
    isOpen,
    onClose,
    shouldConfirm: isEditing,
    watch: isOpen ? watchedForm : null,
    disabled: isSaving || effectiveUploading,
    listenEscape: true,
  });

  useFocusTrap(dialogRef, Boolean(isOpen && !isConfirmOpen));

  if (!isOpen) return null;

  const staffCode = staffInfo?.id || staffInfo?.staff_code || userProfile?.id || userProfile?.staff_code || '2611001';
  const roleName = staffInfo?.role || userProfile?.role || 'technician';
  const roleLabel = staffInfo?.role_label || (
    roleName === 'admin' ? 'ผู้ดูแลระบบ' :
    roleName === 'technician' ? 'ช่างจัดดอกไม้' :
    roleName === 'driver' ? 'พนักงานจัดส่ง' : 'ฝ่ายบัญชีและการเงิน'
  );

  const getSafePreviousAvatar = (currentVal) => {
    const candidates = [currentVal, staffInfo?.avatar_url, staffInfo?.image, userProfile?.image];
    const valid = candidates.find((u) => typeof u === 'string' && !u.trim().startsWith('data:image/'));
    return valid || '';
  };

  const handleAvatarFileSelection = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type || !file.type.startsWith('image/')) {
      showToast('กรุณาเลือกไฟล์รูปภาพเท่านั้น', 'error');
      return;
    }

    const previousAvatar = getSafePreviousAvatar(getValues('avatar_url'));
    setIsUploadingLocal(true);
    try {
      const compressedDataUrl = await compressAvatarImage(file, 800, 0.82);
      setValue('avatar_url', compressedDataUrl);

      if (!handleProfileImageUpload) {
        setValue('avatar_url', previousAvatar);
        showToast('ไม่สามารถอัปโหลดรูปโปรไฟล์ได้ในขณะนี้', 'error');
        return;
      }

      const uploadedUrl = await handleProfileImageUpload(file);
      if (uploadedUrl && typeof uploadedUrl === 'string' && !uploadedUrl.startsWith('data:image/')) {
        setValue('avatar_url', uploadedUrl);
      } else {
        setValue('avatar_url', previousAvatar);
      }
    } catch (uploadErr) {
      console.error('Avatar upload error:', uploadErr);
      setValue('avatar_url', previousAvatar);
      showToast(sanitizeUserError(uploadErr, 'อัปโหลดรูปโปรไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'), 'error');
    } finally {
      setIsUploadingLocal(false);
    }
  };

  const onValidSubmit = async (validatedData) => {
    if (effectiveUploading) {
      showToast('กำลังอัปโหลดรูปโปรไฟล์ กรุณารอสักครู่...', 'error');
      return;
    }

    const allValues = getValues();
    const cleanAvatarUrl = (allValues.avatar_url || '').trim();
    if (cleanAvatarUrl.startsWith('data:image/')) {
      const fallbackAvatar = getSafePreviousAvatar('');
      setValue('avatar_url', fallbackAvatar);
      showToast('อัปโหลดรูปโปรไฟล์ยังไม่สำเร็จ กรุณาเลือกและอัปโหลดรูปใหม่อีกครั้ง', 'error');
      return;
    }

    const rawPassword = allValues.password || '';
    const rawConfirmPassword = allValues.confirmPassword || '';
    const trimmedPassword = rawPassword.trim();
    if (rawPassword || rawConfirmPassword) {
      if (trimmedPassword.length < 6) {
        showToast('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร', 'error');
        return;
      }
      if (rawPassword !== rawConfirmPassword) {
        showToast('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน กรุณาตรวจสอบอีกครั้ง', 'error');
        return;
      }
    }

    setIsSaving(true);
    try {
      const payload = {
        id: staffCode,
        username: allValues.username || userProfile.username,
        ...(trimmedPassword.length > 0 ? { password: trimmedPassword } : {}),
        name: validatedData.name,
        nickname: validatedData.nickname || '',
        role: roleName,
        phone: validatedData.phone || '',
        email: validatedData.email || '',
        citizen_id: (allValues.citizen_id || '').trim(),
        birth_date: validatedData.birth_date || null,
        address: validatedData.address || '',
        emergency_contact: validatedData.emergency_contact || '',
        avatar_url: cleanAvatarUrl,
        image: cleanAvatarUrl,
        is_active: staffInfo?.is_active !== undefined ? staffInfo.is_active : true
      };

      await saveStaffSync(payload);

      // Update local storage and app state
      const updatedProfile = {
        ...userProfile,
        id: staffCode,
        staff_code: staffCode,
        name: payload.name,
        nickname: payload.nickname,
        phone: payload.phone,
        email: payload.email,
        citizen_id: payload.citizen_id,
        birth_date: payload.birth_date,
        address: payload.address,
        emergency_contact: payload.emergency_contact,
        image: payload.avatar_url || payload.image,
        avatar_url: payload.avatar_url || payload.image,
        role: roleName,
        role_label: roleLabel
      };

      localStorage.setItem('nexus_profile', JSON.stringify(updatedProfile));
      if (onUpdateProfile) onUpdateProfile(updatedProfile);

      showToast('บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว', 'success');
      onClose();
    } catch (err) {
      console.error('Error saving profile:', err);
      showToast(sanitizeUserError(err, 'เกิดข้อผิดพลาดในการบันทึกโปรไฟล์'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
    {closeConfirmDialog}
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-md backdrop-animate-in"
      />

      {/* Modal Dialog */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bg-white w-full max-w-2xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[92dvh] relative z-10 modal-animate-in"
      >
        
        {/* Sticky Header */}
        <div className="px-5 py-4 sm:px-8 sm:py-5 border-b border-slate-100 bg-white sticky top-0 z-20 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 sm:p-3 bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-2xl shadow-md shadow-indigo-200">
              <User className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id={titleId} className="text-base sm:text-lg font-black text-slate-900">
                  โปรไฟล์ของฉัน
                </h2>
                <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-lg">
                  {staffCode}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                ดูและจัดการข้อมูลส่วนตัว ข้อมูลติดต่อ และรหัสผ่านของคุณ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 hover:bg-slate-100 text-slate-500 hover:text-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          >
            <X className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body (Scrollable) */}
        <form
          onSubmit={(e) => {
            if (!isEditing) {
              e.preventDefault();
              return;
            }
            handleSubmit(onValidSubmit)(e);
          }}
          noValidate
          className="flex flex-col flex-1 overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto p-5 sm:p-8 custom-scrollbar overscroll-contain">
            <fieldset
              disabled={!isEditing}
              className="block min-w-0 border-0 p-0 m-0 space-y-6 [&_input:disabled]:bg-slate-100 [&_input:disabled]:text-slate-500 [&_input:disabled]:cursor-not-allowed [&_textarea:disabled]:bg-slate-100 [&_textarea:disabled]:text-slate-500 [&_textarea:disabled]:cursor-not-allowed"
            >
            
            {/* Top Identity Card */}
            <div className="p-4 bg-gradient-to-br from-indigo-50/70 via-slate-50 to-purple-50/40 rounded-2xl border border-indigo-100/70 flex flex-col sm:flex-row items-center gap-4">
              <div className="w-20 h-20 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center shrink-0 overflow-hidden ring-4 ring-white shadow-lg text-2xl relative group">
                {resolvedAvatarUrl && !avatarLoadError ? (
                  <img
                    src={resolvedAvatarUrl}
                    alt={watchedForm.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={() => setAvatarLoadError(true)}
                  />
                ) : (
                  watchedForm.name ? watchedForm.name.charAt(0).toUpperCase() : 'U'
                )}

                {isEditing && (
                  <label className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white" title="คลิกเพื่อเปลี่ยนรูปถ่าย">
                    <Camera className="w-5 h-5 text-white" />
                    <span className="text-xs font-bold mt-0.5">{effectiveUploading ? 'กำลังอัปโหลด...' : 'เปลี่ยนรูป'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={effectiveUploading}
                      className="hidden"
                      onChange={handleAvatarFileSelection}
                    />
                  </label>
                )}
              </div>

              <div className="flex-1 text-center sm:text-left">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                  <h4 className="text-base sm:text-lg font-black text-slate-900">
                    {watchedForm.name || 'พนักงาน'}
                  </h4>
                  {watchedForm.nickname && (
                    <span className="bg-indigo-100 text-indigo-700 text-xs px-2 py-0.5 rounded-lg font-bold w-fit mx-auto sm:mx-0">
                      {watchedForm.nickname}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-1.5 text-xs text-slate-500 font-medium">
                  <span className="font-mono text-indigo-600 font-bold bg-white px-2 py-0.5 rounded border border-indigo-100">
                    ID: {staffCode}
                  </span>
                  <span>•</span>
                  <span>@{watchedForm.username || userProfile.username}</span>
                  <span>•</span>
                  <span className="bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded border border-emerald-100">
                    {roleLabel}
                  </span>
                </div>

                {isEditing && (
                  <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 border border-indigo-200 text-xs font-bold transition shadow-2xs mt-2.5 ${effectiveUploading ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <Camera className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{effectiveUploading ? 'กำลังอัปโหลดรูปโปรไฟล์...' : 'เปลี่ยนรูปถ่ายโปรไฟล์'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={effectiveUploading}
                      className="hidden"
                      onChange={handleAvatarFileSelection}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Row 1: Full Name & Nickname */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor={`${fieldId}-name`} className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อ-นามสกุลจริง *
                </label>
                <input
                  id={`${fieldId}-name`}
                  type="text"
                  aria-required="true"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? `${fieldId}-name-error` : undefined}
                  {...register('name')}
                  placeholder="เช่น อมรรัตน์ สดใส"
                  className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs sm:text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 transition ${
                    errors.name
                      ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                      : 'border-slate-200 focus:ring-indigo-500/20 focus:border-indigo-500'
                  }`}
                />
                {errors.name && (
                  <p id={`${fieldId}-name-error`} role="alert" className="text-rose-600 text-xs font-bold mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor={`${fieldId}-nickname`} className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อเล่น
                </label>
                <input
                  id={`${fieldId}-nickname`}
                  type="text"
                  {...register('nickname')}
                  placeholder="เช่น ออม, ดรีม"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>
            </div>

            {/* Row 2: Citizen ID & Birth Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor={`${fieldId}-citizen-id`} className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                    <span>เลขประจำตัวประชาชน (13 หลัก)</span>
                  </span>
                </label>
                <input
                  id={`${fieldId}-citizen-id`}
                  type="text"
                  maxLength={17}
                  {...register('citizen_id')}
                  placeholder="x-xxxx-xxxxx-xx-x"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                    <span>วันเดือนปีเกิด (พ.ศ.)</span>
                  </span>
                  <span className="text-xs text-slate-500 font-medium">ปฏิทินไทย</span>
                </span>
                <Controller
                  name="birth_date"
                  control={control}
                  render={({ field }) => (
                    <ModernDateTimePicker
                      value={field.value || ''}
                      onChange={(e) => field.onChange(e?.target ? e.target.value : (e || ''))}
                      disabled={!isEditing}
                      placeholder="เลือกวันเดือนปีเกิด"
                      hasTime={false}
                    />
                  )}
                />
              </div>
            </div>

            {/* Row 3: Phone & Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor={`${fieldId}-phone`} className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>เบอร์โทรศัพท์ติดต่อ</span>
                </label>
                <input
                  id={`${fieldId}-phone`}
                  type="tel"
                  autoComplete="tel"
                  {...register('phone')}
                  placeholder="เช่น 081-234-5678"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                />
              </div>

              <div>
                <label htmlFor={`${fieldId}-email`} className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-purple-500" aria-hidden="true" />
                  <span>อีเมล</span>
                </label>
                <input
                  id={`${fieldId}-email`}
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? `${fieldId}-email-error` : undefined}
                  {...register('email')}
                  placeholder="เช่น staff@flower2u.com"
                  className={`w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs sm:text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 transition ${
                    errors.email
                      ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                      : 'border-slate-200 focus:ring-indigo-500/20 focus:border-indigo-500'
                  }`}
                />
                {errors.email && (
                  <p id={`${fieldId}-email-error`} role="alert" className="text-rose-600 text-xs font-bold mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.email.message}
                  </p>
                )}
              </div>
            </div>

            {/* Row 4: Emergency Contact */}
            <div>
              <label htmlFor={`${fieldId}-emergency`} className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <HeartHandshake className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
                <span>ผู้ติดต่อฉุกเฉิน (ชื่อ &amp; เบอร์โทร)</span>
              </label>
              <input
                id={`${fieldId}-emergency`}
                type="text"
                {...register('emergency_contact')}
                placeholder="เช่น คุณแม่ 089-999-9999"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
              />
            </div>

            {/* Row 4: Address */}
            <div>
              <label htmlFor={`${fieldId}-address`} className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                <span>ที่อยู่ปัจจุบัน / ที่อยู่ตามบัตรประชาชน</span>
              </label>
              <textarea
                id={`${fieldId}-address`}
                rows={2}
                {...register('address')}
                placeholder="เช่น 123/45 ถนน... แขวง... เขต... จังหวัด..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
              />
            </div>

            {/* Security / Password Section */}
            <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Lock className="w-4 h-4 text-indigo-600" aria-hidden="true" />
                <span>เปลี่ยนรหัสผ่านบัญชีของคุณ</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor={`${fieldId}-password`} className="block text-xs font-bold text-slate-600 mb-1">
                    รหัสผ่านใหม่
                  </label>
                  <div className="relative">
                    <input
                      id={`${fieldId}-password`}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      {...register('password')}
                      placeholder="เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน (อย่างน้อย 6 ตัวอักษร)"
                      className="w-full pl-3.5 pr-12 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-bold font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'ซ่อนรหัสผ่านใหม่' : 'แสดงรหัสผ่านใหม่'}
                      aria-pressed={showPassword}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-10 min-h-10 flex items-center justify-center text-slate-500 hover:text-indigo-600 transition rounded-lg hover:bg-slate-100 cursor-pointer"
                      title={showPassword ? 'ซ่อนรหัสผ่าน' : 'ดูรหัสผ่าน'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor={`${fieldId}-confirm-password`} className="block text-xs font-bold text-slate-600 mb-1 flex items-center justify-between">
                    <span>ยืนยันรหัสผ่านใหม่</span>
                    {watchedForm.confirmPassword && (
                      watchedForm.password === watchedForm.confirmPassword ? (
                        <span className="text-xs text-emerald-700 font-bold flex items-center gap-0.5">
                          <Check className="w-3 h-3" aria-hidden="true" /> รหัสตรงกัน
                        </span>
                      ) : (
                        <span className="text-xs text-rose-600 font-bold">
                          รหัสไม่ตรงกัน
                        </span>
                      )
                    )}
                  </label>
                  <div className="relative">
                    <input
                      id={`${fieldId}-confirm-password`}
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      {...register('confirmPassword')}
                      placeholder="กรอกรหัสผ่านซ้ำอีกรอบ"
                      className={`w-full pl-3.5 pr-12 py-2.5 bg-white border rounded-xl text-xs sm:text-sm font-bold font-mono focus:outline-none focus:ring-2 transition ${
                        watchedForm.confirmPassword && watchedForm.password !== watchedForm.confirmPassword
                          ? 'border-rose-300 focus:ring-rose-500/20 focus:border-rose-500'
                          : 'border-slate-200 focus:ring-indigo-500/20 focus:border-indigo-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'ซ่อนยืนยันรหัสผ่านใหม่' : 'แสดงยืนยันรหัสผ่านใหม่'}
                      aria-pressed={showConfirmPassword}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-10 min-h-10 flex items-center justify-center text-slate-500 hover:text-indigo-600 transition rounded-lg hover:bg-slate-100 cursor-pointer"
                      title={showConfirmPassword ? 'ซ่อนรหัสผ่าน' : 'ดูรหัสผ่าน'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            </fieldset>

          </div>

          {/* Sticky Footer */}
          <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-t border-slate-100 bg-white flex items-center sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={requestClose}
              className="flex-1 sm:flex-none h-11 px-4 sm:px-5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              {isEditing ? 'ยกเลิก' : 'ปิด'}
            </button>
            {!isEditing ? (
              <button
                key="unlock-edit-btn"
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsEditing(true); }}
                className="flex-1 sm:flex-none h-11 px-4 sm:px-5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Edit className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>แก้ไข</span>
              </button>
            ) : (
              <button
                key="submit-save-btn"
                type="submit"
                disabled={isSaving || effectiveUploading}
                className="flex-1 sm:flex-none h-11 px-4 sm:px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-95 text-white border border-transparent text-sm font-bold whitespace-nowrap shadow-sm inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving || effectiveUploading ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
                ) : (
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                {effectiveUploading ? (
                  <span>กำลังอัปโหลดรูป...</span>
                ) : isSaving ? (
                  <span>กำลังบันทึก...</span>
                ) : (
                  <>
                    <span className="sm:hidden">บันทึก</span>
                    <span className="hidden sm:inline">บันทึกข้อมูลโปรไฟล์</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>

      </div>
    </div>
    </>
  );
}
