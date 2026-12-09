import { FilterBar, byKey, has } from "./NocFilter";
import { useMemo, useState, type ReactNode } from "react";
import { LEVELS, type Snap, type NocApi, type Tk, type TStatus } from "./nocTypes";

/* Ticket queue for the Network Operations page.
   The database stores subject, description, priority level and status. The extra report fields (category, impact,
   affected item, location, reporter) are written as short "Key: value" lines at the top of the description so the
   database does not change; parseTicket() reads them back for the cards and the detail panel. */

type Act = (f: (a: NocApi) => Promise<unknown>) => Promise<void>;

export const CATS = [
  { id: "hardware", name: "Hardware issue", icon: "🖥", hint: "Device, port, cable, power or disk" },
  { id: "software", name: "Software issue", icon: "⚙", hint: "Operating system, application, update or licence" },
  { id: "network", name: "Network or connectivity", icon: "🌐", hint: "Link down, slow, VPN, Wi-Fi or DNS" },
  { id: "security", name: "Security incident", icon: "🛡", hint: "Suspicious activity, malware or policy breach" },
  { id: "access", name: "Access or account", icon: "🔑", hint: "Sign-in, permissions or new account" },
  { id: "item", name: "Item or equipment", icon: "📦", hint: "Missing, damaged or needed equipment" },
  { id: "other", name: "Other", icon: "✎", hint: "Anything that does not fit above" },
] as const;
export const IMPACTS = ["One user (PAN, BAN, HAN)", "Local zone (LAN, NAN, CAN)", "City or town (MAN)", "Region or state-wide (WAN)", "Global (GAN)"] as const;
export const SLA_TEXT: Record<number, string> = { 5: "15 minutes", 4: "1 hour", 3: "4 hours", 2: "24 hours", 1: "No deadline" };
const WHEN: Record<number, string> = {
  5: "Global (GAN). All hands: every tech, engineer and support person.",
  4: "Region or state-wide (WAN). Techs and engineers respond; can grow to L5.",
  3: "City or town (MAN). The area's techs, engineers and support are deployed.",
  2: "Local zone (LAN, NAN, CAN). A tech goes out to look at it.",
  1: "One user (PAN, BAN, HAN). Support helps that person.",
};
const STAGES: [TStatus, string][] = [["new", "New"], ["triaged", "Triaged"], ["in_progress", "In progress"], ["resolved", "Resolved"]];
const lc = (n: number) => LEVELS[Math.min(5, Math.max(1, n)) - 1]!.color;
const ln = (n: number) => LEVELS[Math.min(5, Math.max(1, n)) - 1]!.name;

export function composeDescription(f: { cat: string; impact: string; item: string; location: string; reporter: string; what: string; details: string }) {
  const meta = [["Category", CATS.find((c) => c.id === f.cat)?.name ?? "Other"], ["Impact", f.impact], ["Affected item", f.item.trim()], ["Location", f.location.trim()], ["Reported by", f.reporter.trim()]]
    .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
  const body = `What is happening:\n${f.what.trim()}` + (f.details.trim() ? `\n\nReport details:\n${f.details.trim()}` : "");
  return `${meta}\n---\n${body}`.slice(0, 2000);
}
export function parseTicket(desc: string): { meta: [string, string][]; body: string; cat: (typeof CATS)[number] | null } {
  const i = desc.indexOf("\n---\n");
  if (i < 0) return { meta: [], body: desc, cat: null };
  const meta = desc.slice(0, i).split("\n").map((l) => { const j = l.indexOf(": "); return j > 0 ? ([l.slice(0, j), l.slice(j + 2)] as [string, string]) : null; }).filter(Boolean) as [string, string][];
  const name = meta.find(([k]) => k === "Category")?.[1];
  return { meta, body: desc.slice(i + 5), cat: CATS.find((c) => c.name === name) ?? null };
}
export function TicketDetails({ t }: { t: Tk }) {
  const p = parseTicket(t.description);
  return <>
    {p.cat && <div className="tk-chip big"><span>{p.cat.icon}</span>{p.cat.name}</div>}
    {p.meta.length > 0 && <div className="pf-kv">{p.meta.filter(([k]) => k !== "Category").map(([k, v]) => <span key={k} style={{ display: "contents" }}><span>{k}</span><b>{v}</b></span>)}</div>}
    <h3>Report</h3><div className="tk-body">{p.body}</div>
  </>;
}

