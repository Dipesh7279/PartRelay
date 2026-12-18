import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Activity, ArrowDownToLine, ArrowLeft, ArrowRight, Check, CircleAlert, ClipboardList, Clock3, Factory,
  History, MapPin, PackageCheck, Plus, Radio, Search, ShieldCheck, Truck, Zap } from 'lucide-react';
import { categories, demoIdentity, unlistedDemoIdentity, urgencies } from '../../shared/parts.js';
import { api, useAction, useResource } from './api.js';
import { CancelReservation, ConfirmReceipt, HandoffIssue } from './handoff.jsx';
import { FactoryShelfChecks } from './shelf-checks.jsx';
import {
  Badge, Deadline, Empty, Field, Metric, Notice, PageTitle, Resource, SectionTitle, SelectOptions, SpecFields, SpecList,
  dateShort, dateTime, duration, fieldError, label, localInput, money, specPayload, validateLocalDate
} from './ui.jsx';

const activeStates = ['OPEN', 'AWAITING_CONFIRMATION', 'SOURCING_IN_PROGRESS'];
const canSource = ['OPEN', 'AWAITING_CONFIRMATION'];
const activeReservation = ['RESERVED', 'READY', 'DISPATCHED', 'DISPUTED'];
const urgencyRank = { CRITICAL: 0, HIGH: 1, STANDARD: 2 };

function nextAction(request) {
  if (request.state === 'CANCELLED') return 'Closed';
  if (request.state === 'FULFILLED') return request.restart_at ? 'Restart recorded' : 'Record restart';
  if (request.state === 'SOURCING_IN_PROGRESS') return 'Track reservation';
  if (request.pending_count > 0) return 'Review supplier replies';
  return request.state === 'AWAITING_CONFIRMATION' ? 'Review offers or check shelves' : 'Find matching stock';
}

function RequestTable({ requests, recent = false }) {
  if (!requests.length) return <Empty title={recent ? 'No resolved requests yet' : 'No requests in this view'}
    text={recent ? 'Received parts will appear here.' : 'Create an emergency request to begin local sourcing.'} />;
  return <div className="table-scroll"><table><thead><tr><th>Request</th><th>Urgency</th><th>Status / next action</th><th>{recent ? 'Received' : 'Handoff required by'}</th><th><span className="sr-only">Open request</span></th></tr></thead>
    <tbody>{requests.map(request => <tr key={request.id}>
      <td><Link className="row-link" to={`/requests/${request.id}`}><small>PR-{String(request.id).padStart(3, '0')}</small>
        <strong>{request.description}</strong></Link><span className="table-sub">{request.manufacturer} {request.part_number} {request.part_number && '·'} {request.quantity} pieces</span></td>
      <td><Badge value={request.urgency} /></td><td><Badge value={request.state} /><span className="table-sub">{nextAction(request)}</span></td>
      <td className={activeStates.includes(request.state) && new Date(request.required_by) <= new Date() ? 'warn-text' : ''}>
        {recent ? dateShort(request.receipt_at) : activeStates.includes(request.state) ? <Deadline value={request.required_by} overdueLabel="Overdue" /> : dateTime(request.required_by)}</td>
      <td><Link to={`/requests/${request.id}`} className="table-arrow" aria-label={`Open ${request.description}`}><ArrowRight size={18} /></Link></td>
    </tr>)}</tbody></table></div>;
}

export function FactoryOverview({ user }) {
  const resource = useResource('/requests', { live: true });
  return <>
    <PageTitle eyebrow="FACTORY OPERATIONS" title="Sourcing overview" subtitle={`${user.organization} · ${user.cluster}`}
      actions={<Link to="/requests/new" className="button primary"><Plus size={18} /> New emergency request</Link>} />
    <div className="hero">
      <div><span className="hero-kicker"><Zap size={15} /> EMERGENCY SOURCING</span>
        <h2>Find the right part. Restart production faster.</h2>
        <p>Identify the part, confirm stock with nearby suppliers, and track handoff through receipt.</p></div>
      <div className="hero-chain" aria-label="Sourcing sequence">
        <span><Search size={19} /> Match</span><i /><span><Radio size={19} /> Confirm</span><i /><span><PackageCheck size={19} /> Receive</span>
      </div>
    </div>
    <Resource resource={resource}>{requests => {
      const active = requests.filter(request => activeStates.includes(request.state)).sort((a, b) =>
        urgencyRank[a.urgency] - urgencyRank[b.urgency] || new Date(a.required_by) - new Date(b.required_by));
      const resolved = requests.filter(request => request.state === 'FULFILLED');
      return <>
        <div className="metric-grid">
          <Metric title="Active requests" value={active.length} support="Open and in progress" Icon={ClipboardList} />
          <Metric title="Pending confirmations" value={requests.reduce((total, request) => total + (activeStates.includes(request.state) ? Number(request.pending_count) : 0), 0)}
            support="Awaiting supplier reply" Icon={Radio} tone="amber" />
          <Metric title="In handoff" value={requests.filter(request => request.state === 'SOURCING_IN_PROGRESS').length}
            support="Reserved through dispatch" Icon={Truck} tone="blue" />
          <Metric title="Parts received" value={resolved.length} support="Across your request history" Icon={PackageCheck} tone="green" />
        </div>
        <section className="surface"><SectionTitle title="Active emergency requests" text="Track part requirements and supplier replies." link="/requests" />
          <RequestTable requests={active.slice(0, 6)} /></section>
        <section className="surface"><SectionTitle title="Recently resolved" link="/requests?view=resolved" />
          <RequestTable requests={resolved.slice(0, 3)} recent /></section>
      </>;
    }}</Resource>
  </>;
}

