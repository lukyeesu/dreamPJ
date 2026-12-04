/**
 * Sanitizes technical / database / infrastructure error messages before rendering
 * them in user-facing Toasts, alerts, or banners (Strict Clean Production UI).
 */
const TECHNICAL_PATTERN =
  /(supabase|pgrst|postgres|postgrest|sql|\.sql\b|jwt|rls|row-level security|column\s+"|relation\s+"|schema\s+"|syntax error|duplicate key|foreign key|violates|fetch failed|failed to fetch|networkerror|typeerror|referenceerror|cannot read propert|undefined is not|indexeddb|dexie|\.env|vite_|rpc\b|function\s+public\.)/i;

export function sanitizeUserError(err, fallback = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง') {
  const raw = typeof err === 'string' ? err : err?.message;
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (TECHNICAL_PATTERN.test(trimmed)) {
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('[Flower2U sanitized error]', trimmed);
    }
    return fallback;
  }

  return trimmed;
}

export default sanitizeUserError;
