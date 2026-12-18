import { useState } from 'react';
import { Radio, ShieldCheck } from 'lucide-react';
import { categories, conditions } from '../../shared/parts.js';
import { api, useAction, useResource } from './api.js';
import { Badge, Deadline, Field, Notice, Resource, SectionTitle, SelectOptions, SpecList, dateTime, localInput, validateLocalDate } from './ui.jsx';

export function FactoryShelfChecks({ request, refresh, openOffers, stale = false, noMatches = false }) {
  const resource = useResource(`/requests/${request.id}/shelf-checks`, { live: true });
  const action = useAction(() => { resource.refresh(); refresh(); });
  const [supplier, setSupplier] = useState('');
  function invite(event) {
    event.preventDefault();
    action.confirm(() => api(`/requests/${request.id}/shelf-checks`, {
      method: 'POST', body: { supplierOrganizationId: Number(supplier) }
    }), 'Shelf check sent. The supplier can reply in PartRelay.').then(result => { if (result) setSupplier(''); });
  }
  return <section className="surface form-section" id="local-shelf-check">
    {noMatches && <div className="notice notice-info"><Radio size={18} /><div><strong>No matching shared inventory</strong><p>Start a targeted shelf check with a consenting nearby supplier.</p></div></div>}
    <SectionTitle title="Ask a local supplier to check the shelf"
      text="Find exact stock that may still be on paper. Choose an opted-in supplier in your cluster." />
    <Resource resource={resource}>{data => <>
      {data.candidates.length > 0 ? <form className="inline-form" onSubmit={invite}>
        <Field label="Local supplier" hint={`${data.remaining} of 3 invitations remaining.`}>
          <select required value={supplier} onChange={event => setSupplier(event.target.value)}>
            <option value="">Choose a supplier</option>
            {data.candidates.map(item => <option key={item.id} value={item.id}>{item.name} · {item.km.toFixed(1)} km straight-line{item.categoryMatch ? ' · Handles this category' : ''}</option>)}
          </select>
        </Field>
        {data.candidates.find(item => String(item.id) === supplier)?.workingHours && <p className="muted">Supplier-declared hours: {data.candidates.find(item => String(item.id) === supplier).workingHours}</p>}
        <button className="button primary" disabled={stale || resource.stale || action.pending || !data.candidates.some(item => String(item.id) === supplier)}>
          <Radio size={16} /> Send shelf check</button>
      </form> : <p className="muted">{data.blocked ?? 'No more opted-in suppliers are available in your cluster.'}</p>}
      {data.checks.length > 0 && <div className="stack">
        {data.checks.map(item => <div className="match-facts" key={item.id}>
          <strong>{item.supplier}</strong><Badge value={item.state} />
          {item.state === 'PENDING' && <p>Reply by <Deadline value={item.expires_at} /></p>}
        </div>)}
        <button className="button secondary" onClick={openOffers}>Review supplier offers</button>
      </div>}
    </>}</Resource>
    <Notice error={action.error} message={action.message} />
  </section>;
}