export function Requests() {
  const resource = useResource('/requests', { live: true });
  const [query, setQuery] = useSearchParams();
  const view = query.get('view') ?? 'all';
  const [search, setSearch] = useState('');
  return <>
    <PageTitle eyebrow="FACTORY OPERATIONS" title="Emergency requests" subtitle="Track your organization’s sourcing requests and receipt history."
      actions={<Link className="button primary" to="/requests/new"><Plus size={17} /> New emergency request</Link>} />
    <section className="surface">
      <div className="filters"><label className="search-field"><Search size={17} /><input type="search" aria-label="Search requests" placeholder="Search requests" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <select aria-label="Request status filter" value={view} onChange={event => setQuery({ view: event.target.value })}>
          <option value="all">All requests</option><option value="active">Active requests</option><option value="resolved">Received requests</option><option value="cancelled">Cancelled requests</option>
        </select></div>
      <Resource resource={resource}>{requests => <RequestTable recent={view === 'resolved'} requests={requests.filter(request => {
        const found = [request.description, request.part_number, request.manufacturer, `PR-${String(request.id).padStart(3, '0')}`].some(value => value?.toLowerCase().includes(search.toLowerCase()));
        return found && (view === 'all' || (view === 'active' && activeStates.includes(request.state))
          || (view === 'resolved' && request.state === 'FULFILLED') || (view === 'cancelled' && request.state === 'CANCELLED'));
      }).sort((a, b) => Number(activeStates.includes(b.state)) - Number(activeStates.includes(a.state))
        || (activeStates.includes(a.state) && activeStates.includes(b.state) ? urgencyRank[a.urgency] - urgencyRank[b.urgency] || new Date(a.required_by) - new Date(b.required_by) : 0))} />}</Resource>
    </section>
  </>;
}

export function NewRequest({ demo }) {
  const navigate = useNavigate();
  const action = useAction(result => navigate(`/requests/${result.id}?tab=matches`));
  const [category, setCategory] = useState('BEARING');
  const [specs, setSpecs] = useState({});
  const [fields, setFields] = useState({
    manufacturer: '', partNumber: '', description: '', quantity: '1', urgency: 'HIGH',
    requiredBy: localInput(new Date(Date.now() + 4 * 3600000)), downtimeHourlyCost: '', baselineHours: ''
  });
  const field = key => ({ value: fields[key], onChange: event => setFields({ ...fields, [key]: event.target.value }) });
  function submit(event) {
    event.preventDefault();
    const deadline = event.currentTarget.elements.requiredBy;
    if (!validateLocalDate(deadline, { future: true })) { deadline.reportValidity(); return; }
    const body = { ...fields, manufacturer: fields.manufacturer || null, partNumber: fields.partNumber || null,
      quantity: Number(fields.quantity), requiredBy: new Date(fields.requiredBy).toISOString(), category,
      downtimeHourlyCost: fields.downtimeHourlyCost === '' ? null : Number(fields.downtimeHourlyCost),
      baselineHours: fields.baselineHours === '' ? null : Number(fields.baselineHours), specs: specPayload(category, specs) };
    action.confirm(() => api('/requests', { method: 'POST', body }));
  }
  function fillDemo(unlisted = false) {
    setCategory('BEARING');
    setSpecs(unlisted ? {} : { boreMm: 25, outerMm: 52, widthMm: 15, seal: '2RS', clearance: 'C3' });
    const identity = unlisted ? unlistedDemoIdentity : demoIdentity;
    setFields({ ...fields, ...identity, description: unlisted ? 'Line 3 unlisted spindle spare' : 'Line 2 conveyor bearing', quantity: '4', urgency: 'CRITICAL',
      baselineHours: '24', downtimeHourlyCost: '18000' });
  }
  return <>
    <Link to="/requests" className="back-link"><ArrowLeft size={16} /> Emergency requests</Link>
    <PageTitle eyebrow="FACTORY OPERATIONS" title="New emergency request" subtitle="Enter the information you can verify from the part or its documentation."
      actions={demo && <>
        <button className="button secondary" onClick={() => fillDemo(true)}><Zap size={16} /> Fill unlisted-part demo</button>
        <button className="button secondary" onClick={() => fillDemo()}>Fill demo bearing</button>
      </>} />
    <form className="stack" onSubmit={submit}>
      <section className="surface form-section">
        <SectionTitle title="Part identification" text="Include meaningful suffixes and variants in the manufacturer part number." />
        <div className="form-grid">
          <Field label="Request description" error={fieldError(action.error, 'description')}><input required maxLength={240} placeholder="e.g. Line 2 conveyor bearing" {...field('description')} /></Field>
          <Field label="Category"><select value={category} onChange={event => { setCategory(event.target.value); setSpecs({}); }}>
            {Object.entries(categories).map(([key, item]) => <option value={key} key={key}>{item.label}</option>)}</select></Field>
          <Field label="Manufacturer"><input maxLength={80} {...field('manufacturer')} /></Field>
          <Field label="Manufacturer part number"><input maxLength={90} {...field('partNumber')} /></Field>
        </div>
        <h3>Technical specifications</h3>
        <SpecFields category={category} value={specs} onChange={(key, value) => setSpecs({ ...specs, [key]: value })} />
      </section>
      <section className="surface form-section"><SectionTitle title="Sourcing requirement" />
        <div className="form-grid">
          <Field label="Required quantity (pieces)" error={fieldError(action.error, 'quantity')}><input required type="number" min={1} max={1000000} {...field('quantity')} /></Field>
          <Field label="Urgency"><select {...field('urgency')}><SelectOptions items={urgencies} /></select></Field>
          <Field label="Handoff required by" hint="When the supplier must have the pieces ready. Transport and final receipt are tracked separately." error={fieldError(action.error, 'requiredBy')}><input name="requiredBy" required type="datetime-local" min={localInput()} value={fields.requiredBy} onChange={event => { validateLocalDate(event.target, { future: true }); field('requiredBy').onChange(event); }} /></Field>
        </div>
      </section>
      <section className="surface form-section"><SectionTitle title="Impact assumptions" text="Optional inputs for the estimated cost comparison." />
        <div className="form-grid">
          <Field label="Traditional sourcing time (hours)"><input type="number" min={0} max={999999.99} step=".01" {...field('baselineHours')} /></Field>
          <Field label="Estimated downtime cost (₹ per hour)"><input type="number" min={0} max={9999999999.99} step=".01" {...field('downtimeHourlyCost')} /></Field>
        </div>
      </section>
      <Notice error={action.error} />
      <div className="form-actions"><Link to="/requests" className="button secondary">Cancel</Link>
        <button disabled={action.pending} className="button primary"><Search size={17} /> {action.pending ? 'Creating request…' : 'Create request and find matches'}</button></div>
    </form>
  </>;
}

