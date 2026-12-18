import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Boxes, Download, FileSpreadsheet, History, PackageCheck, Plus, Radio, Search, ShieldCheck, Truck, Upload } from 'lucide-react';
import { categories, conditions } from '../../shared/parts.js';
import { api, useAction, useResource } from './api.js';
import { CancelReservation, HandoffIssue } from './handoff.jsx';
import { ShelfCheckCard, SupplierShelfCheckSettings } from './shelf-checks.jsx';
import {
  Badge, Deadline, Empty, Field, Metric, Notice, PageTitle, Resource, SectionTitle, SelectOptions, SpecFields, SpecList,
  dateTime, label, localInput, money, specPayload, validateLocalDate
} from './ui.jsx';

const liveReservations = ['RESERVED', 'READY', 'DISPATCHED', 'DISPUTED'];
const actionable = offer => offer.actionable;
const urgencyRank = { CRITICAL: 0, HIGH: 1, STANDARD: 2 };

function inboxEntries(confirmations, checks) {
  return [
    ...confirmations.map(item => ({ item, shelf: false, key: `offer-${item.id}`, pending: actionable(item) })),
    ...checks.map(item => ({ item, shelf: true, key: `shelf-${item.id}`, pending: item.state === 'PENDING' }))
  ].sort((a, b) => Number(b.pending) - Number(a.pending)
    || urgencyRank[a.item.urgency] - urgencyRank[b.item.urgency]
    || new Date(a.item.required_by) - new Date(b.item.required_by));
}

export function SupplierOverview({ user }) {
  const confirmations = useResource('/supplier/confirmations', { live: true });
  const shelfChecks = useResource('/supplier/shelf-checks', { live: true });
  const reservations = useResource('/supplier/reservations', { live: true });
  const inventory = useResource('/inventory');
  const counts = [confirmations, shelfChecks, reservations, inventory];
  return <>
    <PageTitle eyebrow="SUPPLIER OPERATIONS" title="Supplier overview" subtitle={`${user.organization} · ${user.cluster}`}
      actions={<Link to="/inventory" className="button primary"><Boxes size={18} /> Manage inventory</Link>} />
    <div className="hero"><div><span className="hero-kicker"><Radio size={15} /> STOCK AND HANDOFF</span>
      <h2>Respond to urgent sourcing requests.</h2>
      <p>Check stock at the shelf, record availability, and prepare confirmed reservations for handoff.</p></div>
      <div className="hero-chain"><span><Boxes size={19} /> Verify</span><i /><span><ShieldCheck size={19} /> Confirm</span><i /><span><Truck size={19} /> Handoff</span></div>
    </div>
    {counts.some(item => !item.data) ? counts.filter(item => !item.data).map((resource, index) => <Resource key={index} resource={resource}>{() => null}</Resource>)
      : <div className="metric-grid">
        <Metric title="Pending confirmations" value={confirmations.data.filter(actionable).length + shelfChecks.data.filter(item => item.state === 'PENDING').length}
          support="Listed stock and local shelf checks" Icon={Radio} tone="amber" />
        <Metric title="Stock records" value={inventory.data.length} support="In your organization’s inventory" Icon={Boxes} />
        <Metric title="Active reservations" value={reservations.data.filter(item => liveReservations.includes(item.state)).length}
          support="Held through handoff" Icon={Truck} tone="blue" />
        <Metric title="Received reservations" value={reservations.data.filter(item => item.state === 'RECEIVED').length}
          support="Receipt confirmed by factories" Icon={PackageCheck} tone="green" />
      </div>}
    <section className="surface"><SectionTitle title="Pending stock confirmations" link="/confirmations" linkText="Open confirmations" />
      <Resource resource={confirmations}>{items => <Resource resource={shelfChecks}>{checks => {
        const pending = inboxEntries(items, checks).filter(entry => entry.pending);
        return pending.length ? <div className="operation-list">
          {pending.slice(0, 5).map(({ item, shelf, key }) => <Link to="/confirmations" className="operation-row" key={key}>
            <div className="empty-icon"><Radio size={18} /></div><span><strong>{item.manufacturer} {item.part_number}</strong>
              <small>{shelf ? `Local shelf check · ${item.requester} · ${item.quantity}` : `${item.buyer} · ${item.requested_quantity}`} pieces</small>
              <small>Handoff by {dateTime(item.required_by)}</small></span><Badge value={item.urgency} /><ArrowRight size={17} /></Link>)}</div>
          : <Empty title="No pending confirmations" text="Listed stock and targeted shelf checks appear here when requested." />;
      }}</Resource>}</Resource>
    </section>
    <section className="surface"><SectionTitle title="Active reservations" link="/reservations" linkText="Open reservations" />
      <Resource resource={reservations}>{items => items.some(item => liveReservations.includes(item.state)) ? <div className="operation-list">
        {items.filter(item => liveReservations.includes(item.state)).slice(0, 5).map(item => <Link to="/reservations" className="operation-row" key={item.id}>
          <div className="empty-icon"><Truck size={18} /></div><span><strong>{item.quantity} × {item.part_number}</strong><small>{item.buyer}</small></span>
          <Badge value={item.state} /><ArrowRight size={17} /></Link>)}</div> : <Empty title="No active reservations" />}</Resource>
    </section>
  </>;
}

