import { DAY, startOfDay } from './time.js';
import { state } from '../state.js';

export const rupees = (n) => {
  const v = Math.abs(n),
    p = Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 && Math.round(v * 100) % 100 > 0;
  return (
    (n < 0 ? '−' : '') +
    '₹' +
    (p ? v : Math.round(v)).toLocaleString(
      'en-IN',
      p ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {},
    )
  );
};

export const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

export const shortDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

export const timeLabel = (d) =>
  d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase();

export const hourLabel = (hour) => {
  const h = Math.round(hour) % 24;
  return `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
};

export const dayLabel = (d) => {
  const k = Math.round((state.today - startOfDay(d)) / DAY);
  return k === 0
    ? 'Today'
    : k === 1
      ? 'Yesterday'
      : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
};

export const isoDate = (d) => d.toLocaleDateString('en-CA');

export const roundPaise = (n) => Math.round(n * 100) / 100;

export const titleCase = (w) =>
  w
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const round500 = (n) => Math.round(n / 500) * 500;

export const round100 = (n) => Math.round(n / 100) * 100;

export const monYear = (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