function MatchCard({ match, request, onChange, stale = false }) {
  const action = useAction(onChange);
  const [note, setNote] = useState('');
  const [verify, setVerify] = useState(false);
  const ask = () => action.confirm(
    () => api(`/requests/${request.id}/confirmations`, { method: 'POST', body: { inventoryId: match.id, verificationNote: note || null } }),
    'Stock confirmation requested.');
  return <article className="match-card">
    <div className="match-heading"><div><div className="badge-row"><Badge value={match.group} /><Badge value={match.offerState === 'PENDING' ? 'PENDING' : match.availability} /></div>
      <h3>{match.manufacturer} {match.partNumber}</h3><p className="muted">{match.supplier} · {match.cluster}</p></div>
      <span className="distance"><MapPin size={15} /> {match.distanceKm.toFixed(1)} km <small>straight-line</small></span></div>
    <div className="match-facts"><span><strong>{match.availableQuantity}</strong> {match.unit} recorded available</span>
      {match.confirmedQuantity !== null && <span><strong>{match.confirmedQuantity}</strong> supplier-confirmed</span>}
      <span className={match.stale ? 'warn-text' : ''}><Clock3 size={15} /> {match.stale ? 'Stale record' : 'Recent record'} · {dateTime(match.verifiedAt ?? match.updatedAt)}</span></div>
    <div className="match-reasons">
      <p>{match.reason}{match.physicalConfirmationRequired && match.canConfirm ? ' · Shelf check needed' : ''}</p>
      {match.matched.length > 0 && <p><Check size={15} /> Matched {match.matched.join(', ')}</p>}
      {match.missing.length > 0 && <p className="warn-text"><CircleAlert size={15} /> Missing {match.missing.join(', ')}</p>}
      {match.conflicts.map(conflict => <p className="error-text" key={conflict}><CircleAlert size={15} /> {conflict}</p>)}
      {match.queue === 'STOCK_UNIT' && <p className="warn-text">This listing uses {match.unit}. Request an explicit piece listing from the supplier.</p>}
      {match.availableFrom && <p className={match.lateReadiness ? 'warn-text' : ''}><Clock3 size={15} /> Ready for handoff {dateTime(match.availableFrom)}
        {match.lateReadiness ? ' · After the required time' : ''}</p>}
      {match.estimatedArrival && <p><Truck size={15} /> Supplier-estimated arrival {dateTime(match.estimatedArrival)}</p>}
    </div>
    {canSource.includes(request.state) && match.canConfirm && (match.group === 'B' ? (
      verify ? <form onSubmit={event => { event.preventDefault(); ask(); }} className="inline-form">
        <Field label="Technical verification note" hint="Record the evidence you used to verify interchangeability.">
          <textarea required minLength={8} maxLength={600} value={note} onChange={event => setNote(event.target.value)} />
        </Field>
        <button className="button secondary" disabled={stale || action.pending}><ShieldCheck size={16} /> Verify and request confirmation</button>
      </form> : <button className="button secondary" disabled={stale} onClick={() => setVerify(true)}><ShieldCheck size={16} /> Document technical verification</button>
    ) : <button className="button secondary" onClick={ask} disabled={stale || action.pending}><Radio size={16} /> Request stock confirmation</button>)}
    <Notice error={action.error} message={action.message} />
  </article>;
}