function ConfirmationCard({ item, refresh, stale = false }) {
  const action = useAction(refresh);
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(Math.max(1, Math.min(item.requested_quantity, item.available_quantity)));
  const [counted, setCounted] = useState('');
  const [condition, setCondition] = useState(item.item_condition ?? 'NEW');
  const [availableFrom, setAvailableFrom] = useState(localInput());
  const [estimatedArrival, setEstimatedArrival] = useState('');
  const [method, setMethod] = useState('PICKUP');
  const [price, setPrice] = useState('');
  const needsCount = item.available_quantity === 0;
  const maxQuantity = counted === '' ? (needsCount ? undefined : item.available_quantity) : Number(counted);
  function respond(event) {
    event.preventDefault();
    if (stale) return;
    if (decision === 'CONFIRMED') {
      const { availableFrom: readyInput, estimatedArrival: arrivalInput } = event.currentTarget.elements;
      if (!validateLocalDate(readyInput)) { readyInput.reportValidity(); return; }
      if (!validateLocalDate(arrivalInput, { after: availableFrom })) { arrivalInput.reportValidity(); return; }
    }
    const response = decision === 'DENIED' ? { decision, note: note || null }
      : { decision, note: note || null, quantity: Number(quantity), condition, availableFrom: new Date(availableFrom).toISOString(),
      countedUnreservedQuantity: counted === '' ? undefined : Number(counted),
      handoffMethod: method, unitPrice: price === '' ? null : Number(price),
      estimatedArrival: estimatedArrival ? new Date(estimatedArrival).toISOString() : null };
    action.confirm(() => api(`/supplier/confirmations/${item.id}`, { method: 'PATCH', body: response }),
      decision === 'DENIED' ? 'Factory notified that stock is unavailable.' : 'Stock declaration sent to the factory.').then(result => {
      if (result) setDecision('');
    });
  }
  return <article className="match-card">
    <div className="match-heading"><div><div className="badge-row"><Badge value={item.urgency} /><Badge value={item.state} /></div>
      <h3>{item.manufacturer} {item.part_number}</h3><p className="muted">{item.buyer} · {item.request_description}</p></div>
      <strong>PR-{String(item.request_id).padStart(3, '0')}</strong></div>
    <dl className="spec-list"><div><dt>Requested quantity</dt><dd>{item.requested_quantity} pieces</dd></div>
      <div><dt>Recorded available</dt><dd>{item.available_quantity} {item.unit}</dd></div><div><dt>Handoff required by</dt><dd>{dateTime(item.required_by)}</dd></div>
      <div>{item.state === 'PENDING' ? <><dt>Reply by</dt><dd><Deadline value={item.expires_at} /></dd></>
        : <><dt>Reply recorded</dt><dd>{dateTime(item.responded_at)}</dd></>}</div>
    </dl>
    <details><summary>Factory requirement</summary>
      <p className="muted">{[item.requested_manufacturer, item.requested_part_number].filter(Boolean).join(' ') || 'Identifier unspecified'}</p>
      <SpecList category={item.request_category} specs={item.request_specs} />
    </details>
    {item.supplier_note && <p className="detail-note">{item.supplier_note}</p>}
    {actionable(item) && !decision && <div className="offer-actions">
      <button className="button primary" disabled={stale} onClick={() => setDecision('CONFIRMED')}><ShieldCheck size={16} /> Confirm stock</button>
      <button className="button secondary" disabled={stale} onClick={() => setDecision('DENIED')}>Deny availability</button>
    </div>}
    {actionable(item) && decision && <form className="inline-form" onSubmit={respond}>
      {decision === 'CONFIRMED' && <>
        <p className="muted">Check stock physically before declaring its quantity and condition.</p>
        <div className="form-grid">
          <Field label={needsCount ? 'Counted unreserved pieces' : 'Counted unreserved pieces (optional)'}
            hint={needsCount ? 'The ledger shows zero available. Enter the unreserved pieces you counted on the shelf.'
              : 'Enter a shelf count to correct the ledger while sending this offer. Leave held pieces out.'}>
            <input type="number" min={0} max={1000000} required={needsCount} value={counted}
              onChange={event => setCounted(event.target.value)} /></Field>
          <Field label="Confirmed quantity"><input required type="number" min={1} max={maxQuantity}
            value={quantity} onChange={event => setQuantity(event.target.value)} /></Field>
          <Field label="Part condition"><select value={condition} onChange={event => setCondition(event.target.value)}><SelectOptions items={conditions} /></select></Field>
          <Field label="Ready for handoff from"><input name="availableFrom" required type="datetime-local" value={availableFrom} onChange={event => { validateLocalDate(event.target); validateLocalDate(event.target.form.elements.estimatedArrival, { after: event.target.value }); setAvailableFrom(event.target.value); }} /></Field>
          <Field label="Estimated arrival (optional)"><input name="estimatedArrival" type="datetime-local" min={availableFrom} value={estimatedArrival} onChange={event => { validateLocalDate(event.target, { after: availableFrom }); setEstimatedArrival(event.target.value); }} /></Field>
          <Field label="Handoff method"><select value={method} onChange={event => setMethod(event.target.value)}><SelectOptions items={['PICKUP', 'DELIVERY', 'EITHER']} /></select></Field>
          <Field label="Optional unit price (₹)"><input type="number" min={0} max={9999999999.99} step=".01" value={price} onChange={event => setPrice(event.target.value)} /></Field>
        </div>
      </>}
      <Field label={decision === 'DENIED' ? 'Reason (optional)' : 'Pickup or delivery note (optional)'}>
        <textarea maxLength={600} value={note} onChange={event => setNote(event.target.value)} />
      </Field>
      <div className="offer-actions"><button className="button primary" disabled={stale || action.pending}>
        {decision === 'DENIED' ? 'Send unavailable reply' : 'Send confirmed offer'}</button>
        <button type="button" className="button secondary" onClick={() => setDecision('')}>Cancel</button></div>
    </form>}
    <Notice error={action.error} message={action.message} />
  </article>;
}

