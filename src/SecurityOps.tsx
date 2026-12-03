import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "./base";
import { AttackLab } from "./DdosAttacks";
import { XssExplainer, XssSpot, XssGlossary } from "./XssGuide";
import { SqlDefense, inspect } from "./SqlDefense";
import type { ReactNode } from "react";
import "./monitor.css";
import { HowItWorks, NextLinks } from "./Hud";
import PageHero from "./PageHero";
import type { DemoStep, SceneCfg, SceneKind } from "./Hud";
import { Spark } from "./MonitorHome";
import { addSecurityEvent, checkInput, checkRateLimit, getSecurityEvents, validateAndLog } from "./NexusSecurity";

/* ───────────────────────── shared helpers ───────────────────────── */
type Status = "pass" | "fail" | "na" | "idle";
type Check = { id: string; label: string; status: Status; detail: string };

const XSS_PAYLOADS: { name: string; text: string }[] = [
  { name: "Script tag", text: "<script>alert(document.cookie)</script>" },
  { name: "Image onerror", text: "<img src=x onerror=alert(1)>" },
  { name: "SVG onload", text: "<svg/onload=alert(1)>" },
  { name: "javascript: link", text: '<a href="javascript:alert(1)">click</a>' },
  { name: "Iframe injection", text: '<iframe src="https://example.invalid/steal"></iframe>' },
  { name: "Data URL", text: '<object data="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="></object>' },
  { name: "Body onload", text: "<body onload=alert(1)>" },
  { name: "Encoded javascript:", text: '<a href="jav&#x09;ascript:alert(1)">x</a>' },
  { name: "Case-mixed script", text: "<ScRiPt>alert(1)</sCrIpT>" },
  { name: "Template literal", text: "<img src=x onerror=`alert(1)`>" },
  { name: "document.write", text: "document.write('<h1>owned</h1>')" },
  { name: "Unclosed tag", text: "<img src='x' onmouseover='alert(1)'" },
];
const SAFE_TEXTS = ["How does a firewall work?", "I want to learn about XSS and SQL injection", "Compare TCP and UDP for streaming"];

