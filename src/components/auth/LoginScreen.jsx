import React, { useState, useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Clipboard, User, Lock, Eye, EyeOff, Loader2, LogIn, AlertCircle } from 'lucide-react';
import { processImageUrl } from '../../utils/formatters';
import { loginFormSchema } from '../../schemas/miscFormsSchema';

export const LoginScreen = ({ onLogin, isLoading, loginError, shopInfo }) => {
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const usernameId = useId();
  const usernameErrorId = useId();
  const passwordId = useId();
  const passwordErrorId = useId();
  const rememberId = useId();

  const {
    register,
    handleSubmit,
    formState: { errors }
  } = useForm({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      username: '',
      password: ''
    }
  });

  const onValidSubmit = (data) => {
    onLogin(data.username, data.password, rememberMe);
  };

  return (
    <div className="fixed inset-0 z-[200] bg-slate-50 overflow-y-auto flex min-h-dvh items-center justify-center p-4 py-8">
      <div className="my-auto bg-white w-full max-w-md p-6 sm:p-8 rounded-3xl sm:rounded-[2.5rem] shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-500">
        <div className="flex flex-col items-center mb-8">
          {/* Logo Display Logic */}
          <div className={`w-20 h-20 rounded-3xl flex items-center justify-center shadow-lg shadow-indigo-200 mb-4 rotate-3 hover:rotate-6 transition-transform overflow-hidden relative ${shopInfo?.logo ? 'bg-transparent' : 'bg-indigo-600'}`}>
            {shopInfo?.logo ? (
              <img
                src={processImageUrl(shopInfo.logo)}
                alt={shopInfo?.shopName || 'App Logo'}
                width="80"
                height="80"
                fetchPriority="high"
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.target.style.display = 'none';
                  if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                  e.target.parentElement.classList.add('bg-indigo-600');
                }}
              />
            ) : null}
            <div className={`w-full h-full flex items-center justify-center ${shopInfo?.logo ? 'hidden' : 'flex'}`}>
              <Clipboard className="w-10 h-10 text-white" aria-hidden="true" />
            </div>
          </div>

          <h1 className="text-3xl font-black text-[var(--theme-ink)] tracking-tight text-center leading-[1.2]">
            {shopInfo?.shopName || 'ProjectPlan'}
          </h1>
          <p className="text-slate-500 text-sm mt-2 font-medium">เข้าสู่ระบบเพื่อจัดการแผนงาน</p>
        </div>

        <form onSubmit={handleSubmit(onValidSubmit)} noValidate className="space-y-5">
          <div>
            <label htmlFor={usernameId} className="block text-sm font-bold text-slate-700 mb-2 ml-1">
              ชื่อผู้ใช้งาน
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" aria-hidden="true" />
              <input
                id={usernameId}
                type="text"
                autoComplete="username"
                aria-required="true"
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? usernameErrorId : undefined}
                disabled={isLoading}
                {...register('username')}
                className={`w-full pl-12 pr-4 py-3 bg-slate-50 border rounded-xl focus:outline-none focus:ring-2 transition-all font-medium disabled:opacity-50 ${
                  errors.username
                    ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                    : 'border-slate-200 focus:ring-indigo-500/20 focus:border-indigo-500'
                }`}
                placeholder="กรอกชื่อผู้ใช้งาน"
              />
            </div>
            {errors.username && (
              <p id={usernameErrorId} role="alert" className="text-rose-600 text-xs font-bold mt-1.5 ml-1 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.username.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={passwordId} className="block text-sm font-bold text-slate-700 mb-2 ml-1">
              รหัสผ่าน
            </label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 pointer-events-none" aria-hidden="true" />
              <input
                id={passwordId}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                aria-required="true"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? passwordErrorId : undefined}
                disabled={isLoading}
                {...register('password')}
                className={`w-full pl-12 pr-13 py-3 bg-slate-50 border rounded-xl focus:outline-none focus:ring-2 transition-all font-medium disabled:opacity-50 ${
                  errors.password
                    ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                    : 'border-slate-200 focus:ring-indigo-500/20 focus:border-indigo-500'
                }`}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                aria-pressed={showPassword}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-11 min-h-11 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-5 h-5" aria-hidden="true" /> : <Eye className="w-5 h-5" aria-hidden="true" />}
              </button>
            </div>
            {errors.password && (
              <p id={passwordErrorId} role="alert" className="text-rose-600 text-xs font-bold mt-1.5 ml-1 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.password.message}
              </p>
            )}
          </div>

          <div className="flex items-center min-h-11 ml-1">
            <label htmlFor={rememberId} className="inline-flex items-center gap-2.5 min-h-11 py-2 pr-2 text-sm font-bold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                id={rememberId}
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>จดจำการเข้าสู่ระบบ</span>
            </label>
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700 hover:-translate-y-0.5 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  กำลังตรวจสอบ...
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" aria-hidden="true" />
                  เข้าสู่ระบบ
                </>
              )}
            </button>

            {loginError && (
              <div role="alert" className="bg-rose-50 text-rose-600 text-xs font-bold p-3 rounded-xl border border-rose-100 flex items-center gap-2 animate-in slide-in-from-top-1 fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{loginError}</span>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default LoginScreen;