export function SupplierInbox() {
  const resource = useResource('/supplier/confirmations', { live: true });
  const shelves = useResource('/supplier/shelf-checks', { live: true });
  const [show, setShow] = useState('pending');
  const [recent, setRecent] = useState(null);
  const refresh = () => { resource.refresh(); shelves.refresh(); };
  return <>
    <PageTitle eyebrow="SUPPLIER OPERATIONS" title="Stock confirmations" subtitle="Record a physical stock declaration or tell the factory the part is unavailable."
      actions={<button className="button secondary" onClick={refresh}><History size={16} /> Refresh</button>} />
    <section className="surface"><SectionTitle title="Sourcing inbox" text="Targeted and listed requests are ordered by urgency and handoff deadline." /><div className="filters"><select aria-label="Confirmation status filter" value={show} onChange={event => { setShow(event.target.value); setRecent(null); }}>
      <option value="pending">Needs a reply</option><option value="all">All confirmations</option><option value="history">History</option>
    </select></div>
      <Resource resource={resource}>{items => <Resource resource={shelves}>{checks => {
        const filtered = inboxEntries(items, checks).filter(entry => show === 'all' || (show === 'pending' ? entry.pending || entry.key === recent : !entry.pending));
        return filtered.length ? <div className="match-list">{filtered.map(({ item, shelf, key }) => {
          const Card = shelf ? ShelfCheckCard : ConfirmationCard;
          return <Card key={key} item={item} stale={shelf ? shelves.stale : resource.stale}
            refresh={() => { setRecent(key); refresh(); }} />;
        })}</div>
          : <Empty title="No confirmations in this view" text="Incoming stock checks appear here." />;
      }}</Resource>}</Resource>
    </section>
    <SupplierShelfCheckSettings />
  </>;
}

