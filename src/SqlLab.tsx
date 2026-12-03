import { useEffect, useMemo, useState } from "react";
import { runSql, runSecure, TEMPLATE, PREPARED, BLOCKED, type Result } from "./SqlSim";

/* SQL injection lab that runs entirely in the browser (see SqlSim.ts). No real database is touched. */
type Mode = "vulnerable" | "filter" | "secure";
const MODES: { id: Mode; name: string; note: string }[] = [
  { id: "vulnerable", name: "Vulnerable", note: "Your text is pasted straight into the SQL sentence." },
  { id: "filter", name: "Weak filter", note: "Same as vulnerable, but a filter blocks well-known attack words first." },
  { id: "secure", name: "Secure", note: "Your text is sent separately as data, never as SQL code (a parameterized query)." },
];
const HINTS: { label: string; u: string; p: string; mode?: Mode }[] = [
  { label: "Normal login", u: "admin", p: "admin123" },
  { label: "Skip the password", u: "admin' -- ", p: "" },
  { label: "Let everyone in", u: "' OR '1'='1' -- ", p: "" },
  { label: "Steal the passwords", u: "x", p: "' UNION SELECT username, demo_password FROM demo_accounts -- " },
  { label: "Slip past the filter", u: "' || '1'='1' #", p: "", mode: "filter" },
];
type Goal = { id: string; t: string; d: string };
const GOALS: Goal[] = [
  { id: "bypass", t: "Get in as admin without the password", d: "In Vulnerable mode, make the login succeed as admin with a wrong or empty password. Hint: a comment (-- followed by a space, or #) cuts off the rest of the query." },
  { id: "union", t: "Make the database reveal other people's passwords", d: "Use UNION SELECT to add rows from another table. It needs the same number of columns as the original query (two)." },
  { id: "filter", t: "Beat the weak filter", d: "In Weak filter mode, get a successful login with a wrong password. The filter blocks OR, AND, UNION, SELECT, ; and --, but it forgets other ways to say the same thing." },
  { id: "secure", t: "Watch Secure mode shrug it off", d: "In Secure mode, send an attack containing a quote mark. It is treated as an ordinary (wrong) name, so nothing happens." },
];
const KEY = "nexus-sqli-goals";
const real = (u: string, p: string) => u === "admin" && p === "admin123";

