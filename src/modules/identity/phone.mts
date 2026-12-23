/** Return national digits, or null for invalid input. Callers decide if omission is allowed. */
export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const formatted = value.trim();
  if (formatted.length > 30) return null;
  const digits = formatted.replace(/[ ()-]/g, '');
  return /^\d{10}$/.test(digits) ? digits : null;
}
