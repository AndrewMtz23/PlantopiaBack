import { normalizePhone } from './phone.mts';

const limits = {
  nombre: [3, 100],
  domicilio: [8, 450],
  ciudad: [2, 120],
  estadoDireccion: [2, 120],
  codigoPostal: [5, 5],
  referenciasDomicilio: [0, 500],
} as const;

type TextField = keyof typeof limits;
type DeliveryAddress = Record<TextField, string> & { telefono: string } &
  ({ latitud: number; longitud: number } | { latitud?: never; longitud?: never });
type Result = { address: DeliveryAddress } | { field: keyof DeliveryAddress };
type Source = 'checkout' | 'book';

export const deliveryFields = [...Object.keys(limits), 'telefono', 'latitud', 'longitud'];

function coordinate(value: unknown, source: Source): number | null {
  if (value == null || value === '') return null;
  // Profile coordinates can arrive as decimal strings in the checkout form.
  if (source === 'checkout' && typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value);
  }
  return typeof value === 'number' ? value : NaN;
}

export function parseDelivery(value: Record<string, unknown>, source: Source): Result {
  const telefono = normalizePhone(value.telefono);
  if (!telefono) return { field: 'telefono' };

  const text = {} as Record<TextField, string>;
  for (const field of Object.keys(limits) as TextField[]) {
    const [min, max] = limits[field];
    const raw = value[field] ?? '';
    if (typeof raw !== 'string') return { field };
    const trimmed = raw.trim();
    if (trimmed.length < min || trimmed.length > max) return { field };
    text[field] = trimmed;
  }
  if (!/^\d{5}$/.test(text.codigoPostal)) return { field: 'codigoPostal' };

  // Preserve field order for the hashes of existing idempotent checkout requests.
  const { nombre, ...rest } = text;
  const address = { nombre, telefono, ...rest };
  const latitud = coordinate(value.latitud, source);
  const longitud = coordinate(value.longitud, source);
  if (latitud === null && longitud === null) return { address };
  if (latitud === null || !Number.isFinite(latitud) || Math.abs(latitud) > 90) return { field: 'latitud' };
  if (longitud === null || !Number.isFinite(longitud) || Math.abs(longitud) > 180) return { field: 'longitud' };
  return { address: { ...address, latitud, longitud } };
}
