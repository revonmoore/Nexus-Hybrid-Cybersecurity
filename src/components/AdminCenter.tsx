import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/database';
import { FilterBar } from '../NocFilter';

/* Admin console pieces. Everything shown here comes from the real API;
   the permission table mirrors the access rules enforced in server/index.cjs. */

export type Me = { id: string; name: string; email: string; role: string; mfa: boolean; status: string };

const ROLE_ORDER = ['SuperAdmin', 'SecurityAnalyst', 'Auditor', 'user'] as const;
export const ROLE_INFO: Record<string, { label: string; blurb: string }> = {
  SuperAdmin: { label: 'Super Admin', blurb: 'Full control: users, devices, policies and the audit trail.' },
  SecurityAnalyst: { label: 'Security Analyst', blurb: 'Creates and edits devices, incidents, policies and tickets.' },
  Auditor: { label: 'Auditor', blurb: 'Reads everything, plus the audit trail and record counts. Cannot change data.' },
  user: { label: 'Standard user', blurb: 'Views dashboards and opens support tickets.' },
};

const PERMS: [string, string[]][] = [
  ['View dashboards, devices, topology, metrics, incidents and policies', ['SuperAdmin', 'SecurityAnalyst', 'Auditor', 'user']],
  ['Open a support ticket', ['SuperAdmin', 'SecurityAnalyst', 'Auditor', 'user']],
  ['Add or edit devices, links, incidents and policy drafts', ['SuperAdmin', 'SecurityAnalyst']],
  ['Work the NOC queue, tickets and blocklist', ['SuperAdmin', 'SecurityAnalyst']],
  ['Download the incident report (CSV)', ['SuperAdmin', 'SecurityAnalyst', 'Auditor']],
  ['Read the audit trail', ['SuperAdmin', 'Auditor']],
  ['See database record counts', ['SuperAdmin', 'Auditor']],
  ['Switch a policy draft on or off', ['SuperAdmin']],
  ['Remove a device', ['SuperAdmin']],
  ['Change user roles and disable accounts', ['SuperAdmin']],
];

export function useMe(): Me | null | undefined {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    api('/auth/me')
      .then(d => {
        if (!live) return;
        const p = d.profile;
        setMe({ id: String(p.id), name: p.display_name, email: p.email, role: p.role === 'admin' ? 'SuperAdmin' : p.role, mfa: !!p.mfa_enabled, status: p.account_status });
      })
      .catch(() => live && setMe(null));
    return () => { live = false; };
  }, []);
  return me;
}

const roleLabel = (r: string) => ROLE_INFO[r]?.label ?? r;

export function AuthorityBanner({ me }: { me: Me | null | undefined }) {
  if (me === undefined) return <div className="ad-auth"><div className="ad-auth-main"><div className="ad-av">…</div><div><b>Checking your access…</b></div></div></div>;
  if (me === null)
    return (
      <div className="ad-auth ad-auth-guest">
        <div className="ad-auth-main">
          <div className="ad-av">?</div>
          <div><b>Not signed in</b><p>Sign in with a Security Analyst, Auditor or Super Admin account (top right) to use the administration tools.</p></div>
        </div>
      </div>
    );
  const allowed = PERMS.filter(([, r]) => r.includes(me.role));
  return (
    <div className="ad-auth">
      <div className="ad-auth-main">
        <div className="ad-av">{me.name.slice(0, 1).toUpperCase()}</div>
        <div>
          <b>{me.name}</b>
          <span className="ad-mail">{me.email}</span>
          <div className="ad-badges">
            <span className="ad-pill ad-role">{roleLabel(me.role)}</span>
            <span className={'ad-pill ' + (me.mfa ? 'ad-online' : 'ad-warning')}>{me.mfa ? 'MFA on' : 'MFA off'}</span>
            <span className={'ad-pill ' + (me.status === 'active' ? 'ad-online' : 'ad-offline')}>{me.status}</span>
          </div>
        </div>
      </div>
      <div className="ad-auth-scope">
        <div className="ad-meter" aria-label={`${allowed.length} of ${PERMS.length} administrative actions available`}>
          <i style={{ width: (allowed.length / PERMS.length) * 100 + '%' }} />
        </div>
        <b>{allowed.length} of {PERMS.length} actions available</b>
        <p>{ROLE_INFO[me.role]?.blurb}</p>
      </div>
    </div>
  );
}

/* ───────────── Users & access ───────────── */
type UserRow = { id: number | string; email: string; display_name: string; role: string; account_status: string; created_at: string };

