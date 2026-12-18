import { AlertCircle, ArrowRight, CheckCircle2, CircleHelp, Clock3, PackageSearch, RotateCw } from 'lucide-react';
import { cloneElement, useEffect, useId, useReducer } from 'react';
import { Link } from 'react-router-dom';
import { categories } from '../../shared/parts.js';

const labels = {
  OPEN: 'Open', AWAITING_CONFIRMATION: 'Awaiting confirmation', SOURCING_IN_PROGRESS: 'Sourcing in progress',
  FULFILLED: 'Received', CANCELLED: 'Cancelled', PENDING: 'Pending confirmation', CONFIRMED: 'Confirmed',
  DENIED: 'Unavailable', EXPIRED: 'Expired', RESERVED: 'Reserved', READY: 'Ready', DISPATCHED: 'Handed off',
  RECEIVED: 'Received', UNVERIFIED: 'Unverified', UNAVAILABLE: 'Unavailable', ACTIVE: 'Active',
  CRITICAL: 'Critical', HIGH: 'High', STANDARD: 'Standard', A: 'Exact identifier', B: 'Verify technically',
  C: 'Incompatible', NEW: 'New', UNUSED_SPARE: 'Unused spare', REFURBISHED: 'Refurbished', USED: 'Used',
  PICKUP: 'Pickup', DELIVERY: 'Delivery', EITHER: 'Pickup or delivery',
  VALID: 'Valid', DUPLICATE: 'Duplicate', INVALID: 'Invalid', IMPORTED: 'Imported',
  DISPUTED: 'Handoff issue', RECONCILED: 'Reconciled', FOUND: 'Stock found', CLOSED: 'Closed', REQUEST_ONLY: 'Request-only offer'
};
const tones = {
  CRITICAL: 'red', HIGH: 'amber', AWAITING_CONFIRMATION: 'amber', PENDING: 'amber', B: 'amber',
  CONFIRMED: 'green', FULFILLED: 'green', RECEIVED: 'green', READY: 'green', A: 'green', VALID: 'green', IMPORTED: 'green',
  C: 'red', DENIED: 'red', INVALID: 'red', DISPUTED: 'red', FOUND: 'green', OPEN: 'blue', SOURCING_IN_PROGRESS: 'blue', RESERVED: 'blue', DISPATCHED: 'blue'
};

export const label = value => labels[value] ?? value;
export const dateTime = value => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
export const dateShort = value => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(value)) : '—';
export const money = value => value === null || value === undefined ? '—'
  : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
export const duration = value => value === null || value === undefined ? '—' : value < 1 ? '< 1 min'
  : value < 60 ? `${Math.round(value)} min` : `${(value / 60).toFixed(1)} hr`;
const minuteMs = 60000;