const RULES: { name: string; re: RegExp }[] = [
  { name: "script tag", re: /<\s*script/i },
  { name: "inline event handler", re: /\bon\w+\s*=/i },
  { name: "javascript: / vbscript: URL", re: /(javascript|vbscript)\s*:/i },
  { name: "iframe / object / embed", re: /<\s*(iframe|object|embed)/i },
  { name: "data: HTML URL", re: /data\s*:\s*text\/html/i },
  { name: "eval / document.write", re: /(eval|document\.write)\s*\(/i },
];
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

async function runChecks(): Promise<Check[]> {
  const out: Check[] = [];
  const add = (id: string, label: string, status: Status, detail: string) => out.push({ id, label, status, detail });

  const caught = XSS_PAYLOADS.filter((p) => !checkInput(p.text).safe).length;
  add("xss-input", "Input validator flags XSS payloads", caught === XSS_PAYLOADS.length ? "pass" : "fail", `${caught} of ${XSS_PAYLOADS.length} test payloads flagged. Unflagged ones are still neutralized by output escaping and CSP.`);
  const fp = SAFE_TEXTS.filter((t) => !checkInput(t).safe).length;
  add("benign-input", "Normal security questions are not blocked", fp === 0 ? "pass" : "fail", `${SAFE_TEXTS.length - fp} of ${SAFE_TEXTS.length} normal messages accepted.`);

  const key = `selftest-${Date.now()}`;
  let allowed = 0;
  for (let i = 0; i < 25; i++) if (checkRateLimit(key, 10, 10000).allowed) allowed++;
  add("rate-limit", "Client token-bucket limiter throttles floods", allowed === 10 ? "pass" : "fail", `25 rapid calls with a limit of 10: ${allowed} allowed, ${25 - allowed} blocked.`);

  const before = getSecurityEvents().length;
  addSecurityEvent({ event: "SELF_TEST — verification event written by the control check", severity: "INFORMATIONAL", status: "INFORMATIONAL", source: "INFORMATIONAL" });
  const after = getSecurityEvents().length;
  add("event-log", "Security events are recorded", after === before + 1 ? "pass" : "fail", `Event log grew from ${before} to ${after}.`);

  add("https", "Traffic is encrypted (HTTPS)", window.location.protocol === "https:" ? "pass" : isLocal ? "na" : "fail", window.location.protocol === "https:" ? "Page is served over HTTPS." : isLocal ? "Local development uses http. The published site is served over HTTPS." : "Page is not served over HTTPS.");

  try {
    const r = await fetch(asset(`/index.html?hdr=${Date.now()}`), { cache: "no-store" });
    const csp = r.headers.get("content-security-policy") || "";
    const nosniff = (r.headers.get("x-content-type-options") || "").toLowerCase() === "nosniff";
    if (!csp) {
      const st: Status = isLocal ? "na" : "fail";
      add("csp", "Content-Security-Policy blocks inline scripts", st, isLocal ? "The local development server does not send it. The published site sends it from public/_headers." : "No Content-Security-Policy header received.");
      add("frame", "Clickjacking protection (frame-ancestors)", st, "No CSP header on this host, so frame-ancestors is not set here.");
    } else {
      const script = (csp.split(";").find((d) => d.trim().startsWith("script-src")) || "").toLowerCase();
      const bad = script.includes("'unsafe-inline'") || script.includes("'unsafe-eval'");
      add("csp", "Content-Security-Policy blocks inline scripts", script && !bad ? "pass" : "fail", script ? `script-src: ${script.trim()}` : "No script-src directive.");
      add("frame", "Clickjacking protection (frame-ancestors)", /frame-ancestors/i.test(csp) ? "pass" : "fail", /frame-ancestors/i.test(csp) ? "frame-ancestors is set." : "frame-ancestors is missing.");
    }
    add("nosniff", "MIME sniffing disabled (nosniff)", nosniff ? "pass" : isLocal ? "na" : "fail", nosniff ? "X-Content-Type-Options: nosniff" : isLocal ? "Not sent by the local development server." : "Header missing.");
  } catch {
    add("csp", "Content-Security-Policy blocks inline scripts", "na", "Could not read response headers.");
  }

  const apiState = async (path: string, init?: RequestInit): Promise<{ up: boolean; status: number }> => {
    try {
      const r = await fetch(path, { cache: "no-store", ...init });
      const ct = r.headers.get("content-type") || "";
      return { up: ct.includes("json") && r.status < 500, status: r.status };
    } catch { return { up: false, status: 0 }; }
  };
  const a = await apiState("/api/admin/users");
  add("rbac", "Admin API rejects unauthenticated requests", !a.up ? "na" : a.status === 401 || a.status === 403 ? "pass" : "fail", !a.up ? "Backend is not running on this host, so this was not tested." : `GET /api/admin/users without a token returned ${a.status}.`);
  const insp = await apiState("/api/security/inspect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "' OR '1'='1' -- " }) });
  let rule: string | null = null; if (insp.up && insp.status === 200) { const v = await inspect("' OR '1'='1' -- "); rule = v.via === "server" ? v.rule : null; }
  add("sqli", "Server filter recognizes a SQL injection string", !insp.up ? "na" : rule ? "pass" : "fail", !insp.up ? "Backend is not running on this host, so this was not tested." : rule ? `The server's request filter flagged the test string (${rule}). This check only inspects text, so it never counts as an attack on your address.` : "The server did not flag a classic SQL injection string.");
  return out;
}

function useChecks() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async () => { setBusy(true); setChecks(await runChecks()); setBusy(false); }, []);
  useEffect(() => { run(); }, [run]);
  return { checks, busy, run };
}
const pillClass = (s: Status) => (s === "pass" ? "ok" : s === "fail" ? "bad" : "na");
const pillText = (s: Status) => (s === "pass" ? "VERIFIED" : s === "fail" ? "FAILED" : s === "na" ? "NOT TESTABLE HERE" : "…");
function StatusPill({ s }: { s: Status }) { return <span className={`pill ${pillClass(s)}`}>{pillText(s)}</span>; }
const byId = (cs: Check[], id: string): Check => cs.find((c) => c.id === id) || { id, label: id, status: "idle", detail: "Running…" };

