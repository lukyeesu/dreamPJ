import { z } from 'zod';

/**
 * Auth & Profile Form Schemas
 */
export const loginFormSchema = z.object({
  username: z.string().trim().min(1, 'กรุณากรอกชื่อผู้ใช้'),
  password: z.string().min(1, 'กรุณากรอกรหัสผ่าน')
});

export const resetPasswordFormSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร')
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'รหัสผ่านต้องมีทั้งตัวอักษรและตัวเลข'),
    confirmPassword: z.string().min(1, 'กรุณายืนยันรหัสผ่าน')
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน',
    path: ['confirmPassword']
  });

export const userProfileFormSchema = z.object({
  name: z.string().trim().min(1, 'กรุณากรอกชื่อ-นามสกุล'),
  nickname: z.string().trim().optional().default(''),
  email: z.string().trim().email('รูปแบบอีเมลไม่ถูกต้อง').optional().or(z.literal('')).default(''),
  phone: z.string().trim().optional().default(''),
  birth_date: z.string().optional().default(''),
  address: z.string().trim().optional().default(''),
  emergency_contact: z.string().trim().optional().default('')
});

/**
 * Settings Custom Role Form Schema
 */
export const customRoleFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'รหัสบทบาทต้องมีอย่างน้อย 2 ตัวอักษร')
    .regex(/^[a-zA-Z0-9_-]+$/, 'ใช้ได้เฉพาะภาษาอังกฤษ ตัวเลข - หรือ _'),
  label: z.string().trim().min(1, 'กรุณากรอกชื่อตำแหน่งที่แสดง'),
  code: z.string().trim().max(4, 'รหัสตัวเลขไม่เกิน 4 หลัก').optional().default('51'),
  description: z.string().trim().max(200).optional().default('')
});

/**
 * Finance Quick Transaction Form Schema
 */
export const financeTxItemSchema = z.object({
  id: z.any().optional(),
  detail: z.string().trim().min(1, 'กรุณาระบุรายละเอียดรายการ'),
  quantity: z.coerce.number().positive('จำนวนต้องมากกว่า 0').default(1),
  price: z.coerce.number().min(0, 'ราคาต้องไม่ติดลบ').default(0)
});

export const financeTxFormSchema = z.object({
  type: z.enum(['income', 'expense']).default('expense'),
  dateTime: z.string().trim().min(1, 'กรุณาเลือกวันเวลา'),
  projectId: z.string().optional().default(''),
  category: z.string().trim().optional().default(''),
  customer: z.string().trim().optional().default(''),
  note: z.string().trim().optional().default(''),
  items: z.array(financeTxItemSchema).min(1, 'กรุณาเพิ่มอย่างน้อย 1 รายการ')
});

/**
 * Inventory Modal Form Schemas
 */
export const categoryFormSchema = z.object({
  name: z.string().trim().min(1, 'กรุณากรอกชื่อหมวดหมู่พัสดุ').max(80),
  type: z.enum(['consumable', 'reusable', 'asset']).default('consumable')
});

export const assetUnitFormSchema = z.object({
  item_id: z.string().trim().min(1, 'กรุณาเลือกชนิดเครื่องมือ'),
  unit_code: z.string().trim().min(1, 'กรุณากรอกรหัสชิ้นอุปกรณ์ (เช่น SC-001)').max(60),
  notes: z.string().trim().max(300).optional().default('')
});

export const recipientFormSchema = z.object({
  name: z.string().trim().min(1, 'กรุณากรอกชื่อผู้รับ / ทีม').max(120),
  recipientType: z.enum(['casual_helper', 'staff', 'team', 'individual']).default('casual_helper'),
  contactInfo: z.string().trim().max(200).optional().default(''),
  primaryReceiverName: z.string().trim().max(120).optional().default(''),
  memberNames: z.string().trim().max(400).optional().default('')
});

export const stockAdjustFormSchema = z.object({
  itemId: z.string().trim().min(1, 'กรุณาเลือกพัสดุ'),
  mode: z.enum(['add', 'subtract', 'set']).default('add'),
  quantity: z.coerce.number().min(0, 'จำนวนต้องไม่ติดลบ'),
  reason: z.string().trim().min(1, 'กรุณาระบุเหตุผลการปรับสต็อก').max(250)
});