function ClusterMap({ items, distanceKey = 'distanceKm' }) {
  const suppliers = new Map();
  for (const item of items) {
    const previous = suppliers.get(item.supplier);
    const ready = item.on_time_full || item.queue === 'ON_TIME';
    const previousReady = previous?.on_time_full || previous?.queue === 'ON_TIME';
    if (!previous || (ready && !previousReady)) suppliers.set(item.supplier, item);
  }
  const unique = [...suppliers.values()].slice(0, 8);
  if (!unique.length) return null;
  const cx = 180;
  const cy = 85;
  const maxKm = Math.ceil(Math.max(10, ...unique.map(item => item[distanceKey] ?? 0)) / 10) * 10;
  const outerRadius = 74;
  return <section className="surface cluster-map-card">
    <SectionTitle title="Straight-line proximity schematic" text="Distance scale is proportional. Angles are schematic and do not represent directions or routes." />
    <div className="cluster-map-wrap">
      <svg className="cluster-map" viewBox="0 0 360 170" role="img" aria-label="Nagpur cluster proximity schematic">
        <circle cx={cx} cy={cy} r={outerRadius / 2} className="cluster-ring" />
        <circle cx={cx} cy={cy} r={outerRadius} className="cluster-ring" />
        <text x={cx + outerRadius / 2 + 3} y={cy - 2} className="cluster-ring-label">{maxKm / 2} km</text>
        <text x={cx + outerRadius + 3} y={cy - 2} className="cluster-ring-label">{maxKm} km</text>
        <circle cx={cx} cy={cy} r={7} className="cluster-factory" />
        <text x={cx} y={cy + 18} textAnchor="middle" className="cluster-node-label">Factory</text>
        {unique.map((item, index) => {
          const angle = (index / unique.length) * Math.PI * 2 - Math.PI / 3;
          const km = item[distanceKey] ?? 0;
          const radius = (km / maxKm) * outerRadius;
          const x = cx + Math.cos(angle) * radius;
          const y = cy + Math.sin(angle) * radius;
          const usable = item.on_time_full || item.queue === 'ON_TIME';
          return <g key={item.supplier}>
            <line x1={cx} y1={cy} x2={x} y2={y} className="cluster-link" />
            <circle cx={x} cy={y} r={5.5} className={usable ? 'cluster-node cluster-node-ready' : 'cluster-node'} />
            <title>{`${item.supplier} · ${km.toFixed(1)} km`}</title>
          </g>;
        })}
      </svg>
      <ul className="cluster-legend">
        {unique.map(item => <li key={item.supplier}>
          <span className={item.on_time_full || item.queue === 'ON_TIME' ? 'legend-dot ready' : 'legend-dot'} />
          <strong>{item.supplier}</strong>
          <small>{(item[distanceKey] ?? 0).toFixed(1)} km</small>
        </li>)}
      </ul>
    </div>
  </section>;
}

function Matches({ resource, request, refresh, stale = false }) {
  return <Resource resource={resource}>{matches => {
    if (!matches.length) return null;
    return <div className="stack">
      {[
      ['ON_TIME', 'Confirmed for handoff by the deadline'],
      ['LATE', 'Confirmed for handoff after the deadline'],
      ['SHELF_CHECK', 'Shelf check needed'],
      ['TECHNICAL_CHECK', 'Technical verification needed'],
      ['INSUFFICIENT', 'Confirmed quantity below the requirement'],
      ['UNAVAILABLE', 'Unavailable listings'],
      ['STOCK_UNIT', 'Other stock units'],
      ['INCOMPATIBLE', 'Incompatible candidates']
    ].map(([queue, title]) => {
      const items = matches.filter(match => match.queue === queue);
      return items.length ? <section key={queue} className="surface">
        <SectionTitle title={title} text={queue === 'INCOMPATIBLE' ? 'Known specification conflicts block reservation.' : undefined} />
        <div className="match-list">{items.map(match => <MatchCard key={match.id} match={match} request={request} onChange={refresh} stale={stale || resource.stale} />)}</div>
      </section> : null;
    })}<ClusterMap items={matches} distanceKey="distanceKm" /></div>;
  }}</Resource>;
}

