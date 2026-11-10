import { AlertTriangle, CheckCircle2, RefreshCw, Save, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import PageHeader from '../components/PageHeader.jsx';

const editableRoles = ['manager', 'staff'];

export default function SettingsPage() {
  const [catalog, setCatalog] = useState([]);
  const [rolePermissions, setRolePermissions] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api('/settings');

      setCatalog(data.permissionCatalog);
      setRolePermissions(data.rolePermissions);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function toggle(role, permissionKey) {
    setRolePermissions((current) => ({
      ...current,
      [role]: {
        ...current[role],
        [permissionKey]: !current[role]?.[permissionKey],
      },
    }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const data = await api('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ rolePermissions: { manager: rolePermissions.manager, staff: rolePermissions.staff } }),
      });

      setCatalog(data.permissionCatalog);
      setRolePermissions(data.rolePermissions);
      setNotice('Settings saved. Users may need to refresh or sign in again to see permission changes.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page settings-page">
      <PageHeader eyebrow="Admin controls" title="Role permissions" description="Control access to BY AIR DELIVERY REQUESTS for existing employee roles." actions={<button className="icon-button bordered" onClick={load} title="Refresh settings"><RefreshCw size={18} /></button>} />
      {error && <div className="notice"><AlertTriangle size={17} />{error}<button onClick={() => setError('')}><X size={16} /></button></div>}
      {notice && <div className="notice success"><CheckCircle2 size={17} />{notice}<button onClick={() => setNotice('')}><X size={16} /></button></div>}
      {loading ? <div className="loading-state"><RefreshCw className="spin" />Loading settings…</div> : (
        <form onSubmit={save}>
          <section>
            <article className="settings-card permission-card">
              <div className="section-title"><ShieldCheck size={20} /><div><h2>Role permissions</h2><p>Admin permissions are locked for safety. Manager and Staff permissions can be adjusted.</p></div></div>
              <div className="permission-table">
                <div className="permission-row permission-head"><span>Permission</span>{editableRoles.map((role) => <b key={role}>{role}</b>)}</div>
                {catalog.map((permission) => (
                  <div className="permission-row" key={permission.key}>
                    <span><strong>{permission.label}</strong><small>{permission.description}</small></span>
                    {editableRoles.map((role) => (
                      <label className="switch" key={`${role}-${permission.key}`}>
                        <input
                          type="checkbox"
                          checked={Boolean(rolePermissions[role]?.[permission.key])}
                          disabled={permission.key === 'air.create' && role !== 'staff'}
                          onChange={() => toggle(role, permission.key)}
                        />
                        <em />
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </article>
          </section>
          <div className="settings-actions"><button className="primary-button" disabled={saving}><Save size={17} />{saving ? 'Saving…' : 'Save settings'}</button></div>
        </form>
      )}
    </div>
  );
}