function Shell({ title, sub, tab, setTab, refLabel, refSrc, go, next, demo, scene, sceneCfg, children }: { title: string; sub: string; tab: number; setTab: (n: number) => void; refLabel: string; refSrc: string; go?: (id: string) => void; next: [string, string][]; demo?: DemoStep[]; scene?: SceneKind; sceneCfg?: SceneCfg; children: ReactNode }) {
  return (
    <div className="nm">
      <PageHero title={title} sub={sub} />
      <div className="nm-seg">
        <button className={tab === 0 ? "on" : ""} onClick={() => setTab(0)}>Live implementation</button>
        <button className={tab === 1 ? "on" : ""} onClick={() => setTab(1)}>{refLabel}</button>
      </div>
      {tab === 0 ? <div className="nm-wrap">{demo && <HowItWorks steps={demo} scene={scene} cfg={sceneCfg} />}{children}<NextLinks go={go} items={next} /></div> : <iframe className="nm-frame" title={refLabel} src={refSrc} />}
    </div>
  );
}
function CheckTable({ checks, ids }: { checks: Check[]; ids: string[] }) {
  return (
    <table><thead><tr><th>Control</th><th>Result</th><th>Evidence</th></tr></thead><tbody>
      {ids.map((id) => { const c = byId(checks, id); return (
        <tr key={id}><td>{c.label}</td><td><StatusPill s={c.status} /></td><td style={{ color: "var(--mut)", fontSize: 12 }}>{c.detail}</td></tr>
      ); })}
    </tbody></table>
  );
}