function OfferCard({ offer, request, refresh, stale = false, recommended = false }) {
  const method = offer.handoff_method === 'DELIVERY' ? 'DELIVERY' : 'PICKUP';
  const [selection, setSelection] = useState(method);
  const [acceptedLate, setAcceptedLate] = useState(false);
  const submission = useRef(null);
  const action = useAction(refresh);
  const eligible = canSource.includes(request.state) && offer.can_fill;
  function reserve() {
    submission.current ??= { method: selection, key: crypto.randomUUID() };
    if (submission.current.method !== selection) submission.current = { method: selection, key: crypto.randomUUID() };
    action.confirm(() => api(`/requests/${request.id}/reservations`, { method: 'POST', body: {
      offerId: offer.id, quantity: request.quantity, handoffMethod: selection, idempotencyKey: submission.current.key,
      acceptLateReadiness: offer.late_readiness && acceptedLate
    } }), 'Stock reserved.');
  }
  return <article className={`match-card${recommended ? ' recommended-offer' : ''}`}>
    <div className="match-heading"><div><div className="badge-row"><Badge value={offer.state} />
      {offer.shelf_check_id && <Badge value="REQUEST_ONLY" />}{recommended && <span className="badge badge-green">Best full on-time handoff</span>}</div><h3>{offer.supplier}</h3>
      <p className="muted">{offer.manufacturer} {offer.part_number} · {offer.distance_km.toFixed(1)} km straight-line</p></div>
      {offer.state === 'CONFIRMED' && offer.unit_price !== null
        && <div className="offer-price"><strong>{money(offer.unit_price)}</strong><small>per unit</small></div>}</div>
    {offer.confirmed_quantity !== null && <dl className="spec-list"><div><dt>Declared quantity</dt><dd>{offer.confirmed_quantity}</dd></div>
      <div><dt>Condition</dt><dd>{label(offer.item_condition)}</dd></div><div><dt>Ready for handoff from</dt><dd>{dateTime(offer.available_from)}</dd></div>
      <div><dt>Handoff</dt><dd>{label(offer.handoff_method)}</dd></div><div><dt>Valid until</dt><dd>{dateTime(offer.expires_at)}</dd></div>
      <div><dt>Estimated arrival</dt><dd>{offer.estimated_arrival_at ? `${dateTime(offer.estimated_arrival_at)} (supplier estimate)` : 'Awaiting transport estimate'}</dd></div>
    </dl>}
    {offer.actionable && <p className="muted">Awaiting supplier reply by <Deadline value={offer.expires_at} /></p>}
    {offer.closed_at && <p className="muted">This confirmation has closed.{canSource.includes(request.state) && ' A fresh supplier confirmation is needed before reserving.'}</p>}
    {offer.late_readiness && <p className="warn-text">Ready for handoff after the required time of {dateTime(request.required_by)}.</p>}
    {offer.responder_name && <p className="muted">Supplier declaration by {offer.responder_name} · {dateTime(offer.responded_at)}</p>}
    {offer.supplier_note && <p className="detail-note">{offer.supplier_note}</p>}
    {offer.verifier_name && <p className="detail-note">Technical verification by {offer.verifier_name} · {dateTime(offer.verified_at)}<br />{offer.verification_note}</p>}
    {eligible && <div className="offer-actions">
      {offer.handoff_method === 'EITHER' && <Field label="Handoff method"><select value={selection} onChange={event => setSelection(event.target.value)}>
        <SelectOptions items={['PICKUP', 'DELIVERY']} /></select></Field>}
      {offer.late_readiness && <label className="check-field"><input type="checkbox" checked={acceptedLate}
        onChange={event => setAcceptedLate(event.target.checked)} />Accept late handoff readiness</label>}
      <button className="button primary" onClick={reserve} disabled={stale || action.pending || new Date(offer.expires_at) <= new Date() || (offer.late_readiness && !acceptedLate)}>
        <PackageCheck size={17} /> Reserve {request.quantity} pieces</button>
    </div>}
    {offer.state === 'CONFIRMED' && !eligible && canSource.includes(request.state) && <p className="warn-text">
      {offer.unit !== 'pcs' ? 'This offer needs a listing counted in pieces.' : 'Insufficient quantity for the full request.'}</p>}
    <Notice error={action.error} message={action.message} />
  </article>;
}

function FollowUpForm({ request, stale = false }) {
  const navigate = useNavigate();
  const action = useAction(result => navigate(`/requests/${result.id}?tab=matches`));
  const [deadline, setDeadline] = useState(localInput(new Date(Date.now() + 4 * 3600000)));
  return <form className="surface form-section" onSubmit={event => {
    event.preventDefault();
    const input = event.currentTarget.elements.requiredBy;
    if (!validateLocalDate(input, { future: true })) { input.reportValidity(); return; }
    action.confirm(() => api(`/requests/${request.id}/follow-up`, {
      method: 'POST', body: { requiredBy: new Date(deadline).toISOString() }
    }));
  }}>
    <SectionTitle title="Start a sourcing follow-up"
      text={`Keep the same part and ${request.quantity} pieces. A new deadline opens a linked attempt and closes this one.`} />
    <Field label="New required-by time"><input name="requiredBy" type="datetime-local" required min={localInput()}
      value={deadline} onChange={event => { validateLocalDate(event.target, { future: true }); setDeadline(event.target.value); }} /></Field>
    <div className="form-actions"><button className="button primary" disabled={stale || action.pending}>Start follow-up</button></div>
    <Notice error={action.error} />
  </form>;
}