function SupplierReservationCard({ item, refresh, stale = false }) {
  const action = useAction(refresh);
  const [reference, setReference] = useState('');
  const transition = (next, success, details = {}) => action.confirm(
    () => api(`/reservations/${item.id}`, { method: 'PATCH', body: { action: next, ...details } }), success);
  return <article className="match-card">
    <div className="match-heading"><div><div className="badge-row"><Badge value={item.state} /><Badge value={item.urgency} /></div>
      <h3>{item.quantity} × {item.part_number}</h3><p className="muted">{item.buyer} · {label(item.handoff_method)} · {item.location}</p></div>
      <strong>PR-{String(item.request_id).padStart(3, '0')}</strong></div>
    <p className="muted">{['RESERVED', 'READY'].includes(item.state) ? <>Hold expires <Deadline value={item.expires_at} /></>
      : `Last updated ${dateTime(item.updated_at)}.`}</p>
    {item.state === 'READY' && <Field label="Collection or dispatch reference (optional)"><input maxLength={120} value={reference} onChange={event => setReference(event.target.value)} /></Field>}
    <div className="offer-actions">
      {item.state === 'RESERVED' && <button className="button primary" disabled={stale || action.pending || new Date(item.expires_at) <= new Date()}
        onClick={() => transition('READY', 'Reservation marked ready.')}><PackageCheck size={16} /> Mark ready</button>}
      {item.state === 'READY' && <button className="button primary" disabled={stale || action.pending || new Date(item.expires_at) <= new Date()}
        onClick={() => transition('DISPATCHED', 'Handoff recorded. Awaiting factory receipt.', { handoffReference: reference.trim() || null })}><Truck size={16} /> Mark collected or dispatched</button>}
    </div>
    <CancelReservation item={item} refresh={refresh} supplier stale={stale} />
    <Notice error={action.error} message={action.message} />
    <HandoffIssue item={item} refresh={refresh} supplier stale={stale} />
  </article>;
}

export function SupplierReservations() {
  const resource = useResource('/supplier/reservations', { live: true });
  const [show, setShow] = useState('all');
  return <>
    <PageTitle eyebrow="SUPPLIER OPERATIONS" title="Reservations" subtitle="Prepare held stock, record pickup or dispatch, and review handoff history."
      actions={<button className="button secondary" onClick={resource.refresh}><History size={16} /> Refresh</button>} />
    <section className="surface"><div className="filters"><select aria-label="Reservation status filter" value={show} onChange={event => setShow(event.target.value)}>
      <option value="all">All reservations</option><option value="active">Active reservations</option><option value="history">History</option>
    </select></div>
      <Resource resource={resource}>{items => {
        const filtered = items.filter(item => show === 'all' || (show === 'active' ? liveReservations.includes(item.state) : !liveReservations.includes(item.state)));
        return filtered.length ? <div className="match-list">{filtered.map(item => <SupplierReservationCard item={item} key={item.id} refresh={resource.refresh} stale={resource.stale} />)}</div>
          : <Empty title="No reservations in this view" text="A factory reservation will appear here once stock is held." />;
      }}</Resource>
    </section>
  </>;
}