export function UsersTab({ me }: { me: Me | null | undefined }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [rf, setRf] = useState('');
  const [sf, setSf] = useState('');
  const [us, setUs] = useState('newest');
  const [ud, setUd] = useState(true);
  const [busy, setBusy] = useState<string>('');

  const load = useCallback(() => {
    api('/admin/users').then(d => { setRows(d.rows); setErr(''); }).catch(e => { setRows([]); setErr((e as Error).message); });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function patch(u: UserRow, body: { role?: string; status?: string }, what: string) {
    setBusy(String(u.id)); setMsg(''); setErr('');
    try {
      await api('/admin/users/' + u.id, { method: 'PATCH', body: JSON.stringify(body) });
      setMsg(`${u.display_name}: ${what}.`);
      load();
    } catch (e) { setErr((e as Error).message); }
    setBusy('');
  }

  const list = rows ?? [];
  const shown = list
    .filter(u => (!rf || u.role === rf) && (!sf || u.account_status === sf) && (u.display_name + ' ' + u.email).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const c = us === 'name' ? String(a.display_name).localeCompare(String(b.display_name))
        : us === 'email' ? String(a.email).localeCompare(String(b.email))
        : us === 'role' ? (ROLE_ORDER as readonly string[]).indexOf(a.role) - (ROLE_ORDER as readonly string[]).indexOf(b.role)
        : Date.parse(String(a.created_at)) - Date.parse(String(b.created_at));
      return ud ? -c : c;
    });
  const count = (r: string) => list.filter(u => u.role === r).length;
  const disabled = list.filter(u => u.account_status === 'disabled').length;
  const isSuper = me?.role === 'SuperAdmin';

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="ad-kpis">
        <div><span>Accounts</span><b>{list.length}</b></div>
        {ROLE_ORDER.map(r => <div key={r}><span>{roleLabel(r)}</span><b>{count(r)}</b></div>)}
        <div><span>Disabled</span><b>{disabled}</b></div>
      </div>

      <section className="ad-card">
        <h2>User accounts</h2>
        <p>Change what an account may do, or switch it off. Every change is written to the audit trail. You cannot change your own role or status.</p>
        {!isSuper && <p className="ad-empty">Only a Super Admin can manage users. You are viewing this page as {me ? roleLabel(me.role) : 'a guest'}.</p>}
        {err && isSuper && <div role="alert" className="ad-alert">{err}</div>}
        {msg && <div role="status" className="ad-ok">{msg}</div>}
        {isSuper && (
          <>
            <FilterBar
              q={q} setQ={setQ} placeholder="Search name or email"
              selects={[
                { label: 'Role', value: rf, set: setRf, options: [['', 'All roles'], ...ROLE_ORDER.map((r): [string, string] => [r, roleLabel(r)])] },
                { label: 'Status', value: sf, set: setSf, options: [['', 'All statuses'], ['active', 'Active'], ['disabled', 'Disabled']] },
              ]}
              sorts={[['newest', 'Joined'], ['name', 'Name'], ['email', 'Email'], ['role', 'Role']]} sort={us} setSort={setUs} desc={ud} setDesc={setUd}
              shown={shown.length} total={shown.length} all={list.length} noun="accounts"
              active={!!(q || rf || sf)} onClear={() => { setQ(''); setRf(''); setSf(''); setUs('newest'); setUd(true); }}
            />
            {rows === null ? <p className="ad-empty">Loading accounts…</p> : shown.length === 0 ? <p className="ad-empty">No accounts match.</p> : (
              <div style={{ overflow: 'auto', maxHeight: 640 }}>
                <table>
                  <thead><tr>{['User', 'Email', 'Role', 'Status', 'Joined', ''].map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
                  <tbody>
                    {shown.map(u => {
                      const self = me && String(u.id) === me.id;
                      const off = u.account_status === 'disabled';
                      return (
                        <tr key={u.id}>
                          <td><b>{u.display_name}</b>{self && <span className="ad-pill ad-draft" style={{ marginLeft: 8 }}>You</span>}</td>
                          <td>{u.email}</td>
                          <td>
                            <select value={u.role} disabled={!!self || busy === String(u.id)} aria-label={`Role for ${u.display_name}`}
                              onChange={e => patch(u, { role: e.target.value }, `role set to ${roleLabel(e.target.value)}`)}>
                              {ROLE_ORDER.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                            </select>
                          </td>
                          <td><span className={'ad-pill ' + (off ? 'ad-offline' : 'ad-online')}>{u.account_status}</span></td>
                          <td className="ad-nowrap">{String(u.created_at).slice(0, 10)}</td>
                          <td>
                            <button className="ad-btn" disabled={!!self || busy === String(u.id)}
                              onClick={() => patch(u, { status: off ? 'active' : 'disabled' }, off ? 'account enabled' : 'account disabled')}>
                              {off ? 'Enable' : 'Disable'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/* ───────────── Roles & permissions ───────────── */
export function RolesTab({ me }: { me: Me | null | undefined }) {
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="ad-roles">
        {ROLE_ORDER.map(r => (
          <div key={r} className={'ad-role-card' + (me?.role === r ? ' mine' : '')}>
            <span className="ad-pill ad-role">{roleLabel(r)}</span>
            {me?.role === r && <em>Your role</em>}
            <p>{ROLE_INFO[r]!.blurb}</p>
            <b>{PERMS.filter(([, a]) => a.includes(r)).length} of {PERMS.length} actions</b>
          </div>
        ))}
      </div>
      <section className="ad-card">
        <h2>Permission table</h2>
        <p>What each role may do. These rules are enforced by the server, so hiding a button on this page never grants or removes access.</p>
        <div style={{ overflow: 'auto' }}>
          <table>
            <thead><tr><th>Action</th>{ROLE_ORDER.map(r => <th key={r} className="ad-c">{roleLabel(r)}</th>)}</tr></thead>
            <tbody>
              {PERMS.map(([cap, allowed]) => (
                <tr key={cap}>
                  <td>{cap}</td>
                  {ROLE_ORDER.map(r => <td key={r} className="ad-c">{allowed.includes(r) ? <span className="ad-yes" aria-label="allowed">✓</span> : <span className="ad-no" aria-label="not allowed">–</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ───────────── System status ───────────── */
const TABLES: [string, string][] = [
  ['security_events', 'Security incidents'], ['network_events', 'Network events'], ['system_activity', 'System activity'],
  ['visitor_sessions', 'Site visits'], ['nexus_sessions', 'Sign-in sessions'], ['profiles', 'User accounts'], ['audit_log', 'Audit log entries'],
];

export function SystemTab({ me }: { me: Me | null | undefined }) {
  const [health, setHealth] = useState<{ ok: boolean; ms: number; db?: string; mode?: string } | null>(null);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [countErr, setCountErr] = useState('');
  const [queue, setQueue] = useState<{ status: string; n: number }[] | null>(null);
  const [unresolved, setUnresolved] = useState<number | null>(null);
  const [at, setAt] = useState('');

  const load = useCallback(async () => {
    const t0 = performance.now();
    try { const h = await api('/health'); setHealth({ ok: h.status === 'online', ms: Math.round(performance.now() - t0), db: h.database, mode: h.mode }); }
    catch { setHealth({ ok: false, ms: 0 }); }
    try {
      const out: Record<string, number | null> = {};
      await Promise.all(TABLES.map(async ([k]) => { out[k] = Number((await api('/database/count?table=' + k)).count); }));
      setCounts(out); setCountErr('');
    } catch (e) { setCounts({}); setCountErr((e as Error).message); }
    try {
      const s = await api('/noc/snapshot');
      setQueue(s.queue_stats ?? null);
      setUnresolved(s.error_stats ? Number(s.error_stats.unresolved ?? 0) : null);
    } catch { setQueue(null); setUnresolved(null); }
    setAt(new Date().toLocaleTimeString());
  }, []);
  useEffect(() => { void load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load, me?.role]);

  const q = (s: string) => queue?.find(x => x.status === s)?.n ?? 0;
  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="ad-kpis">
        <div><span>API</span><b className={health?.ok ? 'ad-good' : 'ad-bad'}>{health ? (health.ok ? 'Online' : 'Offline') : '…'}</b><small>{health?.ok ? `${health.ms} ms response` : 'No response'}</small></div>
        <div><span>Database</span><b className={health?.ok ? 'ad-good' : 'ad-bad'}>{health?.ok ? health.db ?? 'MySQL' : 'Unreachable'}</b><small>{health?.mode ? `${health.mode} mode` : ''}</small></div>
        <div><span>Jobs waiting</span><b>{queue ? q('queued') : '—'}</b><small>{queue ? `${q('processing')} running` : 'Sign in to see'}</small></div>
        <div><span>Failed jobs</span><b className={unresolved ? 'ad-bad' : ''}>{unresolved ?? '—'}</b><small>{unresolved === null ? 'Sign in to see' : 'unresolved in error queue'}</small></div>
      </div>
      <section className="ad-card">
        <h2>Stored records</h2>
        <p>How many rows each table holds right now. Checked {at || '…'} and every 15 seconds.</p>
        {countErr ? <p className="ad-empty">Record counts are limited to Super Admin and Auditor accounts.</p> : (
          <table>
            <thead><tr><th>Table</th><th className="ad-r">Rows</th></tr></thead>
            <tbody>{TABLES.map(([k, label]) => <tr key={k}><td>{label}</td><td className="ad-r ad-num">{counts[k] === undefined ? '…' : Number(counts[k]).toLocaleString()}</td></tr>)}</tbody>
          </table>
        )}
        <button className="ad-btn" onClick={() => void load()}>Refresh now</button>
      </section>
    </div>
  );
}