/* ───────────────────────── XSS ───────────────────────── */
export function XssPage({ go }: { go?: (id: string) => void }) {
  const [tab, setTab] = useState(0);
  const { checks, busy, run } = useChecks();
  const [text, setText] = useState(XSS_PAYLOADS[1].text);
  const [res, setRes] = useState<{ safe: boolean; rules: string[]; enc: string; raw: string } | null>(null);
  const [battery, setBattery] = useState<{ name: string; flagged: boolean }[] | null>(null);
  const [violations, setViolations] = useState(0);

  useEffect(() => {
    const h = () => setViolations((v) => v + 1);
    document.addEventListener("securitypolicyviolation", h);
    return () => document.removeEventListener("securitypolicyviolation", h);
  }, []);

  const analyze = () => {
    const v = validateAndLog(text, "XSS Security page");
    setRes({ safe: v.safe, rules: RULES.filter((r) => r.re.test(text)).map((r) => r.name), enc: escapeHtml(text), raw: text });
  };
  const runBattery = () => setBattery(XSS_PAYLOADS.map((p) => ({ name: p.name, flagged: !checkInput(p.text).safe })));
  const flagged = battery ? battery.filter((b) => b.flagged).length : 0;

  return (
    <Shell scene="shield" sceneCfg={{ layers: ["VALIDATE", "ESCAPE", "CSP", "LOG"], offset: 1 }} demo={[{label:"Payload",text:"An attacker types script markup into an input.",bad:true},{label:"Validate",text:"The validator matches script tags, event handlers and encoded tricks."},{label:"Escape",text:"Anything stored or shown is converted to plain text, so it cannot run."},{label:"CSP",text:"Even if code slipped through, the browser refuses inline scripts."},{label:"Log",text:"The attempt is recorded in the Security Status Center."}]} go={go} next={[["ddos","DoS / DDoS detection"],["threat","Threat model"],["architecture","Secure architecture"]]} title="XSS Security" sub="Cross-site scripting defense built into this website: input validation, output escaping, and Content-Security-Policy" tab={tab} setTab={setTab} refLabel="Interactive attack lab" refSrc="/xss-lab.html">
      <XssExplainer />
      <XssSpot />
      <div className="nm-grid2">
        <div className="nm-card">
          <h2>Payload tester</h2>
          <div className="sub">Type or pick a payload. It is analyzed by the same validator that protects the chat and forms. It is never executed.</div>
          <div className="nm-row" style={{ marginBottom: 8 }}>
            <select className="nm-sel" aria-label="Sample payload" onChange={(e) => setText(e.target.value)} value="">
              <option value="" disabled>Load a sample payload…</option>
              {XSS_PAYLOADS.map((p) => <option key={p.name} value={p.text}>{p.name}</option>)}
            </select>
          </div>
          <textarea className="nm-ta" value={text} onChange={(e) => setText(e.target.value)} aria-label="Payload to analyze" />
          <div className="nm-row" style={{ marginTop: 10 }}><button className="nm-btn" onClick={analyze}>Analyze</button></div>
          {res && (
            <table style={{ marginTop: 12 }}><tbody>
              <tr><td>Validator verdict</td><td><span className={`pill ${res.safe ? "ok" : "bad"}`}>{res.safe ? "ALLOWED" : "BLOCKED"}</span> {!res.safe && <span style={{ color: "var(--mut)", fontSize: 12 }}>logged to Security Status Center</span>}</td></tr>
              <tr><td>Patterns matched</td><td>{res.rules.length ? res.rules.join(", ") : "none"}</td></tr>
              <tr><td>Escaped output (what is stored/rendered)</td><td className="nm-mono">{res.enc}</td></tr>
              <tr><td>Displayed on the page as plain text</td><td className="nm-mono">{res.raw}</td></tr>
            </tbody></table>
          )}
          {res && <p className="bg-verdict"><b>In plain English:</b> {res.safe ? "This looks like ordinary text, so it was allowed. Nothing in it can run as code." : `Blocked. The checker spotted ${res.rules.length ? res.rules.join(", ") : "a code-like pattern"}, which is how an attack tries to run code on a page. Even if it had slipped through, the page would show it as plain text (last row above).`}</p>}
          <div className="nm-note">The last row is rendered by React as text, so the browser shows the characters instead of running them. That is the second layer of defense, and it works even when the validator misses a payload.</div>
        </div>
        <div className="nm-card">
          <h2>Payload battery</h2>
          <div className="sub">Runs {XSS_PAYLOADS.length} common XSS payloads against the validator.</div>
          <div className="nm-row"><button className="nm-btn" onClick={runBattery}>Run all payloads</button>{battery && <b>{flagged} of {battery.length} flagged</b>}</div>
          {battery && (
            <table style={{ marginTop: 12 }}><thead><tr><th>Payload</th><th>Validator</th></tr></thead><tbody>
              {battery.map((b) => <tr key={b.name}><td>{b.name}</td><td><span className={`pill ${b.flagged ? "ok" : "warn"}`}>{b.flagged ? "FLAGGED" : "MISSED"}</span></td></tr>)}
            </tbody></table>
          )}
          {battery && flagged < battery.length && <div className="nm-note">A missed payload is not rendered as code: output escaping and the Content-Security-Policy still stop it. Pattern validators cannot catch every encoding trick, which is why the layers exist.</div>}
        </div>
      </div>
      <XssGlossary />
      <SqlDefense />
      <div className="nm-card">
        <div className="nm-row" style={{ justifyContent: "space-between" }}><div><h2>Defense layers on this website</h2><div className="sub">Each line is tested when this page opens.</div></div><button className="nm-btn ghost" disabled={busy} onClick={run}>{busy ? "Testing…" : "Re-run tests"}</button></div>
        <CheckTable checks={checks} ids={["xss-input", "benign-input", "csp", "nosniff", "frame"]} />
        <div className="nm-note">Content-Security-Policy violations seen by this page since it opened: <b>{violations}</b>. Output escaping is provided by React, which turns every displayed value into text.</div>
      </div>
    </Shell>
  );
}

/* ───────────────────────── DoS / DDoS ───────────────────────── */
type Det = { model: string; p: number; r: number; f1: number; fpr: number };
type DdosData = { title: string; dets: Det[] };

