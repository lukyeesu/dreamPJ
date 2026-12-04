// App Constants: Themes, Color Presets, Status Types

export const themeColors = {
  violet: { 
    label: 'Violet (ธีมหลัก)', 
    main: '#7c3aed', hover: '#6d28d9', light: '#f5f3ff', textLight: '#7c3aed',
    gradientFrom: '#7c3aed', gradientTo: '#6d28d9',
    shadow: 'rgba(124, 58, 237, 0.30)' 
  },
  rose: { 
    label: 'Rose', 
    main: '#e11d48', hover: '#be123c', light: '#fff1f2', textLight: '#f43f5e',
    gradientFrom: '#e11d48', gradientTo: '#db2777',
    shadow: 'rgba(225, 29, 72, 0.25)' 
  },
  emerald: { 
    label: 'Emerald', 
    main: '#047857', hover: '#065f46', light: '#ecfdf5', textLight: '#047857',
    gradientFrom: '#047857', gradientTo: '#0f766e',
    shadow: 'rgba(4, 120, 87, 0.25)' 
  },
  amber: { 
    label: 'Amber', 
    main: '#b45309', hover: '#92400e', light: '#fffbeb', textLight: '#b45309',
    gradientFrom: '#b45309', gradientTo: '#c2410c',
    shadow: 'rgba(180, 83, 9, 0.25)' 
  },
  slate: { 
    label: 'Slate', 
    main: '#475569', hover: '#334155', light: '#f8fafc', textLight: '#64748b',
    gradientFrom: '#475569', gradientTo: '#0f172a',
    shadow: 'rgba(71, 85, 105, 0.25)' 
  },
  blue: { 
    label: 'Blue', 
    main: '#2563eb', hover: '#1d4ed8', light: '#eff6ff', textLight: '#3b82f6',
    gradientFrom: '#2563eb', gradientTo: '#06b6d4',
    shadow: 'rgba(37, 99, 235, 0.25)' 
  },
  indigo: { 
    label: 'Indigo', 
    main: '#4f46e5', hover: '#4338ca', light: '#eef2ff', textLight: '#6366f1',
    gradientFrom: '#4f46e5', gradientTo: '#7c3aed',
    shadow: 'rgba(79, 70, 229, 0.25)' 
  },
  rainbow: { 
    label: 'Rainbow', 
    main: '#7c3aed', hover: '#6d28d9', light: '#faf5ff', textLight: '#7c3aed',
    gradientFrom: '#ec4899', gradientTo: '#3b82f6',
    shadow: 'rgba(124, 58, 237, 0.25)',
    isRainbow: true
  }
};

export const colorPresets = [
  { name: 'Violet', value: 'bg-violet-50 text-violet-700 border-violet-100', dot: 'bg-violet-500' },
  { name: 'Rose', value: 'bg-rose-50 text-rose-700 border-rose-100', dot: 'bg-rose-500' },
  { name: 'Slate', value: 'bg-slate-50 text-slate-500 border-slate-200', dot: 'bg-slate-400' },
  { name: 'Emerald', value: 'bg-emerald-50 text-emerald-700 border-emerald-100', dot: 'bg-emerald-500' },
  { name: 'Amber', value: 'bg-amber-50 text-amber-700 border-amber-100', dot: 'bg-amber-500' },
  { name: 'Blue', value: 'bg-blue-50 text-blue-700 border-blue-100', dot: 'bg-blue-500' },
  { name: 'Indigo', value: 'bg-indigo-50 text-indigo-700 border-indigo-100', dot: 'bg-indigo-500' },
  { name: 'Orange', value: 'bg-orange-50 text-orange-700 border-orange-100', dot: 'bg-orange-500' },
];

export const systemStatusTypes = [
  { value: 'completed', label: 'งานเสร็จสิ้น', color: 'text-emerald-800 bg-emerald-50' },
  { value: 'active', label: 'กำลังดำเนินการ', color: 'text-blue-700 bg-blue-50' },
  { value: 'pending', label: 'รอดำเนินการ', color: 'text-amber-800 bg-amber-50' },
  { value: 'cancelled', label: 'ยกเลิก/มีปัญหา', color: 'text-rose-700 bg-rose-50' },
  { value: 'declined', label: 'ลูกค้าไม่อนุมัติ', color: 'text-slate-700 bg-slate-100' }
];
