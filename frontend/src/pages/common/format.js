import { format, formatDistanceToNowStrict, isValid } from 'date-fns';

export const toDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return isValid(d) ? d : null;
};

export const fmtDate = (value) => {
  const d = toDate(value);
  return d ? format(d, 'd MMM yyyy') : '—';
};

export const fmtDateTime = (value) => {
  const d = toDate(value);
  return d ? format(d, 'd MMM yyyy, HH:mm') : '—';
};

export const fmtRelative = (value) => {
  const d = toDate(value);
  return d ? formatDistanceToNowStrict(d, { addSuffix: true }) : '—';
};

export const fmtNumber = (value) => (typeof value === 'number' ? value.toLocaleString('en-US') : value ?? '—');

const duration = (ms) => {
  const minutes = ms / 60000;
  const [n, unit] = minutes >= 120 && minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
  return `${Number(n.toFixed(2))} ${unit}${n === 1 ? '' : 's'}`;
};

/** "30 minutes idle or 12 hours at most", from the limits the server reported. */
export const fmtTimeLimits = (timeout) =>
  `${duration(timeout?.idleMs ?? 30 * 60000)} idle or ${duration(timeout?.maxMs ?? 12 * 3600000)} at most`;