function RequestProgress({ detail, refresh, stale = false }) {
  const action = useAction(refresh);
  const { request, reservations, chronology } = detail;
  const active = reservations.find(item => activeReservation.includes(item.state));
  return <div className="stack">
    <section className="surface"><SectionTitle title="Reservation and handoff" />
      {reservations.length ? <div className="match-list">{reservations.map(item => <article className="match-card" key={item.id}>
        <div className="match-heading"><div><Badge value={item.state} /><h3>{item.quantity} × {item.part_number}</h3>
          <p className="muted">{item.supplier} · {label(item.handoff_method)}</p></div></div>
        {activeReservation.includes(item.state) && <p className="match-facts"><MapPin size={16} /> {item.location}</p>}
        {['RESERVED', 'READY'].includes(item.state) && <p className="muted">Hold expires <Deadline value={item.expires_at} /></p>}
        <ConfirmReceipt item={item} refresh={refresh} stale={stale} />
        <CancelReservation item={item} refresh={refresh} stale={stale} />
        {['DISPATCHED', 'DISPUTED'].includes(item.state) && <p className="muted">Confirm receipt once all {item.quantity} pieces are in hand.</p>}
        <HandoffIssue item={item} refresh={refresh} stale={stale} />
      </article>)}</div> : <Empty title="No reservation yet" text="Select a valid supplier offer to reserve the full requested quantity." />}
    </section>
    {request.state === 'FULFILLED' && <section className="surface form-section"><SectionTitle title="Production restart" />
      {request.restart_at ? <p className="muted">Recorded {dateTime(request.restart_at)}.</p> : <>
        <p className="muted">Receipt recorded {dateTime(request.receipt_at)}. Record restart when production resumes.</p>
        <button className="button secondary" disabled={stale || action.pending} onClick={() => action.confirm(
          () => api(`/requests/${request.id}/restart`, { method: 'POST' }), 'Production restart recorded.')}><Factory size={17} /> Record production restart</button>
      </>}
    </section>}
    <Notice error={action.error} message={action.message} />
    <section className="surface"><SectionTitle title="Activity timeline" text={`Sourcing attempt ${chronology.attemptNumber}`} />
      {(chronology.previousId || chronology.nextId || chronology.originalReceiptMinutes !== null) && <div className="match-list">
        <div className="offer-actions">
          {chronology.previousId && <Link className="button secondary" to={`/requests/${chronology.previousId}`}>Previous attempt PR-{chronology.previousId}</Link>}
          {chronology.nextId && <Link className="button secondary" to={`/requests/${chronology.nextId}`}>Follow-up PR-{chronology.nextId}</Link>}
        </div>
        {chronology.originalReceiptMinutes !== null && <p className="muted">
          Original request to receipt · {duration(chronology.originalReceiptMinutes)}
          {chronology.attemptReceiptMinutes !== null && ` · This attempt to receipt ${duration(chronology.attemptReceiptMinutes)}`}
        </p>}
      </div>}
      <ol className="timeline">{detail.activity.map(item => {
        const simulatedAlert = item.event_type === 'ALERT_DISPATCH_SIMULATED';
        return <li key={item.id} className={simulatedAlert ? 'timeline-alert' : undefined}>
      <span className={`timeline-node${simulatedAlert ? ' timeline-node-alert' : ''}`}>
        {simulatedAlert ? <Radio size={15} /> : <History size={15} />}</span><div>
        {simulatedAlert && <span className="timeline-alert-label">SIMULATED ALERT</span>}
        <strong>{item.message}</strong>
        <p>{item.actor ?? 'System'} · {dateTime(item.created_at)}</p></div></li>;
      })}</ol></section>
    {!active && canSource.includes(request.state) && <button className="button quiet danger-button" disabled={stale || action.pending}
      onClick={() => { if (window.confirm('Close this emergency request and its pending supplier checks?')) action.confirm(() => api(`/requests/${request.id}/cancel`, { method: 'POST' }), 'Emergency request cancelled.'); }}>Cancel emergency request</button>}
  </div>;
}

const sourcingSteps = ['Specify', 'Match & Confirm', 'Reserve & Handoff', 'Receipt', 'Restart'];

function SourcingLifecycle({ request, reservations }) {
  let completed = 1;
  if (request.state === 'SOURCING_IN_PROGRESS') {
    completed = reservations.some(item => ['DISPATCHED', 'DISPUTED'].includes(item.state)) ? 3 : 2;
  }
  if (request.state === 'FULFILLED') completed = request.restart_at ? 5 : 4;
  const cancelled = request.state === 'CANCELLED';
  return <ol className="sourcing-steps" aria-label="Sourcing lifecycle" role="list">
    {sourcingSteps.map((step, index) => {
      const isComplete = index < completed;
      const current = index === completed && !cancelled;
      const status = isComplete ? 'Completed' : current ? 'Current' : cancelled ? 'Closed' : 'Upcoming';
      return <li key={step} data-status={status} aria-current={current ? 'step' : undefined}>
        <span className="sourcing-step-marker" aria-hidden="true">{isComplete ? <Check size={15} /> : index + 1}</span>
        <span className="sourcing-step-label"><strong>{step}</strong><small>{status}</small></span>
      </li>;
    })}
  </ol>;
}