export function timeRemaining(value) {
  const minutes = Math.ceil((new Date(value).getTime() - Date.now()) / minuteMs);
  if (minutes <= 0) return 'Expired';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes}m left`;
  return remainder ? `${hours}h ${remainder}m left` : `${hours}h left`;
}

export function Deadline({ value, overdueLabel = 'Expired' }) {
  const [tick, update] = useReducer(count => count + 1, 0);
  useEffect(() => {
    const remaining = new Date(value).getTime() - Date.now();
    if (remaining <= 0) return;
    const nextMinute = remaining - (Math.ceil(remaining / minuteMs) - 1) * minuteMs;
    const timer = window.setTimeout(update, nextMinute);
    return () => window.clearTimeout(timer);
  }, [value, tick]);
  const remaining = timeRemaining(value);
  return <><time dateTime={value}>{dateTime(value)}</time> · <span className={remaining === 'Expired' ? 'warn-text' : undefined}>{remaining === 'Expired' ? overdueLabel : remaining}</span></>;
}

export function localInput(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function validateLocalDate(input, { future = false, after } = {}) {
  const value = input.value;
  const parsed = new Date(value);
  let message = '';
  if (value && (!Number.isFinite(+parsed) || localInput(parsed) !== value.slice(0, 16))) message = 'Enter a valid local date and time.';
  else if (value && future && +parsed <= Date.now()) message = 'Choose a future handoff deadline.';
  else if (value && after && +parsed < +new Date(after)) message = 'Estimated arrival cannot precede handoff readiness.';
  input.setCustomValidity(message);
  return input.checkValidity();
}

export function Badge({ value }) {
  return <span className={`badge badge-${tones[value] ?? 'neutral'}`}><i />{label(value)}</span>;
}

export function PageTitle({ eyebrow, title, subtitle, actions }) {
  return <header className="page-title">
    <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{subtitle && <p className="subtitle">{subtitle}</p>}</div>
    {actions && <div className="title-actions">{actions}</div>}
  </header>;
}

export function Notice({ error, message }) {
  if (error) return <div role="alert" className="notice notice-error"><AlertCircle size={18} /><div>
    <strong>{error.message}</strong>
    {error.details?.length > 0 && <ul>{error.details.map((detail, index) => <li key={index}>{detail.field && `${detail.field} · `}{detail.message}</li>)}</ul>}
  </div></div>;
  return message ? <div role="status" className="notice notice-success"><CheckCircle2 size={18} />{message}</div> : null;
}

export function Resource({ resource, children }) {
  if (resource.error && !resource.stale) return <div className="surface resource-state"><Notice error={resource.error} />
    <button className="button secondary" onClick={resource.refresh}><RotateCw size={15} /> Retry</button></div>;
  if (resource.pending && !resource.data) return <div className="surface resource-state" role="status"><Clock3 size={18} /> Loading records…</div>;
  return <>{resource.stale && <div className="notice notice-info stale-notice" role="status"><AlertCircle size={18} />
    <div><strong>Connection interrupted · showing last known data</strong><p>Last updated {dateTime(resource.lastUpdated)}. {resource.error?.status === 429 ? 'Refreshing is temporarily rate-limited.' : 'Refresh before making a sourcing decision.'}</p></div>
    <button className="button secondary" disabled={resource.pending} onClick={resource.refresh}><RotateCw size={15} /> Retry</button></div>}
    {children(resource.data)}</>;
}

export function Empty({ title, text, Icon = PackageSearch, children }) {
  return <div className="empty"><div className="empty-icon"><Icon size={23} /></div><strong>{title}</strong>
    {text && <p>{text}</p>}{children}</div>;
}

export function fieldError(error, key) {
  return error?.details?.find(detail => detail.field === key)?.message;
}

export function Field({ label: title, hint, error, children }) {
  const feedback = useId();
  return <label className="field"><span>{title}</span>{error ? cloneElement(children, { 'aria-invalid': true, 'aria-describedby': feedback }) : children}
    {hint && <small>{hint}</small>}{error && <small id={feedback} className="error-text">{error}</small>}</label>;
}

export function SpecFields({ category, value, onChange }) {
  const fields = categories[category]?.fields ?? {};
  return <div className="form-grid specs-grid">{Object.entries(fields).map(([key, [name, type]]) => <Field key={key} label={name}>
    {Array.isArray(type) ? <select value={value[key] ?? ''} onChange={event => onChange(key, event.target.value)}>
      <option value="">Unspecified</option>{type.map(option => <option key={option}>{option}</option>)}</select>
      : <input type={type === 'number' ? 'number' : 'text'} min={key === 'voltageV' ? 0 : 0.001} max={1000000} maxLength={45} step="any"
        value={value[key] ?? ''} onChange={event => onChange(key, event.target.value)} />}
  </Field>)}</div>;
}

export function specPayload(category, values) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '').map(([key, value]) =>
    [key, categories[category].fields[key][1] === 'number' ? Number(value) : value]));
}

export function SpecList({ category, specs }) {
  if (!Object.keys(specs ?? {}).length) return <p className="muted">No technical attributes recorded.</p>;
  return <dl className="spec-list">{Object.entries(specs).map(([key, value]) => <div key={key}>
    <dt>{categories[category]?.fields[key]?.[0] ?? key}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Metric({ title, value, support, Icon = CircleHelp, tone = 'teal' }) {
  return <div className="metric surface"><div className={`metric-icon icon-${tone}`}><Icon size={19} /></div>
    <div><p>{title}</p><strong>{value}</strong>{support && <small>{support}</small>}</div></div>;
}

export function SectionTitle({ title, text, link, linkText = 'View all', children }) {
  return <div className="section-head"><div><h2>{title}</h2>{text && <p>{text}</p>}</div>
    {link && <Link to={link} className="text-button">{linkText}<ArrowRight size={15} /></Link>}{children}</div>;
}

export function SelectOptions({ items }) {
  return items.map(value => <option key={value} value={value}>{label(value)}</option>);
}
