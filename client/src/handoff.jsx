import { useState } from 'react';
import { api, useAction } from './api.js';
import { Field, Notice } from './ui.jsx';

export function HandoffIssue({ item, refresh, supplier = false, stale = false }) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const [returned, setReturned] = useState('');
  const action = useAction(refresh);
  const open = item.state === 'DISPUTED';
  const resolving = open && supplier;
  function submit(event) {
    event.preventDefault();
    const body = resolving
      ? { action: 'RECONCILED', reason: reason.trim(), returnedQuantity: Number(returned) }
      : { action: 'DISPUTED', reason: reason.trim() };
    action.confirm(() => api(`/reservations/${item.id}`, { method: 'PATCH', body }),
      resolving ? 'Handoff reconciled and sourcing reopened.' : 'Handoff issue recorded. The stock remains held.')
      .then(result => { if (result) { setReason(''); setReporting(false); } });
  }
  return <>
    {item.handoff_reference && <p className="muted">Handoff reference · {item.handoff_reference}</p>}
    {item.receipt_evidence && <p className="muted">Factory receipt note · {item.receipt_evidence}</p>}
    {item.issue_reason && <p className={open ? 'warn-text' : 'muted'}>Reported issue · {item.issue_reason}</p>}
    {item.state === 'RECONCILED' && <p className="muted">{item.returned_quantity} of {item.quantity} pieces returned. {item.reconciliation_note}</p>}
    {open && <p className="warn-text">All {item.quantity} pieces stay held until full receipt or supplier reconciliation.</p>}
    {item.state === 'DISPATCHED' && !reporting && <div className="offer-actions">
      <button className="button secondary" disabled={stale} onClick={() => setReporting(true)}>Report handoff issue</button></div>}
    {(resolving || (reporting && item.state === 'DISPATCHED')) && <form className="inline-form" onSubmit={submit}>
      {resolving && <Field label="Pieces physically returned" hint="Unrecovered pieces will be deducted from recorded stock.">
        <input required type="number" min={0} max={item.quantity} value={returned} onChange={event => setReturned(event.target.value)} /></Field>}
      <Field label={resolving ? 'Reconciliation note' : 'Handoff issue reason'}>
        <textarea required maxLength={300} value={reason} onChange={event => setReason(event.target.value)} /></Field>
      <button className="button primary" disabled={stale || action.pending || !reason.trim()}>
        {resolving ? 'Reconcile and reopen sourcing' : 'Submit handoff issue'}</button>
    </form>}
    <Notice error={action.error} message={action.message} />
  </>;
}

export function CancelReservation({ item, refresh, supplier = false, stale = false }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const action = useAction(refresh);
  if (item.state === 'CANCELLED') return <p className="muted">{item.cancelled_by_role ? `${item.cancelled_by_role === 'SUPPLIER' ? 'Supplier' : 'Factory'} cancelled` : 'Reservation cancelled'}{item.cancellation_reason ? ` · ${item.cancellation_reason}` : ''}. {item.cancelled_by_role === 'SUPPLIER' && 'Fresh supplier confirmation is required.'}</p>;
  if (!['RESERVED', 'READY'].includes(item.state)) return null;
  return <>
    {open ? <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      if (!stale) action.confirm(() => api(`/reservations/${item.id}`, { method: 'PATCH', body: { action: 'CANCELLED', reason: reason.trim() || null } }), 'Reservation cancelled and stock released.');
    }}><p className="warn-text">Release all {item.quantity} held pieces and reopen sourcing.</p>
      <Field label={supplier ? 'Cancellation reason' : 'Cancellation reason (optional)'}><textarea maxLength={300} required={supplier} value={reason} onChange={event => setReason(event.target.value)} /></Field>
      <div className="offer-actions"><button className="button secondary" disabled={stale || action.pending || (supplier && !reason.trim())}>Confirm cancellation</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>Keep reservation</button></div>
      <Notice error={action.error} /></form>
      : <button className="button secondary" disabled={stale} onClick={() => setOpen(true)}>Cancel reservation</button>}
  </>;
}

export function ConfirmReceipt({ item, refresh, stale = false }) {
  const [open, setOpen] = useState(false);
  const [evidence, setEvidence] = useState('');
  const action = useAction(refresh);
  if (!['DISPATCHED', 'DISPUTED'].includes(item.state)) return null;
  return <>{open ? <div className="inline-form"><p>Confirm only when all {item.quantity} pieces are physically received. This completes the stock reservation.</p>
    <Field label="Receipt evidence or note (optional)" hint="For example, a delivery note number or condition of the received parts."><textarea maxLength={300} value={evidence} onChange={event => setEvidence(event.target.value)} /></Field>
    <div className="offer-actions"><button className="button primary" disabled={stale || action.pending}
      onClick={() => action.confirm(() => api(`/reservations/${item.id}`, { method: 'PATCH', body: { action: 'RECEIVED', receiptEvidence: evidence.trim() || null } }), 'Part receipt recorded.')}>Confirm all {item.quantity} pieces received</button>
      <button className="button secondary" onClick={() => setOpen(false)}>Go back</button></div><Notice error={action.error} /></div>
    : <button className="button primary" disabled={stale} onClick={() => setOpen(true)}>Confirm receipt</button>}</>;
}