export function RequestDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'progress';
  const resource = useResource(`/requests/${id}`, { live: true });
  const matches = useResource(`/requests/${id}/matches`, { live: tab === 'matches' });
  const refresh = () => { resource.refresh(); matches.refresh(); };
  return <>
    <Link to="/requests" className="back-link"><ArrowLeft size={16} /> Emergency requests</Link>
    <Resource resource={resource}>{detail => {
      const { request, offers, reservations } = detail;
      const hasFullOffer = offers.some(offer => offer.on_time_full);
      const bestOffer = offers.find(offer => offer.on_time_full);
      const confirmedOffers = offers.filter(offer => offer.state === 'CONFIRMED');
      const noConfirmedOfferCanFill = confirmedOffers.length > 0 && !confirmedOffers.some(offer => offer.can_fill);
      return <>
        <PageTitle eyebrow={`REQUEST PR-${String(request.id).padStart(3, '0')}`} title={request.description}
          subtitle={`${request.manufacturer ?? ''} ${request.part_number ?? categories[request.category].label} · ${request.quantity} pieces`}
          actions={<><Badge value={request.urgency} /><Badge value={request.state} />
            {canSource.includes(request.state) && tab === 'matches' && matches.data?.length === 0 && !resource.stale && !matches.stale && <a className="button primary" href="#local-shelf-check"><Radio size={16} /> Ask local supplier</a>}</>} />
        <SourcingLifecycle request={request} reservations={reservations} />
        <div className="surface request-summary"><div><small>Handoff required by</small><strong>{canSource.includes(request.state) || request.state === 'SOURCING_IN_PROGRESS' ? <Deadline value={request.required_by} overdueLabel="Overdue" /> : dateTime(request.required_by)}</strong></div>
          <div><small>Requested</small><strong>{dateTime(request.created_at)}</strong></div>
          {resource.lastUpdated && <div><small>Last updated</small><strong>{dateTime(resource.lastUpdated)}</strong></div>}
          {canSource.includes(request.state) && tab !== (hasFullOffer ? 'offers' : 'matches') && <button className="button primary" onClick={() => setParams({ tab: hasFullOffer ? 'offers' : 'matches' })}>
            {hasFullOffer ? 'Review full confirmed offer' : 'Continue sourcing'}</button>}
          <details><summary>Technical specification</summary><SpecList category={request.category} specs={request.specs} /></details></div>
        <div className="tabs" aria-label="Request views">
          {[['progress', 'Progress', Activity], ['matches', 'Matching inventory', Search], ['offers', `Supplier offers (${offers.length})`, Radio]].map(([key, text, Icon]) =>
            <button className={tab === key ? 'current' : ''} aria-pressed={tab === key} key={key} onClick={() => setParams({ tab: key })}><Icon size={17} /> {text}</button>)}
          <button className="refresh-tab" onClick={refresh} aria-label="Refresh request"><History size={16} /> Refresh</button>
        </div>
        {detail.chronology.canFollowUp && <FollowUpForm key={request.id} request={request} stale={resource.stale} />}
        {tab === 'matches' ? <>
          <Matches resource={matches} request={request} refresh={refresh} stale={resource.stale} />
          <FactoryShelfChecks key={id} request={request} refresh={refresh} stale={resource.stale} noMatches={matches.data?.length === 0} openOffers={() => setParams({ tab: 'offers' })} />
        </>
          : tab === 'offers' ? <div className="stack">
            <section className="surface"><SectionTitle title="Supplier offers"
            text="Compare verified quantities and readiness for handoff. A handoff time is the supplier’s estimate." />
            {canSource.includes(request.state) && !hasFullOffer && <div className="match-list"><p className="muted">
              {noConfirmedOfferCanFill
                ? `No single confirmed offer covers all ${request.quantity} pieces. Reservations require one supplier to cover the full request; quantities cannot be combined.`
                : offers.some(offer => offer.actionable) ? 'Supplier stock checks are in progress.' : 'You can check matching inventory or ask local suppliers to look on the shelf.'}
            </p><button className="button secondary" onClick={() => setParams({ tab: 'matches' })}>Review matching inventory</button></div>}
            {offers.length ? <div className="match-list">{offers.map(offer => <OfferCard key={offer.id} offer={offer} request={request} stale={resource.stale} recommended={canSource.includes(request.state) && offer.id === bestOffer?.id}
              refresh={() => { refresh(); setParams({ tab: 'progress' }); }} />)}</div>
              : <Empty title="No supplier offers" text="Supplier offers appear here when stock is confirmed." />}
          </section><ClusterMap items={offers} distanceKey="distance_km" /></div> : <RequestProgress detail={detail} refresh={refresh} stale={resource.stale} />}
      </>;
    }}</Resource>
  </>;
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  const safeText = /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safeText) ? `"${safeText.replace(/"/g, '""')}"` : safeText;
}

