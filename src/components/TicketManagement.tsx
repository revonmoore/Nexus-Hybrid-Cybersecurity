
import React, { useEffect, useState } from 'react';
import { api } from '../services/database';

type Ticket = {
  ticket_id: number;
  subject: string;
  description: string;
  category: string | null;
  priority: string | null;
  status: string;
  assigned_to: number | null;
  created_at: string;
  updated_at: string | null;
  resolution_notes: string | null;
};

type Activity = {
  activity_id: number;
  activity_type: string;
  message: string;
  created_at: string;
};

const card: React.CSSProperties = {
  background: 'rgba(4,9,28,.88)',
  border: '1px solid var(--primary)',
  borderRadius: 10,
  padding: 18,
  marginBottom: 16,
  color: '#f0f6ff',
};

const input: React.CSSProperties = {
  background: '#0c1531',
  border: '1px solid #42577a',
  borderRadius: 6,
  padding: '10px 12px',
  color: '#f0f6ff',
  width: '100%',
  boxSizing: 'border-box',
};

const button: React.CSSProperties = {
  ...input,
  width: 'auto',
  cursor: 'pointer',
  borderColor: 'var(--primary)',
  color: 'var(--primary)',
};

export default function TicketManagement() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [reports, setReports] = useState<any>(null);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submissionPriority, setSubmissionPriority] = useState('Medium');
  const [submissionCategory, setSubmissionCategory] = useState('Other');
  const [filter, setFilter] = useState('All');
  const [comment, setComment] = useState('');
  const [activityType, setActivityType] = useState('Comment');
  const [priority, setPriority] = useState('Medium');
  const [status, setStatus] = useState('Open');
  const [category, setCategory] = useState('General');
  const [resolution, setResolution] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function refresh() {
    try {
      const [queue, summary] = await Promise.all([
        api('/ticket-management/queue'),
        api('/ticket-management/reports'),
      ]);
      setTickets(queue.rows || []);
      setReports(summary?.rows?.[0] ?? summary?.report ?? summary?.summary ?? summary);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function openTicket(t: Ticket) {
    setSelected(t);
    setPriority(t.priority || 'Medium');
    setStatus(t.status);
    setCategory(t.category || 'General');
    setResolution(t.resolution_notes || '');
    try {
      const result = await api(
        `/ticket-management/${t.ticket_id}/activity`
      );
      setActivity(result.rows || []);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    try {
      await api('/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, description, priority: submissionPriority, category: submissionCategory }),
      });
      setSubject('');
      setDescription('');
      setSubmissionPriority('Medium');
      setSubmissionCategory('Other');
      setMessage('Ticket submitted successfully.');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function updateTicket() {
    if (!selected) return;
    setLoading(true);
    setMessage('');
    try {
      await api(
        `/ticket-management/${selected.ticket_id}/manage`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            priority,
            status,
            category,
            resolution_notes: resolution,
          }),
        }
      );
      setMessage('Ticket updated successfully.');
      await refresh();
      await openTicket({
        ...selected,
        priority,
        status,
        category,
        resolution_notes: resolution,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function addActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !comment.trim()) return;
    setLoading(true);
    try {
      await api(
        `/ticket-management/${selected.ticket_id}/activity`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: activityType,
            message: comment,
          }),
        }
      );
      setComment('');
      setMessage('Activity saved.');
      await openTicket(selected);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const visible = tickets.filter(
    t => filter === 'All' || t.status === filter
  );

  return (
    <div style={card}>
      <h2>Ticket Management Center</h2>
      <p>MySQL-backed support queue, reports, and activity tracking.</p>

      {error && <p style={{ color: '#ff8888' }}>{error}</p>}
      {message && <p style={{ color: '#8fffc0' }}>{message}</p>}

      <button style={button} onClick={refresh}>
        Refresh tickets
      </button>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))',
        gap: 12,
        marginTop: 16,
      }}>
        {[
          ['Total', reports?.total],
          ['Open', reports?.open_count],
          ['In Progress', reports?.in_progress],
          ['Resolved', reports?.resolved],
          ['Critical', reports?.critical],
          ['Unassigned', reports?.unassigned],
        ].map(([label, value]) => (
          <div key={String(label)} style={card}>
            <div style={{ opacity: .75 }}>{label}</div>
            <h2>{value ?? '—'}</h2>
          </div>
        ))}
      </div>

      <div style={card}>
        <h3>Create support ticket</h3>
        <form onSubmit={createTicket} style={{
          display: 'grid',
          gap: 10,
        }}>
          <input
            style={input}
            placeholder="Ticket subject"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            required
            maxLength={160}
          />
          <textarea
            style={input}
            placeholder="Describe the issue, affected system, and impact"
            value={description}
            onChange={e => setDescription(e.target.value)}
            required
            rows={3}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
            <label>
              Priority
              <select style={input} value={submissionPriority} onChange={e => setSubmissionPriority(e.target.value)}>
                {['Low', 'Medium', 'High', 'Critical'].map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <label>
              Category
              <select style={input} value={submissionCategory} onChange={e => setSubmissionCategory(e.target.value)}>
                {['Hardware', 'Software', 'Network', 'Security', 'Account / Access', 'Other'].map(x => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <button style={button} disabled={loading}>
            Submit ticket
          </button>
        </form>
      </div>

      <div style={card}>
        <h3>Operations queue</h3>
        <select
          style={{ ...input, maxWidth: 220 }}
          value={filter}
          onChange={e => setFilter(e.target.value)}
        >
          {['All', 'Open', 'In Progress', 'Resolved'].map(x => (
            <option key={x}>{x}</option>
          ))}
        </select>

        {visible.length === 0 && <p>No matching tickets.</p>}

        {visible.map(t => (
          <div key={t.ticket_id} style={{
            borderBottom: '1px solid #42577a',
            padding: '14px 0',
          }}>
            <strong>#{t.ticket_id} — {t.subject}</strong>
            <p>{t.description}</p>
            <p>
              Status: {t.status} | Priority: {t.priority || 'Medium'}
              {' | '}Category: {t.category || 'General'}
            </p>
            <p>
              Assigned: {t.assigned_to ?? 'Unassigned'}
              {' | '}Created: {new Date(t.created_at).toLocaleString()}
            </p>
            <button style={button} onClick={() => openTicket(t)}>
              View / Manage
            </button>
          </div>
        ))}
      </div>

      {selected && (
        <div style={card}>
          <h3>Ticket #{selected.ticket_id}: {selected.subject}</h3>
          <p>{selected.description}</p>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
            gap: 10,
          }}>
            <label>
              Status
              <select style={input} value={status}
                onChange={e => setStatus(e.target.value)}>
                {['Open', 'In Progress', 'Resolved'].map(x =>
                  <option key={x}>{x}</option>
                )}
              </select>
            </label>
            <label>
              Priority
              <select style={input} value={priority}
                onChange={e => setPriority(e.target.value)}>
                {['Low', 'Medium', 'High', 'Critical'].map(x =>
                  <option key={x}>{x}</option>
                )}
              </select>
            </label>
            <label>
              Category
              <input style={input} value={category}
                onChange={e => setCategory(e.target.value)} />
            </label>
          </div>

          <h4>Resolution notes</h4>
          <textarea
            style={input}
            rows={3}
            value={resolution}
            onChange={e => setResolution(e.target.value)}
            placeholder="Document investigation and resolution"
          />

          <p>
            <button style={button} onClick={updateTicket}
              disabled={loading}>
              Save ticket changes
            </button>
            {' '}
            <button style={button} onClick={() => setSelected(null)}>
              Close details
            </button>
          </p>

          <h3>Activity and feedback</h3>
          {activity.length === 0 && <p>No activity recorded yet.</p>}
          {activity.map(a => (
            <div key={a.activity_id} style={{
              borderBottom: '1px solid #42577a',
              padding: '8px 0',
            }}>
              <strong>{a.activity_type}</strong>
              <p>{a.message}</p>
              <small>{new Date(a.created_at).toLocaleString()}</small>
            </div>
          ))}

          <form onSubmit={addActivity} style={{
            display: 'grid',
            gap: 10,
            marginTop: 14,
          }}>
            <select style={input} value={activityType}
              onChange={e => setActivityType(e.target.value)}>
              <option>Comment</option>
              <option>Feedback</option>
            </select>
            <textarea
              style={input}
              rows={3}
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="Add a comment or feedback"
              required
            />
            <button style={button} disabled={loading}>
              Save activity
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
