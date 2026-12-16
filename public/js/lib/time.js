import { state } from '../state.js';

export const DAY = 864e5;

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), 28));

export const inRange = (t, r) => t.at >= r.start && t.at < r.end;

export const timeOn = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

export const daysAgo = (n) =>
  new Date(state.today.getFullYear(), state.today.getMonth(), state.today.getDate() - n);
