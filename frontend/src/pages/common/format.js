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
