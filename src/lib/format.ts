import type { Product, SpecField, UnitType } from './data';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export const formatPrice = (value: number) => (value > 0 ? usd.format(value) : 'Check store');
export const formatNumber = (value: number) => num.format(value);
export const formatRating = (value: number) => value.toFixed(1);

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ratingLabel(value: number): string {
  if (value >= 9.0) return 'Outstanding';
  if (value >= 8.5) return 'Excellent';
  if (value >= 8.0) return 'Very Good';
  if (value >= 7.5) return 'Good';
  return 'Fair';
}

export interface DualUnitValue {
  imperial: string;
  metric: string;
  convertible: boolean;
}

/** Converts an Imperial numeric value into a clean Imperial + Metric pair. */
export function formatDualUnit(unitType: UnitType | undefined, value: string | number | undefined, suffix = ''): DualUnitValue {
  if (value === undefined || value === '') {
    return { imperial: '—', metric: '—', convertible: false };
  }
  if (typeof value !== 'number' || !unitType || unitType === 'none') {
    const text = typeof value === 'number' ? `${num.format(value)}${suffix ? ` ${suffix}` : ''}` : String(value);
    return { imperial: text, metric: text, convertible: false };
  }
  if (unitType === 'weight') {
    const kg = value * 0.45359237;
    return {
      imperial: `${num.format(value)} lbs`,
      metric: `${kg >= 100 ? Math.round(kg) : num.format(kg)} kg`,
      convertible: true,
    };
  }
  if (unitType === 'length') {
    const cm = value * 2.54;
    return {
      imperial: `${num.format(value)} in`,
      metric: `${num.format(cm)} cm`,
      convertible: true,
    };
  }
  if (unitType === 'distance') {
    const km = value * 1.609344;
    return {
      imperial: `${num.format(value)} mi`,
      metric: `${num.format(km)} km`,
      convertible: true,
    };
  }
  return { imperial: String(value), metric: String(value), convertible: false };
}

export function formatSpecDual(field: SpecField, value: string | number | undefined): DualUnitValue {
  return formatDualUnit(field.unitType, value, field.unit);
}

/** Returns product IDs holding the best numeric value for a spec row (for table highlighting). */
export function bestIdsFor(field: SpecField, list: Product[]): Set<string> {
  if (!field.better || list.length < 2) return new Set();
  const values = list
    .map((p) => ({ id: p.id, v: p.specs[field.key] }))
    .filter((x): x is { id: string; v: number } => typeof x.v === 'number');
  if (values.length < 2) return new Set();
  const target = field.better === 'higher' ? Math.max(...values.map((x) => x.v)) : Math.min(...values.map((x) => x.v));
  return new Set(values.filter((x) => x.v === target).map((x) => x.id));
}