function InventoryForm({ item, after, close }) {
  const [fields, setFields] = useState({
    manufacturer: item?.manufacturer ?? '', partNumber: item?.part_number ?? '', category: item?.category ?? 'BEARING',
    description: item?.description ?? '', unit: item?.unit ?? 'pcs', stockQuantity: item?.stock_quantity ?? '',
    condition: item?.item_condition ?? 'NEW', unitPrice: item?.unit_price ?? '', location: item?.location ?? '',
    shared: Boolean(item?.is_shared), availability: item?.availability ?? 'ACTIVE'
  });
  const [specs, setSpecs] = useState(item?.specs ?? {});
  const [specsVerified, setSpecsVerified] = useState(false);
  const input = key => ({ value: fields[key], onChange: event => setFields({ ...fields, [key]: event.target.value }) });
  const action = useAction(after);
  const normalizedSpecs = specPayload(fields.category, specs);
  const changedSpecs = item && [...new Set([...Object.keys(item.specs ?? {}), ...Object.keys(normalizedSpecs)])]
    .some(key => item.specs?.[key] !== normalizedSpecs[key]);
  function submit(event) {
    event.preventDefault();
    const stock = { stockQuantity: Number(fields.stockQuantity), condition: fields.condition,
      unitPrice: fields.unitPrice === '' ? null : Number(fields.unitPrice), location: fields.location, shared: fields.shared };
    const body = item ? { ...stock, availability: fields.availability, ...(changedSpecs ? { specs: normalizedSpecs, specsVerified } : {}) } : {
      ...stock, manufacturer: fields.manufacturer, partNumber: fields.partNumber, category: fields.category,
      description: fields.description, unit: fields.unit, specs: normalizedSpecs
    };
    action.confirm(() => api(item ? `/inventory/${item.id}` : '/inventory', { method: item ? 'PATCH' : 'POST', body }),
      item ? 'Inventory updated.' : 'Inventory record added as unverified.');
  }
  return <form className="surface form-section" onSubmit={submit}>
    <SectionTitle title={item ? `Edit ${item.part_number}` : 'Add inventory item'}
      text={item ? 'Stock edits invalidate earlier supplier declarations for new reservations.' : 'New stock starts unverified.'} />
    {item && <p className="muted">The part identity and stock unit stay fixed. Verify specification corrections against the physical part. Existing specifications cannot be replaced or removed while pieces are held.</p>}
    <div className="form-grid">
      {!item && <>
        <Field label="Manufacturer"><input required maxLength={80} {...input('manufacturer')} /></Field>
        <Field label="Manufacturer part number"><input required maxLength={90} {...input('partNumber')} /></Field>
        <Field label="Category"><select value={fields.category} onChange={event => { setFields({ ...fields, category: event.target.value }); setSpecs({}); }}>
          {Object.entries(categories).map(([key, category]) => <option value={key} key={key}>{category.label}</option>)}</select></Field>
        <Field label="Description"><input required maxLength={240} {...input('description')} /></Field>
        <Field label="Unit" hint="Emergency requests use piece listings. Add a separate piece listing for packaged stock you can offer individually."><input required maxLength={20} {...input('unit')} /></Field>
      </>}
      <Field label="Recorded stock" hint={item ? `${item.reserved_quantity} units currently held.` : undefined}>
        <input type="number" required min={item?.reserved_quantity ?? 0} max={1000000} {...input('stockQuantity')} /></Field>
      <Field label="Condition"><select {...input('condition')}><SelectOptions items={conditions} /></select></Field>
      <Field label="Unit price (₹, optional)"><input type="number" min={0} max={9999999999.99} step=".01" {...input('unitPrice')} /></Field>
      <Field label="Stock location"><input required maxLength={140} {...input('location')} /></Field>
      {item && <Field label="Listing availability"><select {...input('availability')}><SelectOptions items={['ACTIVE', 'UNAVAILABLE']} /></select></Field>}
    </div>
    {item ? <details><summary>Verify or correct part specifications</summary><SpecFields category={fields.category} value={specs}
      onChange={(key, value) => { setSpecs({ ...specs, [key]: value }); setSpecsVerified(false); }} />
      {changedSpecs && <label className="check-field"><input type="checkbox" required checked={specsVerified} onChange={event => setSpecsVerified(event.target.checked)} />
        I verified the corrected specifications against the part or its documentation.</label>}</details>
      : <><h3>Technical specifications</h3><SpecFields category={fields.category} value={specs}
        onChange={(key, value) => setSpecs({ ...specs, [key]: value })} /></>}
    <label className="check-field"><input type="checkbox" checked={fields.shared} onChange={event => setFields({ ...fields, shared: event.target.checked })} />
      Share this listing for relevant factory requests</label>
    <Notice error={action.error} message={action.message} />
    <div className="form-actions"><button type="button" className="button secondary" onClick={close}>Close</button>
      <button className="button primary" disabled={action.pending || (changedSpecs && !specsVerified)}>{item ? 'Save stock changes' : 'Add inventory item'}</button></div>
  </form>;
}

