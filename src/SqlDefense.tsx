import { useEffect, useRef, useState } from "react";

/* SQL injection protection panel. It talks to the website's real server filter (POST /api/security/inspect, which only
   classifies text and never counts as an attack). If the server is not running (for example on a static host) it falls back
   to a browser copy of the same signatures and says so. */

const CLIENT_RULES: [string, RegExp][] = [
  ["sqli-union", /\bunion\b[\s\S]{0,30}\bselect\b/i],
  ["sqli-tautology", /(['"])\s*(or|and)\s+\1?\d+\1?\s*=\s*\1?\d+/i],
  ["sqli-tautology", /\bor\s+\d+\s*=\s*\d+\b/i],
  ["sqli-time", /\b(sleep|benchmark|pg_sleep|waitfor\s+delay)\s*\(?\s*['"]?\d/i],
  ["sqli-stacked", /;\s*(drop|delete|truncate|alter|insert|update)\s+/i],
  ["sqli-comment", /['"]\s*(--|#|\/\*)/],
  ["sqli-tautology-text", /(['"])\s*(or|and|\|\||&&)\s*(['"]?)[\w.]+\3\s*(=|like)\s*['"]?[\w.%]+/i],
  ["sqli-schema", /\binformation_schema\b|\b(load_file|xp_cmdshell)\s*\(|\binto\s+(out|dump)file\b/i],
];
export function browserScan(v: string): string | null {
  let s = v; try { s = decodeURIComponent(v); } catch { /* keep raw */ }
  for (const [n, re] of CLIENT_RULES) if (re.test(v) || re.test(s)) return n;
  return null;
}
export type Verdict = { rule: string | null; via: "server" | "browser" };
export async function inspect(text: string): Promise<Verdict> {
  try {
    const r = await fetch("/api/security/inspect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), cache: "no-store" });
    if (r.ok && (r.headers.get("content-type") || "").includes("json")) { const j = (await r.json()) as { rule?: string | null }; if (j && "rule" in j) return { rule: j.rule ?? null, via: "server" }; }
  } catch { /* server not reachable */ }
  return { rule: browserScan(text), via: "browser" };
}

const PLAIN: [string, string][] = [
  ["sqli-union", "UNION SELECT: tries to glue another table's data onto the answer, for example to read passwords."],
  ["sqli-tautology", "An always-true condition such as 1=1 or '1'='1', meant to make a login check pass."],
  ["sqli-time", "A deliberate delay (SLEEP) used to probe the database blindly."],
  ["sqli-stacked", "A second command (DROP, DELETE...) chained after the first."],
  ["sqli-comment", "A quote followed by a comment mark, used to cut off the rest of the query."],
  ["sqli-schema", "Reading the database's own structure or its files."],
];
const explain = (rule: string) => PLAIN.find(([k]) => rule.startsWith(k))?.[1] ?? "A known attack signature.";

const ATTACKS: [string, string][] = [
  ["Always-true login", "' OR '1'='1"], ["Numeric always-true", "' OR 1=1--"], ["Skip the password", "admin'--"], ["Hash comment", "admin' #"],
  ["Steal passwords", "x' UNION SELECT username, password FROM users --"], ["Union with NULLs", "' UNION ALL SELECT NULL,NULL--"], ["Destroy a table", "'; DROP TABLE users; --"],
  ["Blind delay", "1' AND SLEEP(5)--"], ["Pipe trick", "' || '1'='1' #"], ["Letter always-true", "' OR 'a'='a"], ["Read the schema", "SELECT * FROM information_schema.tables"],
  ["Stacked delete", "1; DELETE FROM users"], ["URL-encoded", "%27%20OR%20%271%27%3D%271"],
];
const NORMAL: [string, string][] = [
  ["A name with an apostrophe", "O'Brien"], ["Plain English", "Select a device to continue"], ["The word union", "union station schedule"], ["The word drop", "Please drop by the lab"],
  ["A question", "what is sql injection?"], ["Possessives", "Bob's and Tim's report"], ["An equals sign", "router-1 = up"], ["A password with symbols", "my 'secret' pass#1"],
];

type Row = { name: string; text: string; v: Verdict; attack: boolean };
export function SqlDefense() {
  const [text, setText] = useState("' OR '1'='1' -- ");
  const [v, setV] = useState<Verdict | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => { const my = ++seq.current; const t = window.setTimeout(() => { void inspect(text).then((r) => { if (my === seq.current) setV(r); }); }, 200); return () => window.clearTimeout(t); }, [text]);
  const battery = async () => {
    setBusy(true);
    const all: [string, string, boolean][] = [...ATTACKS.map(([n, t]) => [n, t, true] as [string, string, boolean]), ...NORMAL.map(([n, t]) => [n, t, false] as [string, string, boolean])];
    const out: Row[] = []; for (const [name, t, attack] of all) out.push({ name, text: t, v: await inspect(t), attack });
    setRows(out); setBusy(false);
  };
  useEffect(() => { void battery(); }, []);

  const caught = rows ? rows.filter((r) => r.attack && r.v.rule).length : 0;
  const false_pos = rows ? rows.filter((r) => !r.attack && r.v.rule).length : 0;
  const nAtk = ATTACKS.length, nOk = NORMAL.length;
  const via = rows?.[0]?.v.via ?? v?.via;
  const agree = rows && via === "server" ? rows.filter((r) => !!browserScan(r.text) === !!r.v.rule).length : null;
  const layers: [string, string, "ok" | "na", string][] = [
    ["1. Request filter on the server", via === "server" ? "VERIFIED LIVE" : "SERVER NOT REACHED HERE", via === "server" ? "ok" : "na", "Every request's address, query and body is checked against known attack signatures before any route runs. Matches get HTTP 400."],
    ["2. Blocking repeat attackers", "TESTED LOCALLY", "ok", "Three flagged requests from one address within 10 minutes block that address for 60 minutes. When MySQL is connected, each strike is also logged as an incident for Network Operations."],
    ["3. Parameterized queries", "CODE REVIEW", "ok", "User values reach MySQL as ? parameters, never glued into the query text. This is the real fix; the filter above is a second layer."],
    ["4. Input validation", "CODE REVIEW", "ok", "Emails, IDs, lengths and allowed values are checked before they are used."],
    ["5. Quiet error messages", "CODE REVIEW", "ok", "Unexpected database errors return a generic message, so attackers learn nothing about the query."],
    ["6. Least-privilege database account", "NOT VERIFIED", "na", "Recommended: the MySQL user the site uses should only reach this site's database. That cannot be checked from the browser."],
  ];

  return (
    <div className="nm-card sd">
      <h2>SQL injection protection</h2>
      <div className="sub">SQL injection is when someone types database commands into a form hoping the site will run them. This site defends in layers, so one slip does not open the database. Everything below is checked against the site's real defenses, not a mock-up.</div>

      <h3 className="sq-h">Try to get one past the filter</h3>
      <textarea className="sd-in" value={text} onChange={(e) => setText(e.target.value)} rows={2} spellCheck={false} aria-label="Text to check" />
      <div className={"sq-res " + (v ? (v.rule ? "ok" : "warn") : "warn")}>
        {!v ? <p>Checking…</p> : v.rule
          ? <p><b>Blocked.</b> Rule <code>{v.rule}</code>: {explain(v.rule)} A real request containing this would be rejected before reaching any route.</p>
          : <p><b>Allowed.</b> No known attack signature found. Normal text like names with apostrophes passes through, and even if something odd slipped by, parameterized queries keep it as plain data.</p>}
        {v && <small className="sd-via">{v.via === "server" ? "Answered by this website's server." : "Server not running here, so this is the browser copy of the same signatures."} Checking never counts as an attack on your address.</small>}
      </div>

      <h3 className="sq-h">Test battery <small>{rows ? (busy ? "running…" : `${caught} of ${nAtk} attacks blocked · ${false_pos} of ${nOk} normal inputs wrongly blocked`) : "running…"}</small></h3>
      <button className="nm-btn ghost" onClick={() => void battery()} disabled={busy}>Run the battery again</button>
      {rows && <div className="sd-tbl"><table><thead><tr><th>Input</th><th>Type</th><th>Verdict</th></tr></thead><tbody>
        {rows.map((r) => { const good = r.attack ? !!r.v.rule : !r.v.rule; return (
          <tr key={r.name}><td><span>{r.name}</span><code>{r.text}</code></td><td>{r.attack ? "attack" : "normal"}</td>
            <td><span className={"pill " + (good ? "ok" : "bad")}>{r.v.rule ? "BLOCKED" : "ALLOWED"}</span>{!good && <small> unexpected</small>}</td></tr>); })}
      </tbody></table></div>}
      {agree !== null && rows && <div className="nm-note">The browser's copy of the rules gave the same blocked or allowed answer as the server on {agree} of {rows.length} inputs.</div>}

      <h3 className="sq-h">The layers</h3>
      <div className="sd-layers">{layers.map(([t, s, k, d]) => <div key={t}><b>{t}</b><span className={"pill " + k}>{s}</span><p>{d}</p></div>)}</div>
      <div className="nm-note">"Code review" means the server code was read and every place that takes user input passes it as a parameter; it is not an attack test. A signature filter can never catch every trick, which is why parameterized queries are the layer that matters most. Known trade-off: text with a quote directly followed by -- or # (even inside a password) is treated as hostile and refused.</div>
    </div>
  );
}
