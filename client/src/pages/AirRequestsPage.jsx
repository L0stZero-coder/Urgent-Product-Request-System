import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import PageHeader from '../components/PageHeader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRealtime } from '../context/RealtimeContext.jsx';
import './AirRequestsPage.css';

const blank = { product: '', specification: '', quantity: '', reason: '', notes: '' };
const statusLabel = { pending: 'Pending', completed: 'Completed' };
const historyLabel = { submitted: 'Submitted', status_changed: 'Status changed', duplicate_linked: 'Duplicate linked' };

function time(value) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London',
  }).format(new Date(value));
}

function date(value) {
  return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Europe/London' }).format(new Date(value));
}

function RequestCard({ request, manage, refresh }) {
  const [history, setHistory] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { airRequestRevision } = useRealtime();

  useEffect(() => {
    if (!showHistory) return undefined;
    const controller = new AbortController();
    api(`/air-requests/${request.id}/history`, { signal: controller.signal })
      .then((result) => setHistory(result.history))
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [request.id, showHistory, airRequestRevision]);

  async function changeStatus(event) {
    setBusy(true);
    setError('');
    try {
      await api(`/air-requests/${request.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: event.target.value, previousStatus: request.status }),
      });
    } catch (failure) {
      setError(failure.message);
    } finally {
      refresh();
      setBusy(false);
    }
  }

  return (
    <article className={`air-card air-card--${request.status}`}>
      <div className="air-card-heading">
        <span>#{request.id}</span>
        <span className={`air-status air-status--${request.status}`}>{statusLabel[request.status]}</span>
      </div>
      <h3>{request.product}</h3>
      <p>{request.specification} · Qty {request.quantity}</p>
      <p>{request.reason}</p>
      {request.notes && <p><strong>Notes</strong> {request.notes}</p>}
      {Boolean(request.duplicate) && <span className="air-duplicate">Duplicate request</span>}
      <small>{request.staffName} · {time(request.submittedAt)}</small>
      <small>Last status update by {request.statusChangedBy} · {time(request.statusChangedAt)}</small>
      {manage && (
        <div className="air-card-actions">
          <label>Status
            <select value={request.status} onChange={changeStatus} disabled={busy} aria-label={`Status for request ${request.id}`}>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
            </select>
          </label>
          <button className="secondary-button" type="button" aria-expanded={showHistory} onClick={() => {
            setError('');
            setShowHistory(!showHistory);
          }}>{showHistory ? 'Hide activity' : 'Activity'}</button>
        </div>
      )}
      {error && <p role="alert" className="air-error">{error}</p>}
      {manage && showHistory && (
        <ul className="air-history">
          {history ? history.map((item) => (
            <li key={item.id}>
              <strong>{historyLabel[item.action]}</strong>
              {item.newStatus && <span> · {item.previousStatus && `${statusLabel[item.previousStatus]} → `}{statusLabel[item.newStatus]}</span>}
              <small>{item.actorName && `${item.actorName} · `}{time(item.occurredAt)}</small>
            </li>
          )) : <li>{error ? 'Activity could not be loaded.' : 'Loading activity…'}</li>}
        </ul>
      )}
    </article>
  );
}

export default function AirRequestsPage() {
  const { hasPermission } = useAuth();
  const { airRequestRevision } = useRealtime();
  const canCreate = hasPermission('air.create');
  const manage = hasPermission('air.manage');
  const [board, setBoard] = useState(null);
  const [version, setVersion] = useState(0);
  const [boardError, setBoardError] = useState('');
  const [filters, setFilters] = useState({ product: '', staff: '', status: '', from: '', to: '', duplicates: false });
  const [form, setForm] = useState(null);
  const [warning, setWarning] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const dialog = useRef(null);
  const submission = useRef(null);
  const refresh = () => setVersion((current) => current + 1);

  useEffect(() => {
    const controller = new AbortController();
    api('/air-requests', { signal: controller.signal })
      .then((result) => { setBoard(result); setBoardError(''); })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setBoardError(error.message);
          if ([401, 403].includes(error.status)) setBoard(null);
        }
      });
    return () => controller.abort();
  }, [airRequestRevision, version]);

  useEffect(() => {
    if (warning && !dialog.current.open) dialog.current.showModal();
    if (!warning && dialog.current.open) dialog.current.close();
  }, [warning]);

  function closeForm() {
    setWarning(null);
    setForm(null);
    setFormError('');
    submission.current = null;
  }

  async function submit(confirmation) {
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      if (!submission.current) {
        submission.current = { ...form, quantity: Number(form.quantity), submissionKey: crypto.randomUUID() };
      }
      await api('/air-requests', {
        method: 'POST',
        body: JSON.stringify({ ...submission.current, confirmation }),
      });
      closeForm();
      refresh();
    } catch (error) {
      if (error.body?.code === 'AIR_DUPLICATE') {
        setWarning(error.body);
      } else {
        setWarning(null);
        setFormError(error.message);
      }
    } finally {
      setSaving(false);
    }
  }

  const requests = board?.requests ?? [];
  const pending = requests.filter((request) => request.status === 'pending').length;
  const visible = new Map();
  const search = filters.product.trim().toLowerCase();
  for (const request of requests) {
    if (search && !`${request.product} ${request.specification}`.toLowerCase().includes(search)) continue;
    if (filters.status && request.status !== filters.status) continue;
    if (manage && filters.duplicates && !request.duplicate) continue;
    const submitted = date(request.submittedAt);
    if ((filters.from && submitted < filters.from) || (filters.to && submitted > filters.to)) continue;
    if (!visible.has(request.staffId)) visible.set(request.staffId, []);
    visible.get(request.staffId).push(request);
  }

  function filter(event) {
    const { name, type, value, checked } = event.target;
    setFilters((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  }

  return (
    <section className="air-page">
      <PageHeader eyebrow="Warehouse purchasing" title="BY AIR DELIVERY REQUESTS"
        description="Track urgent products for air delivery across the warehouse."
        actions={canCreate && !form && <button className="primary-button" type="button" onClick={() => setForm(blank)}>New request</button>} />
      {canCreate && form && (
        <form className="air-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <h2>New request</h2>
          <fieldset disabled={saving}>
            {[
              ['product', 'Product name', 160], ['specification', 'Model or specification', 160],
              ['quantity', 'Required quantity'], ['reason', 'Reason for urgency', 1000], ['notes', 'Additional notes', 2000],
            ].map(([key, label, maxLength]) => {
              const props = {
                value: form[key], required: key !== 'notes', maxLength,
                onChange: (event) => {
                  submission.current = null;
                  setForm({ ...form, [key]: event.target.value });
                },
              };
              return <label key={key}>{label}{key === 'reason' || key === 'notes' ? <textarea {...props} /> :
                <input {...props} type={key === 'quantity' ? 'number' : 'text'}
                  min={key === 'quantity' ? 1 : undefined} max={key === 'quantity' ? 2147483647 : undefined} />}</label>;
            })}
            <div className="air-form-actions">
              <button className="secondary-button" type="button" onClick={closeForm}>Cancel</button>
              <button className="primary-button" type="submit">{saving ? 'Submitting…' : 'Submit request'}</button>
            </div>
          </fieldset>
          {formError && <p role="alert" className="air-error">{formError}</p>}
        </form>
      )}
      <dialog ref={dialog} className="air-dialog" aria-labelledby="air-warning-title" onCancel={(event) => {
        event.preventDefault();
        if (!saving) closeForm();
      }}>
        <h2 id="air-warning-title">Duplicate Product Request Detected</h2>
        <p>{warning?.message}</p>
        <div className="air-form-actions">
          <button className="secondary-button" type="button" autoFocus disabled={saving} onClick={closeForm}>No – Cancel Request</button>
          <button className="primary-button" type="button" disabled={saving} onClick={() => submit(warning.confirmation)}>Yes – Submit Request Anyway</button>
        </div>
      </dialog>
      {boardError && <p className="air-error" role="alert">{boardError} <button type="button" onClick={refresh}>Retry</button></p>}
      {!board && !boardError && <p>Loading requests…</p>}
      {board && (
        <>
          <dl className="air-summary">
            <div><dt>Total requests</dt><dd>{requests.length}</dd></div>
            <div><dt>Pending</dt><dd>{pending}</dd></div>
            <div><dt>Completed</dt><dd>{requests.length - pending}</dd></div>
          </dl>
          <div className="air-filters">
            <label>Search products<input name="product" type="search" value={filters.product} onChange={filter} placeholder="Product or model" /></label>
            <label>Staff member<select name="staff" value={filters.staff} onChange={filter}>
              <option value="">All staff</option>
              {board.staff.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select></label>
            <label>Status<select name="status" value={filters.status} onChange={filter}>
              <option value="">All statuses</option><option value="pending">Pending</option><option value="completed">Completed</option>
            </select></label>
            <label>From<input name="from" type="date" max={filters.to || undefined} value={filters.from} onChange={filter} /></label>
            <label>To<input name="to" type="date" min={filters.from || undefined} value={filters.to} onChange={filter} /></label>
            {manage && <label className="air-check"><input name="duplicates" type="checkbox" checked={filters.duplicates} onChange={filter} /> Duplicates only</label>}
          </div>
          <div className="air-board" aria-label="Staff request columns" tabIndex={0}>
            {board.staff.filter((staff) => !filters.staff || String(staff.id) === filters.staff).map((staff) => (
              <section key={staff.id} className="air-column" aria-label={staff.name}>
                <header><h2>{staff.name}</h2><span>{visible.get(staff.id)?.length ?? 0}</span></header>
                {visible.get(staff.id)?.map((request) => <RequestCard key={request.id} request={request} manage={manage} refresh={refresh} />)
                  ?? <p className="air-empty">No matching requests</p>}
              </section>
            ))}
            {!board.staff.length && <p>No staff columns to display.</p>}
          </div>
        </>
      )}
    </section>
  );
}