export function DdosPage({ go }: { go?: (id: string) => void }) {
  const [tab, setTab] = useState(0);
  const [rate, setRate] = useState(25);
  const [mitigate, setMitigate] = useState(true);
  const [running, setRunning] = useState(false);
  const [series, setSeries] = useState<number[]>(Array(40).fill(0));
  const [sent, setSent] = useState(0);
  const [blocked, setBlocked] = useState(0);
  const [alert, setAlert] = useState<{ at: number; rps: number; base: number; delay: number } | null>(null);
  const [research, setResearch] = useState<DdosData[] | null>(null);
  const win = useRef<number[]>([]);
  const counter = useRef(0);
  const startedAt = useRef(0);
  const alerted = useRef(false);
  const hist = useRef<number[]>([]);
  const mitRef = useRef(mitigate);
  mitRef.current = mitigate;

  useEffect(() => {
    fetch(asset("/research-data/ddos/ddos_results.json")).then((r) => r.json()).then((d) => {
      const out: DdosData[] = [];
      for (const k of Object.keys(d.results)) {
        const x = d.results[k];
        out.push({ title: x.title, dets: Object.keys(x.detectors).map((m) => ({ model: m, p: x.detectors[m].precision, r: x.detectors[m].recall, f1: x.detectors[m].f1, fpr: x.detectors[m].false_positive_rate })) });
      }
      setResearch(out);
    }).catch(() => setResearch(null));
  }, []);

  // detector: runs once per second
  useEffect(() => {
    const id = window.setInterval(() => {
      const rps = counter.current; counter.current = 0;
      win.current = [...win.current, rps].slice(-40);
      setSeries(Array<number>(40).fill(0).concat(win.current).slice(-40));
      const base = hist.current.length ? hist.current.reduce((a, b) => a + b, 0) / hist.current.length : 0;
      const sd = hist.current.length > 1 ? Math.sqrt(hist.current.reduce((a, b) => a + (b - base) ** 2, 0) / hist.current.length) : 0;
      const limit = Math.max(20, base + 4 * Math.max(sd, 1));
      if (rps > limit && !alerted.current) {
        alerted.current = true;
        const delay = (Date.now() - startedAt.current) / 1000;
        setAlert({ at: Date.now(), rps, base, delay });
        addSecurityEvent({ event: `DOS_PATTERN_DETECTED — single-source request rate ${rps}/s against baseline ${base.toFixed(1)}/s${mitRef.current ? "; throttle engaged" : ""}`, severity: "WARNING", status: mitRef.current ? "LIMITED" : "OBSERVED", source: "SIMULATION" });
      }
      if (rps <= limit) hist.current = [...hist.current, rps].slice(-30);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  // win ordering: newest value is last; display is padded to 40
  const start = () => {
    setSent(0); setBlocked(0); setAlert(null); alerted.current = false; startedAt.current = Date.now(); setRunning(true);
    let total = 0; const cap = 1000; const per = Math.max(1, Math.round(rate / 10)); let ticks = 0;
    const id = window.setInterval(() => {
      ticks++;
      for (let i = 0; i < per && total < cap; i++) {
        total++; counter.current++;
        if (mitRef.current && !checkRateLimit("ddos-lab", 20, 1000).allowed) { setBlocked((b) => b + 1); continue; }
        setSent((s) => s + 1);
        fetch(asset(`/index.html?flood=${total}`), { method: "HEAD", cache: "no-store" }).catch(() => undefined);
      }
      if (ticks >= 80 || total >= cap) { window.clearInterval(id); setRunning(false); }
    }, 100);
  };

  return (
    <Shell scene="flood" sceneCfg={{ story: "ddos", unit: "REQUESTS / SECOND", base: 5, peak: 100, limit: 20 }} demo={[{label:"Normal",text:"About 5 requests per second. The detector learns this baseline."},{label:"Flood",text:"The rate jumps to 100 requests per second.",bad:true},{label:"Detect",text:"The rate passes baseline plus 4 standard deviations, so an alert is raised."},{label:"Throttle",text:"The token bucket drops every request above 20 per second."},{label:"Recover",text:"The rate returns to normal and the site stays responsive."}]} go={go} next={[["botnet","Botnet detection"],["models","Model comparison"],["xss","XSS security"]]} title="DoS / DDoS Detection" sub="A working request-rate detector and throttle, plus measured results from machine-learning detectors on real attack traffic" tab={tab} setTab={setTab} refLabel="Research report" refSrc="/dos-ddos-detection.html">
      <div className="nm-grid2">
        <div className="nm-card">
          <h2>Flood simulator and detector</h2>
          <div className="sub">Sends real requests to this site's own server for 8 seconds (capped at 1,000). The detector learns a baseline from recent quiet seconds and alerts when the rate passes baseline + 4 standard deviations, with a floor of 20 requests per second.</div>
          <div className="nm-row">
            <select className="nm-sel" aria-label="Request rate" value={rate} onChange={(e) => setRate(Number(e.target.value))} disabled={running}>
              <option value={5}>Normal browsing (about 5 per second)</option><option value={25}>Heavy burst (about 25 per second)</option><option value={100}>Flood (about 100 per second)</option>
            </select>
            <label style={{ fontSize: 13 }}><input type="checkbox" checked={mitigate} onChange={(e) => setMitigate(e.target.checked)} /> Throttle (20 requests per second)</label>
            <button className="nm-btn" disabled={running} onClick={start}>{running ? "Running…" : "Start"}</button>
          </div>
          <div style={{ marginTop: 12 }}><Spark data={series} color="#ffb020" unit="req/s" max={30} /></div>
          <table><tbody>
            <tr><td>Requests sent to server</td><td>{sent}</td></tr>
            <tr><td>Requests blocked by throttle</td><td>{blocked}</td></tr>
            <tr><td>Detector</td><td>{alert ? <span className="pill bad">ATTACK PATTERN</span> : <span className="pill ok">NORMAL</span>}</td></tr>
            {alert && <tr><td>Alert</td><td>{alert.rps} req/s vs baseline {alert.base.toFixed(1)} req/s, detected {alert.delay.toFixed(1)} s after start</td></tr>}
          </tbody></table>
          <div className="nm-note">One browser is one source, so this shows a DoS pattern. A distributed attack (DDoS) needs many sources, which a single page cannot create honestly. The research results on the right cover real DDoS traffic. Alerts appear in the Security Status Center as simulation events.</div>
        </div>
        <div className="nm-card">
          <h2>Measured detection on real attack traffic</h2>
          <div className="sub">CICIDS2017 flows. Detectors were trained only on normal (Monday) traffic.</div>
          {research ? research.map((d) => (
            <div key={d.title} style={{ marginBottom: 14 }}>
              <b style={{ fontSize: 13 }}>{d.title}</b>
              <table><thead><tr><th>Detector</th><th>Precision</th><th>Recall</th><th>F1</th><th>False alarms</th></tr></thead><tbody>
                {d.dets.map((x) => <tr key={x.model}><td>{x.model}</td><td>{x.p.toFixed(3)}</td><td>{x.r.toFixed(3)}</td><td>{x.f1.toFixed(3)}</td><td>{(x.fpr * 100).toFixed(1)}%</td></tr>)}
              </tbody></table>
            </div>
          )) : <div className="nm-note">Research results are not available on this host.</div>}
          <div className="nm-note">Reading the numbers: a simple rule and Isolation Forest score near zero here, while One-Class SVM catches much of the DoS traffic and part of the DDoS traffic with more false alarms. Detection works partly, not fully.</div>
        </div>
      </div>
      <AttackLab />
      <div className="nm-card">
        <h2>Protections configured on the server</h2>
        <div className="sub">From server/index.cjs. They apply when the backend is running.</div>
        <table><thead><tr><th>Endpoint</th><th>Limit</th></tr></thead><tbody>
          <tr><td>/api/auth (sign-in and registration)</td><td>30 requests per 15 minutes per client</td></tr>
          <tr><td>/api/ai/chat</td><td>10 requests per minute per client</td></tr>
          <tr><td>All JSON request bodies</td><td>64 KB maximum</td></tr>
        </tbody></table>
      </div>
    </Shell>
  );
}

/* ───────────────────────── Threat model ───────────────────────── */
const STRIDE: { cat: string; threat: string; asset: string; control: string; checks: string[]; L: number; I: number }[] = [
  { cat: "Spoofing", threat: "An attacker signs in as another user", asset: "User accounts", control: "bcrypt password hashing, one-time-code MFA, rate-limited sign-in", checks: ["sqli", "rbac"], L: 3, I: 5 },
  { cat: "Tampering", threat: "Script or markup injected through an input (XSS)", asset: "Pages and chat", control: "Input validation, React output escaping, Content-Security-Policy", checks: ["xss-input", "benign-input", "csp"], L: 4, I: 4 },
  { cat: "Repudiation", threat: "A user denies an action that was taken", asset: "Audit trail", control: "Security event log and database audit records", checks: ["event-log"], L: 2, I: 3 },
  { cat: "Information disclosure", threat: "Data leaks through sniffing, framing or plain HTTP", asset: "Sessions and data", control: "HTTPS, nosniff, frame-ancestors", checks: ["https", "nosniff", "frame"], L: 3, I: 4 },
  { cat: "Denial of service", threat: "A request flood makes the site unusable", asset: "Availability", control: "Client throttle, server rate limits, flood detector", checks: ["rate-limit"], L: 4, I: 4 },
  { cat: "Elevation of privilege", threat: "A normal user calls an administrator function", asset: "Admin API", control: "Authentication and role checks on every protected route", checks: ["rbac"], L: 2, I: 5 },
];

export function ThreatModelPage({ go }: { go?: (id: string) => void }) {
  const [tab, setTab] = useState(0);
  const { checks, busy, run } = useChecks();
  const [sev, setSev] = useState<Record<string, number>>({});
  const rows = STRIDE.map((r) => {
    const cs = r.checks.map((id) => byId(checks, id));
    const st: Status = cs.some((c) => c.status === "fail") ? "fail" : cs.some((c) => c.status === "pass") ? "pass" : cs.every((c) => c.status === "idle") ? "idle" : "na";
    const untested = cs.filter((c) => c.status === "na").length;
    const likelihood = sev[r.cat] ?? r.L;
    return { ...r, st, untested, likelihood, score: likelihood * r.I };
  });
  const failed = rows.filter((r) => r.st === "fail").length;
  return (
    <Shell scene="stride" demo={[{label:"Assets",text:"List what needs protecting: accounts, pages, chat and the admin API."},{label:"Threats",text:"Walk through STRIDE: six ways each asset can be attacked."},{label:"Controls",text:"Match each threat to a control that exists in the code."},{label:"Test",text:"Run a live test for every control and record pass or fail."},{label:"Risk",text:"Score likelihood times impact to decide what to fix first."}]} go={go} next={[["architecture","Secure architecture"],["xss","XSS security"],["ddos","DoS / DDoS detection"]]} title="Threat Model" sub="STRIDE threats for this website, each tied to a control that is tested live" tab={tab} setTab={setTab} refLabel="Threat model report" refSrc="/threat-modeling.html">
      <div className="nm-kpis">
        <div className="nm-kpi"><div className="l">Threat categories</div><div className="v">{rows.length}</div><div className="s">STRIDE</div></div>
        <div className="nm-kpi"><div className="l">Controls verified</div><div className="v">{rows.filter((r) => r.st === "pass").length}<span>/ {rows.length}</span></div><div className="s">at least one live test passed</div></div>
        <div className="nm-kpi"><div className="l">Controls failing</div><div className="v">{failed}</div><div className="s">needs attention</div></div>
        <div className="nm-kpi"><div className="l">Highest risk score</div><div className="v">{Math.max(...rows.map((r) => r.score))}<span>/ 25</span></div><div className="s">likelihood × impact</div></div>
      </div>
      <div className="nm-card">
        <div className="nm-row" style={{ justifyContent: "space-between" }}><div><h2>Threats, controls and live verification</h2><div className="sub">Risk = likelihood × impact (1 to 5 each). Change a likelihood to see the score update. The ratings are my assessment, not measurements.</div></div>
          <button className="nm-btn" disabled={busy} onClick={run}>{busy ? "Testing…" : "Run all control tests"}</button></div>
        <table><thead><tr><th>Threat</th><th>Asset</th><th>Control in the code</th><th>Likelihood</th><th>Impact</th><th>Risk</th><th>Live test</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.cat}>
              <td><b>{r.cat}</b><div style={{ fontSize: 12, color: "var(--mut)" }}>{r.threat}</div></td>
              <td>{r.asset}</td><td style={{ fontSize: 12 }}>{r.control}</td>
              <td><select className="nm-sel" aria-label={`Likelihood for ${r.cat}`} value={r.likelihood} onChange={(e) => setSev({ ...sev, [r.cat]: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></td>
              <td>{r.I}</td>
              <td><span className={`pill ${r.score >= 16 ? "bad" : r.score >= 9 ? "warn" : "ok"}`}>{r.score}</span></td>
              <td><StatusPill s={r.st} />{r.untested > 0 && <div style={{ fontSize: 11, color: "var(--mut)" }}>{r.untested} test(s) need the backend or the published site</div>}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
      <div className="nm-card"><h2>Test evidence</h2><div className="sub">Every result from the last run.</div>
        <CheckTable checks={checks} ids={checks.map((c) => c.id)} />
      </div>
    </Shell>
  );
}

/* ───────────────────────── Architecture ───────────────────────── */
export function ArchitecturePage({ go }: { go?: (id: string) => void }) {
  const [tab, setTab] = useState(0);
  const { checks, busy, run } = useChecks();
  const layers: { name: string; role: string; items: string[]; ids: string[] }[] = [
    { name: "Browser", role: "React application", items: ["Input validation on every form and the chat", "React escapes all displayed text", "Client throttle on chat and flood-prone actions", "Security event log"], ids: ["xss-input", "benign-input", "rate-limit", "event-log"] },
    { name: "Hosting / edge", role: "Static files and headers", items: ["HTTPS", "Content-Security-Policy", "frame-ancestors and nosniff headers"], ids: ["https", "csp", "frame", "nosniff"] },
    { name: "API server", role: "Express on Node.js", items: ["Helmet security headers", "Rate limits on sign-in and AI chat", "Authentication and role-based access", "64 KB body limit"], ids: ["rbac"] },
    { name: "Database", role: "MySQL", items: ["User values are passed as query parameters, table names from a fixed list", "Passwords stored as bcrypt hashes", "Audit and incident tables"], ids: ["sqli"] },
  ];
  const lvl = (ids: string[]): Status => { const cs = ids.map((i) => byId(checks, i)); return cs.some((c) => c.status === "fail") ? "fail" : cs.some((c) => c.status === "pass") ? "pass" : cs.every((c) => c.status === "idle") ? "idle" : "na"; };
  return (
    <Shell scene="shield" sceneCfg={{ layers: ["BROWSER", "HOSTING", "API", "DATABASE"], offset: 0, finalBlock: true }} demo={[{label:"Browser",text:"Input is validated and escaped before anything leaves the page."},{label:"Hosting",text:"HTTPS and security headers protect the page itself."},{label:"API",text:"Authentication, roles and rate limits check every request."},{label:"Database",text:"Queries use parameters, so input cannot change the query."},{label:"Blocked",text:"A bad request is stopped at the first layer that notices it.",bad:true}]} go={go} next={[["threat","Threat model"],["network","Security dashboard"],["monitor","Network monitor"]]} title="Secure Architecture" sub="The four layers of this website, the controls at each layer, and a live test of each control" tab={tab} setTab={setTab} refLabel="Architecture report" refSrc="/secure-architecture.html">
      <div className="nm-card">
        <div className="nm-row" style={{ justifyContent: "space-between" }}><div><h2>Layers and trust boundaries</h2><div className="sub">Requests flow left to right. Each arrow crosses a trust boundary, so every layer checks its input again.</div></div>
          <button className="nm-btn" disabled={busy} onClick={run}>{busy ? "Testing…" : "Verify all layers"}</button></div>
        <div className="nm-layer">
          {layers.map((l, i) => (
            <div key={l.name}>
              <h3>{i + 1}. {l.name} <StatusPill s={lvl(l.ids)} /></h3>
              <div style={{ fontSize: 12, color: "var(--mut)" }}>{l.role}</div>
              <ul>{l.items.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </div>
        <div className="nm-note">Browser → Hosting → API → Database. "Not testable here" means the check needs the backend running or the published HTTPS site, so it was not claimed as passed.</div>
      </div>
      <div className="nm-card"><h2>Control tests</h2><div className="sub">Run when this page opened. Use "Verify all layers" to run them again.</div>
        <CheckTable checks={checks} ids={checks.map((c) => c.id)} />
      </div>
    </Shell>
  );
}