function exportImpactCsv(requests, demo) {
  const header = ['Request ID', 'Original Request ID', 'Attempt', 'Description', 'State', 'First Reply (min)', 'First Usable Offer (min)',
    'Handoff (min)', 'Attempt Receipt (min)', 'Original Receipt (min)', 'Received at (UTC)', 'Restarted at (UTC)', 'Original to Restart (min)',
    'Assumed Baseline (hours)', 'Assumed Downtime Cost (INR/hour)', 'Hypothetical Sourcing Delay Cost (INR)', 'Evidence type'];
  const lines = requests.map(item => [
    `PR-${String(item.id).padStart(3, '0')}`, `PR-${String(item.root_id).padStart(3, '0')}`, item.attempt_number, item.description, item.state,
    item.firstReplyMinutes ?? '', item.usableOfferMinutes ?? '', item.handoffMinutes ?? '',
    item.receiptMinutes ?? '', item.originalReceiptMinutes ?? '', item.receipt_at ?? '', item.restart_at ?? '', item.restartMinutes ?? '',
    item.baseline_hours ?? '', item.downtime_hourly_cost ?? '', item.estimatedAvoidedCost ?? '', demo ? 'Fictional simulation' : 'Recorded workflow; cost is hypothetical'
  ].map(csvCell).join(','));
  const blob = new Blob([[header.map(csvCell).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'partrelay-pilot-impact.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function Impact({ demo }) {
  const resource = useResource('/impact');
  return <>
    <PageTitle eyebrow="FACTORY OPERATIONS" title="Sourcing impact" subtitle="Operational timings from recorded request events."
      actions={resource.data?.requests?.length > 0 && <button className="button secondary"
        onClick={() => exportImpactCsv(resource.data.requests, demo)}><ArrowDownToLine size={16} /> Export pilot report (CSV)</button>} />
    {demo && <div className="notice notice-info"><CircleAlert size={19} /><div><strong>Controlled prototype simulation</strong>
      <p>Fictional scenarios and recorded application events. Financial estimates use entered assumptions.</p></div></div>}
    <Resource resource={resource}>{metrics => <>
      <div className="metric-grid">
        <Metric title="First usable offer" value={duration(metrics.averageUsableOfferMinutes)} support="Average to a full offer ready by deadline" Icon={Radio} tone="amber" />
        <Metric title="Time to handoff" value={duration(metrics.averageHandoffMinutes)} support="Average to first recorded handoff" Icon={ShieldCheck} />
        <Metric title="Time to receipt" value={duration(metrics.averageReceiptMinutes)} support="Average for received parts" Icon={Truck} tone="blue" />
        <Metric title="Requests resolved" value={metrics.resolved} support={`${metrics.restarted} production restarts recorded`} Icon={PackageCheck} tone="green" />
      </div>
      <div className="metric-grid">
        <Metric title="First supplier reply" value={duration(metrics.averageFirstReplyMinutes)} support="Average to a reply, including declines" Icon={Radio} />
        <Metric title="Completed response rate" value={metrics.completedResponseRate === null ? '—' : `${Math.round(metrics.completedResponseRate * 100)}%`}
          support={`${metrics.respondedCount} replies out of ${metrics.respondedCount + metrics.unansweredTimeoutCount} completed checks`} Icon={Activity} />
        <Metric title="Supplier declines" value={metrics.declinedCount} support="Supplier replied unavailable" Icon={CircleAlert} tone="amber" />
        <Metric title="Unanswered timeouts" value={metrics.unansweredTimeoutCount} support="Reply window elapsed" Icon={Clock3} tone="amber" />
        <Metric title="Pending checks" value={metrics.pendingCount} support="Open reply windows" Icon={Clock3} />
        <Metric title="System-closed checks" value={metrics.closedCount} support="Closed before a reply or timeout" Icon={CircleAlert} />
      </div>
      <section className="surface form-section">
        <SectionTitle title="Pilot measures" text="Counts and medians use the original request across linked attempts." />
        <dl className="spec-list">
          <div><dt>Original requests</dt><dd>{metrics.pilot.requestCount}</dd></div>
          <div><dt>Median to first usable offer</dt><dd>{duration(metrics.pilot.medianUsableOfferMinutes)} · n={metrics.pilot.usableOfferSamples}</dd></div>
          <div><dt>Median to receipt</dt><dd>{duration(metrics.pilot.medianReceiptMinutes)} · n={metrics.pilot.receiptSamples}</dd></div>
          <div><dt>Unresolved requests</dt><dd>{metrics.pilot.unresolvedCount}</dd></div>
          <div><dt>Unanswered checks</dt><dd>{metrics.unansweredTimeoutCount}</dd></div>
        </dl>
      </section>
      <section className="surface"><SectionTitle title="Request outcomes"
        text="Usable offers fill the whole request and are confirmed ready for handoff by the deadline." />
        {metrics.requests.length ? <div className="table-scroll"><table><thead><tr>
          <th>Request</th><th>First supplier reply</th><th>First usable offer</th><th>First handoff</th><th>Attempt to receipt</th><th>Original to receipt</th><th>Handoff to receipt</th><th>Original to restart</th>
        </tr></thead><tbody>{metrics.requests.map(request => <tr key={request.id}>
          <td><Link className="row-link" to={`/requests/${request.id}`}><strong>{request.description}</strong><small>Attempt {request.attempt_number}</small></Link></td>
          <td>{duration(request.firstReplyMinutes)}</td><td>{duration(request.usableOfferMinutes)}</td>
          <td>{duration(request.handoffMinutes)}</td><td>{duration(request.receiptMinutes)}</td><td>{duration(request.originalReceiptMinutes)}</td>
          <td>{duration(request.handoffToReceiptMinutes)}</td><td>{duration(request.restartMinutes)}</td>
        </tr>)}</tbody></table></div> : <Empty title="No measured requests yet" />}
        <p className="table-footnote">Sourcing time covers the request-to-receipt interval. Production restart is recorded separately.</p>
      </section>
      <section className="surface form-section">
        <details>
          <summary>Hypothetical cost comparison and assumptions</summary>
          <p className="muted">Hypothetical sourcing-delay cost = max(0, assumed baseline hours − original request-to-receipt hours) × assumed hourly cost. Real production downtime and savings require measured restart and baseline data.</p>
          <div className="table-scroll"><table><thead><tr><th>Request</th><th>Assumed baseline</th><th>Hourly assumption</th><th>Hypothetical sourcing-delay cost</th></tr></thead>
            <tbody>{metrics.requests.filter(request => request.baseline_hours !== null).map(request => <tr key={request.id}>
              <td>{request.description}</td><td>{request.baseline_hours} hr</td><td>{money(request.downtime_hourly_cost)}</td>
              <td>{money(request.estimatedAvoidedCost)}</td>
            </tr>)}</tbody></table></div>
        </details>
      </section>
    </>}</Resource>
  </>;
}