export function ShelfCheckCard({ item, refresh, stale = false }) {
  const action = useAction(refresh);
  const [reply, setReply] = useState(false);
  const [form, setForm] = useState({ counted: item.quantity, condition: 'NEW', availableFrom: localInput(), estimatedArrival: '', handoffMethod: 'PICKUP',
    location: '', note: '', attested: false });
  const field = name => ({ value: form[name], onChange: event => setForm({ ...form, [name]: event.target.value }) });
  function submit(event) {
    event.preventDefault();
    if (stale) return;
    const { availableFrom: readyInput, estimatedArrival: arrivalInput } = event.currentTarget.elements;
    if (!validateLocalDate(readyInput)) { readyInput.reportValidity(); return; }
    if (!validateLocalDate(arrivalInput, { after: form.availableFrom })) { arrivalInput.reportValidity(); return; }
    action.confirm(() => api(`/supplier/shelf-checks/${item.id}`, {
      method: 'PATCH', body: {
        decision: 'FOUND', quantity: item.quantity, countedUnreservedQuantity: Number(form.counted), condition: form.condition,
        availableFrom: new Date(form.availableFrom).toISOString(), handoffMethod: form.handoffMethod,
        estimatedArrival: form.estimatedArrival ? new Date(form.estimatedArrival).toISOString() : null,
        note: form.note.trim() || null, attested: form.attested,
        stock: item.listing_id ? { source: 'EXISTING', inventoryId: item.listing_id } : { source: 'NEW', location: form.location }
      }
    }), 'Request-scoped offer sent.');
  }
  return <article className="match-card">
    <div className="match-heading"><div><div className="badge-row"><Badge value={item.urgency} /><Badge value={item.state} /><span className="badge badge-neutral">Local shelf check</span></div><h3>{item.manufacturer} {item.part_number}</h3>
      <p className="muted">{item.requester} · {item.quantity} pieces · Handoff required by {dateTime(item.required_by)}</p></div></div>
    {item.state === 'PENDING' && <p className="muted">Reply by <Deadline value={item.expires_at} /></p>}
    <SpecList category={item.category} specs={item.specs} />
    {item.state === 'PENDING' && item.missing_specs?.length > 0 && <p className="warn-text">Physically verify and complete the listing's missing specifications: {item.missing_specs.join(', ')}.</p>}
    {item.state === 'PENDING' && item.conflicting_specs?.length > 0 && <p className="error-text">Listing conflicts: {item.conflicting_specs.join('; ')}. Verify and correct the record in Inventory before sending stock.</p>}
    {item.state === 'PENDING' && <div className="offer-actions">
      {!reply && <button className="button primary" disabled={stale || item.conflicting_specs?.length > 0} onClick={() => setReply(true)}>Reply with stock</button>}
      <button className="button secondary" disabled={stale || action.pending} onClick={() => action.confirm(
        () => api(`/supplier/shelf-checks/${item.id}`, { method: 'PATCH', body: { decision: 'UNAVAILABLE' } }),
        'Unavailable reply sent.')}>Reply unavailable</button>
    </div>}
    {item.state === 'PENDING' && reply && <form className="inline-form" onSubmit={submit}>
      <p className="muted">{item.listing_id ? 'Use your existing exact piece listing. This offer goes only to the requesting factory.'
        : 'Create a private piece record. Only this requesting factory will see the offer.'}</p>
      <div className="form-grid">
        <Field label="Unreserved pieces counted"><input type="number" required min={item.quantity} max={1000000} {...field('counted')} /></Field>
        <Field label="Condition"><select {...field('condition')}><SelectOptions items={conditions} /></select></Field>
        <Field label="Ready for handoff from"><input name="availableFrom" type="datetime-local" required value={form.availableFrom} onChange={event => { validateLocalDate(event.target); validateLocalDate(event.target.form.elements.estimatedArrival, { after: event.target.value }); field('availableFrom').onChange(event); }} /></Field>
        <Field label="Estimated arrival (optional)" hint="Supplier estimate, including transport."><input name="estimatedArrival" type="datetime-local" min={form.availableFrom} value={form.estimatedArrival} onChange={event => { validateLocalDate(event.target, { after: form.availableFrom }); field('estimatedArrival').onChange(event); }} /></Field>
        <Field label="Handoff method"><select {...field('handoffMethod')}><SelectOptions items={['PICKUP', 'DELIVERY', 'EITHER']} /></select></Field>
        {!item.listing_id && <Field label="Stock location"><input required maxLength={140} {...field('location')} /></Field>}
        <Field label="Pickup note (optional)"><input maxLength={600} {...field('note')} /></Field>
      </div>
      <label className="check-field"><input type="checkbox" required checked={form.attested}
        onChange={event => setForm({ ...form, attested: event.target.checked })} />
      I checked the manufacturer, exact part number and requested specifications against the stock on the shelf.</label>
      <button className="button primary" disabled={stale || action.pending || item.conflicting_specs?.length > 0}><ShieldCheck size={16} /> Send private offer</button>
    </form>}
    <Notice error={action.error} message={action.message} />
  </article>;
}

export function SupplierShelfCheckSettings() {
  const settings = useResource('/supplier/shelf-check-settings');
  const action = useAction(settings.refresh);
  return <section className="surface">
    <SectionTitle title="Local shelf checks" text="Reply to named factories looking for exact stock beyond the shared inventory." />
    <div className="form-section"><Resource resource={settings}>{data => <>
      <label className="check-field"><input type="checkbox" checked={data.enabled} disabled={action.pending}
        onChange={event => action.confirm(() => api('/supplier/shelf-check-settings', {
          method: 'PATCH', body: { enabled: event.target.checked }
        }))} /> Accept new shelf checks from factories in this cluster</label>
      <details><summary>Supplier capabilities and operating hours</summary>
        <form className="inline-form" onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          action.confirm(() => api('/supplier/shelf-check-settings', { method: 'PATCH', body: {
            enabled: data.enabled, capabilityCategories: values.getAll('capability'), workingHours: String(values.get('hours')).trim() || null
          } }), 'Supplier profile saved.');
        }}><p className="muted">Help factories choose which nearby supplier to contact. These details are shared with requesting factories when opted in.</p>
          <div className="form-grid">{Object.entries(categories).map(([key, category]) => <label className="check-field" key={key}>
            <input name="capability" type="checkbox" value={key} defaultChecked={data.capabilityCategories.includes(key)} />{category.label}</label>)}</div>
          <Field label="Operating hours (optional)"><input name="hours" maxLength={140} defaultValue={data.workingHours ?? ''} placeholder="Mon–Sat, 08:00–18:00 IST" /></Field>
          <button className="button secondary" disabled={action.pending}>Save supplier profile</button>
        </form>
      </details></>}</Resource><Notice error={action.error} message={action.message} /></div>
  </section>;
}