export function SqlLab() {
  const [mode, setMode] = useState<Mode>("vulnerable"); const [u, setU] = useState("admin"); const [p, setP] = useState("admin123");
  const [out, setOut] = useState<{ sql: string; res: Result | null; blocked: string; mode: Mode } | null>(null);
  const [done, setDone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]; } catch { return []; } });
  const [open, setOpen] = useState<string | null>(null);
  const [realUp, setRealUp] = useState<boolean | null>(null);
  const [realOut, setRealOut] = useState<string>("");
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  useEffect(() => {
    let live = true;
    fetch("/lab-api/").then((r) => (r.ok ? r.text() : "")).then((t) => { if (live) setRealUp(t.includes("Isolated SQL Injection Lab")); }).catch(() => { if (live) setRealUp(false); });
    return () => { live = false; };
  }, []);
  const runReal = async () => {
    if (mode === "filter" && BLOCKED.test(u + p)) { setRealOut("The weak filter blocked this before it reached MySQL (it saw " + (u + p).match(BLOCKED)![0] + ")."); return; }
    setRealOut("Asking the real MySQL lab…");
    try {
      const r = await fetch("/lab-api/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: p, mode: mode === "secure" ? "secure" : "vulnerable" }) });
      const j = (await r.json()) as { accepted?: boolean; message?: string; error?: string };
      setRealOut(j.error ? "Real MySQL answered: " + j.error : "Real MySQL answered: " + (j.accepted ? "login ACCEPTED" : "login rejected") + ".");
    } catch { setRealOut("Could not reach the real lab. Start it with npm run lab."); }
  };
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch { /* storage unavailable */ } }, [done]);
  const live = useMemo(() => (mode === "secure" ? PREPARED : TEMPLATE(u, p)), [mode, u, p]);
  const mark = (id: string) => setDone((d) => (d.includes(id) ? d : [...d, id]));

  const run = () => {
    if (mode === "secure") {
      const res = runSecure(u, p); setOut({ sql: PREPARED, res, blocked: "", mode });
      if (!res.ok || res.rows.length === 0) { if (/['"#]|--/.test(u + p)) mark("secure"); }
      return;
    }
    if (mode === "filter" && BLOCKED.test(u + p)) { setOut({ sql: "", res: null, blocked: (u + p).match(BLOCKED)![0], mode }); return; }
    const sql = TEMPLATE(u, p); const res = runSql(sql); setOut({ sql, res, blocked: "", mode });
    if (res.ok && res.rows.length) {
      const wrongCreds = !real(u, p);
      if (mode === "vulnerable" && wrongCreds && res.cols.join() === "id,username" && res.rows.some((r) => r[1] === "admin") && /(--|#|\|\||\bor\b)/i.test(u + p)) mark("bypass");
      if (/\bunion\b/i.test(u + p) && res.rows.some((r) => typeof r[1] === "string" && /123$/.test(String(r[1])))) mark("union");
      if (mode === "filter" && wrongCreds) mark("filter");
    }
  };
  const verdict = () => {
    if (!out) return null;
    if (out.blocked) return <><b>Blocked by the filter</b> because it spotted the word <code>{out.blocked}</code>. That stops the obvious attack. Try another way to write the same trick.</>;
    const r = out.res!;
    if (out.mode === "secure") return r.ok && r.rows.length ? <><b>Logged in as {String(r.rows[0]![1])}.</b> The name and password matched a real account. Whatever you type is only ever compared as text.</> : <><b>Login failed, and nothing else happened.</b> Quotes, comments and keywords are just characters here. The database never reads them as instructions.</>;
    if (!r.ok) return <><b>The database complained.</b> Your text broke the sentence so badly it is no longer valid SQL. That error is itself a clue for an attacker, so real sites hide it.</>;
    if (!r.rows.length) return <><b>No rows came back, so the login fails.</b> The query was still a valid sentence and found no account that matches.</>;
    const legit = real(u, p) || (u && p && runSecure(u, p).rows.length > 0);
    if (legit) return <><b>Logged in normally.</b> Nothing unusual happened in the query.</>;
    return <><b>Injection worked.</b> Your input did not stay data: it changed the meaning of the query, and the database returned {r.rows.length} row{r.rows.length > 1 ? "s" : ""} without a correct password.</>;
  };
  const parts = (s: string) => {
    if (mode === "secure") return <>{s}</>;
    const i1 = s.indexOf("username='") + 10; const sep = "' AND demo_password='";
    const mid = s.indexOf(sep, i1 > 9 ? i1 : 0);
    const uStart = i1, uEnd = i1 + u.length, pStart = uEnd + sep.length, pEnd = pStart + p.length;
    if (mid < 0 || s.length < pEnd) return <>{s}</>;
    return <>{s.slice(0, uStart)}<mark>{u}</mark>{s.slice(uEnd, pStart)}<mark>{p}</mark>{s.slice(pEnd)}</>;
  };

  return (
    <div className="nm-card sq">
      <h2>SQL injection lab</h2>
      <div className="sub">The same idea as XSS, aimed at the database. A login form builds a SQL sentence from what you type. If your text can change the sentence, you control the database. Everything here runs in your browser against a made-up three-account table, so no real database is touched.</div>
      <div className="sq-modes">{MODES.map((m) => <button key={m.id} className={mode === m.id ? "on" : ""} onClick={() => { setMode(m.id); setOut(null); }}><b>{m.name}</b><span>{m.note}</span></button>)}</div>
      <div className="sq-grid">
        <div>
          <label>Username<input value={u} onChange={(e) => setU(e.target.value)} spellCheck={false} autoComplete="off" /></label>
          <label>Password<input value={p} onChange={(e) => setP(e.target.value)} spellCheck={false} autoComplete="off" /></label>
          <div className="sq-chips">{HINTS.map((h) => <button key={h.label} className="nm-btn ghost" onClick={() => { setU(h.u); setP(h.p); if (h.mode) setMode(h.mode); setOut(null); }}>{h.label}</button>)}</div>
          <button className="nm-btn" onClick={run}>Run the login</button>
          {realUp && <div className="sq-real"><button className="nm-btn ghost" onClick={runReal}>Also run on the real MySQL lab</button>{realOut && <p>{realOut}</p>}<small>Connected to the training database on this computer. It only reports accepted or rejected.</small></div>}
          {realUp === false && isLocal && <div className="nm-note">Real MySQL lab is not running. In a terminal in the project folder, run <code>npm run lab:setup</code> once, then <code>npm run lab</code>, and refresh this page.</div>}
          <div className="nm-note">Real accounts in the table: admin, student, guest. In MySQL a <code>--</code> comment needs a space after it, and <code>#</code> does not.</div>
        </div>
        <div>
          <div className="sq-lbl">{mode === "secure" ? "SQL sentence (your text is bound separately)" : "The SQL sentence being built (your text is highlighted)"}</div>
          <pre className="sq-code">{parts(live)}</pre>
          {mode === "secure" && <pre className="sq-code sq-bound">username ← {JSON.stringify(u)}{"\n"}password ← {JSON.stringify(p)}</pre>}
          {out && <div className={"sq-res " + (out.blocked || (out.res && !out.res.ok) ? "warn" : out.res && out.res.ok && out.res.rows.length && !real(u, p) && out.mode !== "secure" ? "bad" : "ok")}>
            <p>{verdict()}</p>
            {out.res && out.res.ok && out.res.rows.length > 0 && <table><thead><tr>{out.res.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{out.res.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{String(v)}</td>)}</tr>)}</tbody></table>}
            {out.res && !out.res.ok && <code className="sq-err">{out.res.error}</code>}
          </div>}
        </div>
      </div>
      <h3 className="sq-h">Challenges <small>{done.length} of {GOALS.length} done</small></h3>
      <div className="sq-goals">{GOALS.map((g) => (
        <button key={g.id} className={"sq-goal" + (done.includes(g.id) ? " on" : "")} onClick={() => setOpen(open === g.id ? null : g.id)}>
          <i>{done.includes(g.id) ? "✓" : "○"}</i><b>{g.t}</b>{open === g.id && <span>{g.d}</span>}</button>))}</div>
      <div className="sq-fix">
        <h3 className="sq-h">How to stop it for real</h3>
        <ul>
          <li><b>Parameterized queries.</b> Send the SQL and the user's values separately, so values can never become code. This is the actual fix, and the Secure mode above shows it.</li>
          <li><b>Filters are not a fix.</b> The weak filter lost to a different spelling of the same trick. Validate input for format, but never rely on it alone.</li>
          <li><b>Least privilege.</b> The database account the website uses should only be able to do what the site needs.</li>
          <li><b>Hide database errors.</b> Detailed errors teach attackers how your query is built.</li>
        </ul>
        <div className="nm-note">On this website: the server code was reviewed, and every place that takes user input passes it to MySQL as a <code>?</code> parameter. A few queries add a whole number (such as a ban length in minutes) after forcing it to an integer, which cannot carry text. That is a code review, not a penetration test. The training server with a real MySQL database is the separate local lab in the project's <code>lab</code> folder.</div>
      </div>
    </div>
  );
}