function ImportStock({ refresh }) {
  const fileInput = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [imported, setImported] = useState(null);
  const action = useAction();
  function select(event) {
    setFile(event.target.files[0] ?? null);
    setPreview(null);
    setImported(null);
  }
  function upload(kind) {
    const body = new FormData();
    body.append('file', file);
    action.confirm(() => api(`/inventory/import/${kind}`, { method: 'POST', body })).then(result => {
      if (!result) return;
      if (kind === 'commit') {
        setImported(result);
        setFile(null);
        if (fileInput.current) fileInput.current.value = '';
        refresh();
      }
      else { setPreview(result); setImported(null); }
    });
  }
  const report = imported ?? preview;
  const valid = preview?.rows.filter(row => row.status === 'VALID').length ?? 0;
  return <section className="surface form-section">
    <SectionTitle title="Import spreadsheet" text="Preview the first XLSX worksheet or CSV before saving. Maximum 300 rows and 1 MB.">
      <a href="/api/inventory/template" className="button secondary"><Download size={17} /> Download CSV template</a>
    </SectionTitle>
    <details><summary>Accepted columns</summary><p className="muted">Required columns are manufacturer, partNumber, category, description, stockQuantity, condition and location.
      The template includes the optional specification headers. Leave unused fields blank. Use BEARING, SENSOR, BELT or VALVE for category, and NEW, UNUSED_SPARE, REFURBISHED or USED for condition.
      Common headings such as Brand, Part No, Qty, UOM and Stock Location are recognized automatically. Each required field must have one column.
      Set shared to true only for approved listings.</p></details>
    <form className="upload-box" onSubmit={event => { event.preventDefault(); upload('preview'); }}>
      <FileSpreadsheet size={26} />
      <Field label="Inventory file"><input ref={fileInput} type="file" accept=".csv,.xlsx" required onChange={select} disabled={action.pending} /></Field>
      <button disabled={!file || action.pending} className="button secondary"><Upload size={16} /> Preview import</button>
    </form>
    <Notice error={action.error} message={imported ? `${imported.imported} ${imported.imported === 1 ? 'record' : 'records'} imported as unverified. ${imported.rejected} ${imported.rejected === 1 ? 'row' : 'rows'} rejected.` : ''} />
    {report && <><div className="table-scroll"><table><thead><tr><th>Row</th><th>Part number</th><th>Status</th><th>Validation</th></tr></thead>
      <tbody>{report.rows.map(row => <tr key={row.line}><td>{row.line}</td><td>{row.label || '—'}</td>
        <td><Badge value={row.status} /></td><td>{row.errors?.join(' · ') ?? '—'}</td></tr>)}</tbody></table></div>
      {!imported && <div className="form-actions"><p className="muted">{valid} valid · {preview.rows.length - valid} rejected</p>
        <button className="button primary" disabled={!valid || action.pending} onClick={() => upload('commit')}>Import valid rows</button></div>}</>}
  </section>;
}

