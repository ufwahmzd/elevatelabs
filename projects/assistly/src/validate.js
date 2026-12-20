// Small input-validation helpers. Each throws an HttpError the app turns into a 400.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const str = (v, field, { required = false, max = 200, min = 0 } = {}) => {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (required && !s) throw new HttpError(400, `${field} is required.`);
  if (s && s.length < min) throw new HttpError(400, `${field} must be at least ${min} characters.`);
  if (s.length > max) throw new HttpError(400, `${field} is too long (max ${max} characters).`);
  return s;
};

const oneOf = (v, field, allowed, fallback) => {
  if (v == null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new HttpError(400, `${field} is required.`);
  }
  if (!allowed.includes(v)) throw new HttpError(400, `${field} must be one of: ${allowed.join(', ')}.`);
  return v;
};

const listOf = (v, field, allowed) => {
  const arr = v == null ? [] : Array.isArray(v) ? v : [v];
  for (const x of arr) if (!allowed.includes(x)) throw new HttpError(400, `Unknown ${field}: ${x}.`);
  return [...new Set(arr)];
};

const email = (v) => {
  const s = str(v, 'Email', { required: true, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new HttpError(400, 'Please enter a valid email address.');
  return s;
};

const phone = (v, field, required = true) => {
  const s = str(v, field, { required, max: 30 });
  if (s && !/^\+?[\d\s()-]{8,20}$/.test(s)) throw new HttpError(400, `${field} doesn't look like a phone number.`);
  return s;
};

const time = (v, field, fallback) => {
  if (!v) return fallback;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new HttpError(400, `${field} must be a time like 09:30.`);
  return v;
};

const date = (v, field) => {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new HttpError(400, `${field} must be a date.`);
  return v;
};

const color = (v, fallback) => {
  if (!v) return fallback;
  if (!/^#[0-9a-fA-F]{6}$/.test(v)) throw new HttpError(400, 'Brand color must look like #2F6B4F.');
  return v.toUpperCase();
};

const number = (v, field, { min = 0, max = 1e9 } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${field} must be a number between ${min} and ${max}.`);
  return n;
};

module.exports = { HttpError, str, oneOf, listOf, email, phone, time, date, color, number };