const suggest = (impact: string, cat: string) => Math.min(5, Math.max(1, IMPACTS.indexOf(impact as (typeof IMPACTS)[number]) + 1));

function TicketForm({ snap, act, done }: { snap: Snap; act: Act; done: () => void }) {
  const [subject, setSubject] = useState(""), [cat, setCat] = useState("hardware"), [impact, setImpact] = useState<string>(IMPACTS[0]);
  const [dev, setDev] = useState(""), [item, setItem] = useState(""), [location, setLocation] = useState(""), [what, setWhat] = useState(""), [details, setDetails] = useState("");
  const [lv, setLv] = useState(2), [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  const reporter = snap.user?.name ?? "";
  const sug = suggest(impact, cat); const ok = subject.trim().length >= 4 && what.trim().length >= 10;
  const pick = (c: string, i: string) => { if (!touched) setLv(suggest(i, c)); };
  const submit = async () => {
    if (!ok || busy) return; setBusy(true);
    const dn = snap.devices.find((d) => String(d.device_id) === dev)?.hostname;
    await act((a) => a.createTicket(subject.trim(), composeDescription({ cat, impact, item: item.trim() || dn || "", location, reporter, what, details }), lv, dev ? Number(dev) : null));
    setBusy(false); done();
  };
  return (
    <section className="noc-card tk-form">
      <div className="noc-row"><h2>New ticket</h2><small className="tk-sub">Tell the operations team what is wrong. The priority decides how soon someone must look at it.</small></div>
      <div className="tk-grid">
        <label className="tk-f wide"><span>1 · Short title</span><input className="pf-in" maxLength={160} placeholder="Example: Core switch port 12 has no link" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <div className="tk-f wide"><span>2 · What kind of problem is it?</span>
          <div className="tk-cats">{CATS.map((c) => <button type="button" key={c.id} className={cat === c.id ? "on" : ""} onClick={() => { setCat(c.id); pick(c.id, impact); }}><b>{c.icon} {c.name}</b><small>{c.hint}</small></button>)}</div></div>
        <label className="tk-f"><span>3 · Affected device (if it is in the inventory)</span><select className="nsel" value={dev} onChange={(e) => setDev(e.target.value)}><option value="">Not a listed device</option>{snap.devices.slice(0, 300).map((x) => <option key={x.device_id} value={x.device_id}>{x.hostname} · {x.hardware_type}</option>)}</select></label>
        <label className="tk-f"><span>Or the item / software affected</span><input className="pf-in" maxLength={120} placeholder="Example: Label printer, Outlook, rack PDU" value={item} onChange={(e) => setItem(e.target.value)} /></label>
        <label className="tk-f"><span>4 · Who is affected?</span><select className="nsel" value={impact} onChange={(e) => { setImpact(e.target.value); pick(cat, e.target.value); }}>{IMPACTS.map((i) => <option key={i}>{i}</option>)}</select></label>
        <label className="tk-f"><span>Location (room, rack, site)</span><input className="pf-in" maxLength={120} placeholder="Example: Lab 2, rack B" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        <label className="tk-f wide"><span>5 · What is happening?</span><textarea className="pf-in tk-ta" rows={3} maxLength={700} placeholder="Describe the problem in plain words. What did you expect, and what happened instead?" value={what} onChange={(e) => setWhat(e.target.value)} /></label>
        <label className="tk-f wide"><span>Report details (optional)</span><textarea className="pf-in tk-ta" rows={3} maxLength={900} placeholder="When did it start? Error messages, steps to reproduce, what you already tried." value={details} onChange={(e) => setDetails(e.target.value)} /></label>
        <div className="tk-f wide"><span>6 · Priority — how soon must it be looked at?</span>
          <div className="tk-pri">{LEVELS.slice().reverse().map((l) => <button type="button" key={l.n} className={lv === l.n ? "on" : ""} style={{ ["--c" as string]: l.color }} onClick={() => { setLv(l.n); setTouched(true); }}><b>Level {l.n} · {l.name}</b><em>Look within {SLA_TEXT[l.n]}</em><small>{WHEN[l.n]}</small>{sug === l.n && <i>suggested</i>}</button>)}</div></div>
      </div>
      <div className="noc-row tk-actions">
        <button className="nbtn" disabled={!ok || busy} onClick={submit}>{busy ? "Submitting…" : "Submit ticket"}</button><button className="nbtn ghost" onClick={done}>Cancel</button>
        <small className="tk-sub">{ok ? `Will be filed as Level ${lv} · ${ln(lv)}${reporter ? ` by ${reporter}` : ""}.` : "Add a title (4+ characters) and a description (10+ characters) to submit."}</small>
      </div>
    </section>
  );
}

export function TicketsView({ snap, tickets, canWrite, act, site, byName, selId, onOpen, sla }: {
  snap: Snap; tickets: Tk[]; canWrite: boolean; act: Act; site: number | null; byName: Map<number, { site_id: number | null }>; selId: number | null; onOpen: (id: number) => void; sla: (t: Tk) => ReactNode;
}) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [catF, setCatF] = useState("all"), [lvF, setLvF] = useState(0);
  const [stF, setStF] = useState("all"), [asgF, setAsgF] = useState("all"), [slaF, setSlaF] = useState("all"), [sort, setSort] = useState("priority"), [desc, setDesc] = useState(true), [cl, setCl] = useState(14);
  const scoped = useMemo(() => tickets.filter((t) => site === null || t.device_id === null || byName.get(t.device_id)?.site_id === site), [tickets, site, byName]);
  const active = scoped.filter((t) => ["new", "triaged", "in_progress"].includes(t.status));
  const order = (a: Tk, b: Tk) => b.level - a.level || Date.parse(a.created_at) - Date.parse(b.created_at);
  const rank = new Map(active.slice().sort(order).map((t, i) => [t.ticket_id, i + 1]));
  const over = active.filter((t) => t.sla_due && Date.parse(t.sla_due) < Date.now()).length;
  const unassigned = active.filter((t) => !t.assignee).length;
  const crit = active.filter((t) => t.level >= 4).length;
  const resolved = scoped.filter((t) => t.status === "resolved" || t.status === "closed").length;
  const show = (t: Tk) => { const p = parseTicket(t.description); const late = !!t.sla_due && Date.parse(t.sla_due) < Date.now() && ["new", "triaged", "in_progress"].includes(t.status);
    return (catF === "all" || p.cat?.id === catF) && (!lvF || t.level === lvF) && (stF === "all" || t.status === stF) && (asgF === "all" || (asgF === "none" ? !t.assignee : t.assignee === asgF)) && (slaF === "all" || (slaF === "over" ? late : !t.sla_due))
      && has(`#${t.ticket_id} ${t.ticket_id} ${t.subject} ${t.description} ${t.assignee ?? "unassigned"} L${t.level} ${t.status}`, q); };
  const tkKey: Record<string, (t: Tk) => number | string> = { priority: (t) => t.level * 1e14 - Date.parse(t.created_at), newest: (t) => Date.parse(t.created_at), deadline: (t) => (t.sla_due ? Date.parse(t.sla_due) : 9e15), number: (t) => t.ticket_id, assignee: (t) => t.assignee ?? "~", level: (t) => t.level };
  const cmp = byKey(tkKey[sort]!, desc); const assignees = [...new Set(scoped.map((t) => t.assignee).filter((x): x is string => !!x))].sort();
  const matched = scoped.filter(show).length; const filtersOn = q !== "" || catF !== "all" || lvF !== 0 || stF !== "all" || asgF !== "all" || slaF !== "all";
  const next = active.slice().sort(order).slice(0, 4);
  return <>
    <div className="noc-kpis tk-kpis">
      <div className="nk"><span>ACTIVE TICKETS</span><b>{active.length}</b><small>new, triaged or in progress</small></div>
      <div className="nk"><span>HIGH OR CRITICAL</span><b style={{ color: crit ? "#ff8a2a" : "#3dffa0" }}>{crit}</b><small>region or global (L4–L5)</small></div>
      <div className="nk"><span>PAST DEADLINE</span><b className={over ? "bad" : ""} style={over ? undefined : { color: "#3dffa0" }}>{over}</b><small>response target missed</small></div>
      <div className="nk"><span>UNASSIGNED</span><b style={{ color: unassigned ? "#ffd24a" : "#3dffa0" }}>{unassigned}</b><small>nobody owns these yet</small></div>
      <div className="nk"><span>RESOLVED</span><b>{resolved}</b><small>resolved or closed</small></div>
    </div>
    <div className="noc-grid2 tk-top">
      <section className="noc-card"><h2>Priority scale <small>how far each level reaches and how fast it is handled</small></h2>
        <div className="tk-scale">{LEVELS.slice().reverse().map((l) => <div key={l.n} style={{ ["--c" as string]: l.color }}><b>{l.n}</b><span>{l.name}</span><em>{SLA_TEXT[l.n]}</em><small>{WHEN[l.n]}</small></div>)}</div></section>
      <section className="noc-card"><h2>Work next <small>highest priority first, then oldest</small></h2>
        {next.length === 0 ? <div className="noc-empty">The queue is clear. New tickets appear here in the order they should be handled.</div> :
          <div className="tk-next">{next.map((t) => <button key={t.ticket_id} onClick={() => onOpen(t.ticket_id)} style={{ ["--c" as string]: lc(t.level) }}><i>{rank.get(t.ticket_id)}</i><b>L{t.level}</b><span>{t.subject}</span><em>{sla(t) ?? "no deadline"}</em></button>)}</div>}</section>
    </div>
    {open ? <TicketForm snap={snap} act={act} done={() => setOpen(false)} /> : null}
    <section className="noc-card">
      <div className="noc-row tk-bar"><h2>Ticket board</h2>{!open && <button className="nbtn tk-new" disabled={!canWrite} title={canWrite ? "" : "Sign in first"} onClick={() => setOpen(true)}>＋ New ticket</button>}</div>
      <FilterBar q={q} setQ={(v) => { setQ(v); setCl(14); }} placeholder="Search title, #number, description, assignee…" noun="tickets" shown={matched} total={matched} all={scoped.length} active={filtersOn}
        onClear={() => { setQ(""); setCatF("all"); setLvF(0); setStF("all"); setAsgF("all"); setSlaF("all"); setCl(14); }}
        selects={[{ label: "Category", value: catF, set: setCatF, options: [["all", "All categories"], ...CATS.map((c): [string, string] => [c.id, c.name])] },
          { label: "Priority", value: String(lvF), set: (v) => setLvF(+v), options: [["0", "All priorities"], ...LEVELS.slice().reverse().map((l): [string, string] => [String(l.n), `Level ${l.n} · ${l.name}`])] },
          { label: "Stage", value: stF, set: setStF, options: [["all", "All stages"], ...STAGES.map(([v, l]): [string, string] => [v, l])] },
          { label: "Assignee", value: asgF, set: setAsgF, options: [["all", "Anyone"], ["none", "Unassigned"], ...assignees.map((a): [string, string] => [a, a])] },
          { label: "Deadline", value: slaF, set: setSlaF, options: [["all", "Any deadline"], ["over", "Past deadline"], ["none", "No deadline"]] }]}
        sorts={[["priority", "Priority"], ["newest", "Created"], ["deadline", "Deadline"], ["number", "Ticket number"], ["assignee", "Assignee"]]} sort={sort} setSort={setSort} desc={desc} setDesc={setDesc} />
      <div className="kanban tk-board">{STAGES.map(([s, label]) => { const col = scoped.filter((t) => t.status === s && show(t)).sort(cmp);
        return <div key={s} className="kcol"><h3>{label} <em>{col.length}</em></h3>
          {col.slice(0, cl).map((t) => { const p = parseTicket(t.description); return <div key={t.ticket_id} className={"kcard" + (selId === t.ticket_id ? " sel" : "")} style={{ ["--c" as string]: lc(t.level) }} onClick={() => onOpen(t.ticket_id)}>
            <div className="kh"><b>#{t.ticket_id}{rank.has(t.ticket_id) && <small className="tk-rank"> · queue {rank.get(t.ticket_id)}</small>}</b><span className="lv" style={{ ["--c" as string]: lc(t.level) }}>L{t.level} {ln(t.level)}</span></div>
            {p.cat && <div className="tk-chip"><span>{p.cat.icon}</span>{p.cat.name}</div>}
            <p>{t.subject}</p><div className="kf"><span>{t.assignee ?? "unassigned"}</span>{sla(t)}</div></div>; })}
          {col.length === 0 && <div className="tk-none">{filtersOn ? "No tickets match." : "Nothing in this stage."}</div>}{col.length > cl && <button type="button" className="nbtn ghost nf-more" onClick={() => setCl(cl + 14)}>Show more ({col.length - cl})</button>}</div>; })}</div>
    </section>
  </>;
}