export function Inventory() {
  const resource = useResource('/inventory');
  const activity = useResource('/inventory/activity');
  const [mode, setMode] = useState('stock');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [visibility, setVisibility] = useState('');
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const refresh = () => { resource.refresh(); activity.refresh(); };
  function after() {
    setMessage(editing ? 'Inventory updated.' : 'Inventory record added as unverified.');
    setEditing(null);
    setMode('stock');
    refresh();
  }
  return <>
    <PageTitle eyebrow="SUPPLIER OPERATIONS" title="Inventory" subtitle="Manage recorded quantities and control what factories can discover."
      actions={<button className="button primary" onClick={() => { setMessage(''); setEditing(null); setMode('entry'); }}><Plus size={18} /> Add inventory item</button>} />
    <div className="tabs" aria-label="Inventory views">{[
      ['stock', 'Stock register', Boxes], ['import', 'Spreadsheet import', FileSpreadsheet], ['history', 'Activity history', History]
    ].map(([key, text, Icon]) => <button key={key} aria-pressed={mode === key} className={mode === key ? 'current' : ''}
      onClick={() => { setMode(key); setMessage(''); }}><Icon size={17} /> {text}</button>)}</div>
    <Notice message={message} />
    {mode === 'entry' ? <InventoryForm key={editing?.id ?? 'new'} item={editing} after={after} close={() => setMode('stock')} />
      : mode === 'import' ? <ImportStock refresh={refresh} />
        : mode === 'history' ? <section className="surface"><SectionTitle title="Inventory activity" />
          <Resource resource={activity}>{items => items.length ? <ol className="timeline">{items.map(item => <li key={item.id}>
            <span className="timeline-node"><History size={15} /></span><div><strong>{item.message}</strong><p>{dateTime(item.created_at)}</p></div></li>)}</ol>
            : <Empty title="No inventory activity recorded" />}</Resource></section>
          : <section className="surface">
            <div className="filters">
              <label className="search-field"><Search size={17} /><input type="search" aria-label="Search inventory" placeholder="Search inventory" value={search} onChange={event => setSearch(event.target.value)} /></label>
              <select aria-label="Category filter" value={category} onChange={event => setCategory(event.target.value)}><option value="">All categories</option>
                {Object.entries(categories).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select>
              <select aria-label="Visibility filter" value={visibility} onChange={event => setVisibility(event.target.value)}><option value="">All visibility</option>
                <option value="shared">Shared</option><option value="private">Private</option></select>
            </div>
            <Resource resource={resource}>{items => {
              const filtered = items.filter(item => (!category || item.category === category)
                && (!visibility || Boolean(item.is_shared) === (visibility === 'shared'))
                && [item.manufacturer, item.part_number, item.description].some(value => value.toLowerCase().includes(search.toLowerCase())));
              return filtered.length ? <div className="table-scroll"><table><thead><tr><th>Part</th><th>Category</th><th>Stock</th>
                <th>Held</th><th>Available</th><th>Visibility</th><th>Last declaration</th><th><span className="sr-only">Edit item</span></th></tr></thead>
                <tbody>{filtered.map(item => <tr key={item.id}><td><strong>{item.manufacturer} {item.part_number}</strong>
                  <span className="table-sub">{label(item.item_condition)} · {money(item.unit_price)}</span></td>
                <td>{categories[item.category].label}</td><td>{item.stock_quantity}</td><td>{item.reserved_quantity}</td>
                <td>{item.availability === 'ACTIVE' ? item.stock_quantity - item.reserved_quantity : 0}</td>
                <td>{item.is_shared ? 'Shared' : 'Private'}{item.availability === 'UNAVAILABLE' && <span className="table-sub">Unavailable</span>}</td>
                <td>{item.verified_at ? dateTime(item.verified_at) : <Badge value="UNVERIFIED" />}</td>
                <td><button className="text-button" onClick={() => { setEditing(item); setMode('entry'); }} aria-label={`Edit ${item.part_number}`}>Edit <ArrowRight size={15} /></button></td>
                </tr>)}</tbody></table></div>
                : <Empty title="No inventory records in this view" text="Try changing filters or add an inventory record." />;
            }}</Resource>
          </section>}
  </>;
}
