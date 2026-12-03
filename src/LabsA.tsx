import { useEffect, useMemo, useRef, useState } from "react";
import { Frame } from "./LabFrame";
import { askAssistant } from "./NexusAI";
import { MailSim } from "./LabsE";
import { FakeAccount } from "./LabsH";

const rnd = (n: number) => Math.floor(Math.random() * n);
const pick = <T,>(a: readonly T[]): T => a[rnd(a.length)]!;
const shuffle = <T,>(a: readonly T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };

/* ───────── About: an assistant you can ask anything ───────── */
const CMD: Record<string, string[]> = {
  help: ["Ask me anything, like you would a chat assistant.", "Shortcuts: whoami, education, skills, interests, hobbies, nexus, clear", "Try: \"explain a DDoS attack\", \"what is SQL injection?\", \"how do firewalls work?\""],
  whoami: ["Revon Moore", "IT major, Cybersecurity minor, Kean University", "I learn technology by working with it and figuring out how things operate."],
  education: ["Kean University (senior year)", "Major: Information Technology", "Minor: Cybersecurity"],
  skills: ["Python · Linux · Databases · Web development", "Systems administration · Networking · Cloud · Troubleshooting"],
  interests: ["Networking and systems administration", "IT infrastructure, with a path toward leadership roles"],
  hobbies: ["Gaming, TV shows and anime, comics and books, building computers"],
  nexus: ["Nexus: a network traffic monitoring and detection project.", "You are looking at it. Try the labs under Security Operations."],
};
type Msg = { c: string; o: string[]; pending?: boolean };
export function TermAI() {
  const [hist, setHist] = useState<Msg[]>([{ c: "help", o: CMD.help! }]); const [v, setV] = useState(""); const [busy, setBusy] = useState(false); const body = useRef<HTMLDivElement>(null); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { const e = body.current; if (e) e.scrollTop = e.scrollHeight; }, [hist]);
  const type = (idx: number, text: string) => { let i = 0; const lines = text.split("\n"); const total = text.length; const step = () => { if (!alive.current) return; i = Math.min(total, i + Math.max(3, Math.ceil(total / 90))); const shown = text.slice(0, i).split("\n"); setHist((h) => h.map((m, k) => (k === idx ? { ...m, o: shown.length ? shown : lines, pending: i < total } : m))); if (i < total) setTimeout(step, 16); else setBusy(false); }; step(); };
  const run = async (raw: string) => {
    const k = raw.trim(); if (!k || busy) return; const low = k.toLowerCase();
    if (low === "clear") { setHist([]); return; }
    if (CMD[low]) { setHist((h) => [...h, { c: k, o: CMD[low]! }]); return; }
    setBusy(true); let idx = 0; setHist((h) => { idx = h.length; return [...h, { c: k, o: ["thinking…"], pending: true }]; });
    let ans = ""; try { ans = await askAssistant(k, "about"); } catch { ans = "I couldn't reach the assistant just now. Try a shortcut like whoami or skills."; }
    type(idx, ans || "I don't have an answer for that yet. Try rephrasing, or type help.");
  };
  const chips = ["what is a DDoS attack?", "explain SQL injection", "how does a firewall work?", "what are your skills?", "what is Nexus?"];
  return (
    <Frame eyebrow="Ask it anything" title="Chat with the Nexus assistant." note="Answers come from the site's built-in assistant. Questions it can't answer locally go to the AI service when your server has one configured.">
      <div className="tm"><div className="tm-body" ref={body}>{hist.map((h, i) => <div key={i}><p className="tm-c"><i>you</i> › {h.c}</p>{h.o.map((l, j) => <p key={j} className={h.pending ? "tm-pend" : ""}>{l}</p>)}</div>)}</div>
        <form className="tm-in" onSubmit={(e) => { e.preventDefault(); void run(v); setV(""); }}><span>›</span><input value={v} onChange={(e) => setV(e.target.value)} aria-label="Ask the assistant" spellCheck={false} autoComplete="off" placeholder="Ask anything, or type help" /><button className="lb-btn" disabled={busy}>Send</button></form></div>
      <div className="ar-btns" style={{ marginTop: 12 }}>{chips.map((k) => <button key={k} className="lb-btn ghost" onClick={() => void run(k)}>{k}</button>)}{["whoami", "skills", "education"].map((k) => <button key={k} className="lb-btn ghost" onClick={() => void run(k)}>{k}</button>)}</div>
    </Frame>
  );
}

/* ───────── Generated phishing emails (endless, three difficulty levels) ───────── */
const BR: { n: string; d: string; topic: string[] }[] = [
  { n: "PayPal", d: "paypal.com", topic: ["a payment of $%A% to %P%", "a new device sign-in", "a limit on your account"] },
  { n: "Amazon", d: "amazon.com", topic: ["your order #%O%", "a delivery attempt", "a gift card balance"] },
  { n: "Microsoft", d: "microsoft.com", topic: ["unusual sign-in activity", "your Office 365 password expiring", "a shared document"] },
  { n: "Netflix", d: "netflix.com", topic: ["a failed payment", "a new device on your account", "your plan changing"] },
  { n: "Chase", d: "chase.com", topic: ["a suspicious charge of $%A%", "a statement ready to view", "a card replacement"] },
  { n: "Kean University", d: "kean.edu", topic: ["your financial aid", "course registration", "a parking permit"] },
  { n: "DHL", d: "dhl.com", topic: ["a package waiting for you", "a customs fee", "a missed delivery"] },
  { n: "Apple", d: "apple.com", topic: ["your Apple ID being locked", "a purchase of $%A%", "an iCloud storage warning"] },
  { n: "Google", d: "google.com", topic: ["a security alert", "a new sign-in from %C%", "storage almost full"] },
  { n: "LinkedIn", d: "linkedin.com", topic: ["a message from a recruiter", "a profile view", "a connection request"] },
  { n: "Zoom", d: "zoom.us", topic: ["a missed meeting recording", "your account being deactivated", "a new meeting invite"] },
];
const FIRST = ["Jordan", "Priya", "Marcus", "Elena", "Dev", "Sofia", "Chris", "Aisha", "Tyler", "Mei"]; const CITIES = ["Lagos", "Moscow", "Hanoi", "Sao Paulo", "Kyiv", "Mumbai"];
const fillT = (t: string) => t.replace("%A%", String(20 + rnd(900))).replace("%P%", pick(["Alex R.", "ShopNow LLC", "TechDeal Inc"])).replace("%O%", String(100000 + rnd(900000))).replace("%C%", pick(CITIES));
const squat = (d: string): { dom: string; flag: string } => {
  const [name, tld] = [d.slice(0, d.lastIndexOf(".")), d.slice(d.lastIndexOf(".") + 1)]; const k = rnd(7);
  if (k === 0 && /[lo]/.test(name)) { const r = name.replace(/l/, "1").replace(/o/, "0"); return { dom: r + "." + tld, flag: `"${r}.${tld}" swaps letters for digits` }; }
  if (k === 1) { const i = 1 + rnd(name.length - 1), r = name.slice(0, i) + name[i] + name.slice(i); return { dom: r + "." + tld, flag: `"${r}.${tld}" has a doubled letter` }; }
  if (k === 2) { const r = name + pick(["-support", "-secure", "-verify", "-help"]); return { dom: r + ".com", flag: `"${r}.com" is not the company's real domain` }; }
  if (k === 3) { return { dom: name + "." + pick(["co", "net", "io", "top", "xyz"]), flag: `Wrong ending: the real site is ${d}` }; }
  if (k === 4) { const r = name.replace("m", "rn"); if (r !== name) return { dom: r + "." + tld, flag: `"${r}.${tld}" replaces m with r+n` }; }
  if (k === 5) { const suf = pick(["secure-login.net", "account-check.com", "verify-id.top"]); return { dom: d + "." + suf, flag: `"${d}" is only a prefix. The domain really ends in ${suf}` }; }
  return { dom: name.replace(/a/, "а") + "." + tld, flag: "Contains a look-alike character from another alphabet" };
};
type Mail = { from: string; addr: string; subj: string; body: string[]; link: string; href: string; att?: string; phish: boolean; flags: string[]; level: number };
const URG = ["within 24 hours", "immediately", "in the next 2 hours", "today"];
function genMail(level: number): Mail {
  const b = pick(BR), name = pick(FIRST), topic = fillT(pick(b.topic)), phish = Math.random() < 0.58;
  if (phish) {
    const sq = squat(b.d), flags: string[] = []; let addr = `no-reply@${sq.dom}`, from = b.n, href = `https://${sq.dom}/verify`, link = "Verify now", subj = "", body: string[] = [], att: string | undefined;
    if (level === 1) { subj = pick([`URGENT: ${b.n} account suspended`, `Action required: ${topic}`, `Your ${b.n} account will be closed`]); body = [`Dear customer,`, `We noticed a problem with ${topic}. Click the link ${pick(URG)} or your account will be locked.`]; flags.push(sq.flag, "Generic greeting instead of your name", "Threat plus a deadline"); if (Math.random() < 0.5) { att = pick(["invoice.pdf.exe", "Statement_" + rnd(9999) + ".zip", "verify_account.scr"]); flags.push(`Attachment "${att}" is a program in disguise`); } }
    else if (level === 2) { subj = pick([`${b.n}: ${topic}`, `Security notice about ${topic}`]); body = [`Hi ${name},`, `We detected activity related to ${topic}. Please confirm it was you ${pick(URG)}.`]; addr = `${b.n.toLowerCase().replace(/\s/g, "")}.service@${sq.dom}`; flags.push(sq.flag, "Display name says " + b.n + " but the address is on a different domain"); link = `Review activity on ${b.d}`; href = `https://${sq.dom}/r/${rnd(99999)}`; flags.push(`Link text says ${b.d} but it really goes to ${sq.dom}`); }
    else { const sub = pick(["login", "secure", "accounts"]); const real = `https://${sub}.${b.d}.${pick(["session-check.net", "auth-portal.co", "id-review.com"])}/${rnd(9999)}`; subj = pick([`Re: ${topic}`, `Your ${b.n} receipt and next steps`]); body = [`Hi ${name},`, `Following up on ${topic} from earlier this week. Nothing is wrong, but please re-confirm your details so we can close the request.`, `Thanks for your patience,`, `${b.n} Customer Care`]; addr = `care@${sub === "login" ? "mail" : "notify"}.${b.d}.${pick(["mailer-svc.net", "msg-relay.com"])}`; link = `${sub}.${b.d}/confirm`; href = real; flags.push(`The domain ENDS in "${real.split("/")[2]!.split(".").slice(-2).join(".")}", not ${b.d}. Only the last parts matter`, "Polite, no panic, but still asks you to re-enter details through a link"); from = b.n + " Customer Care"; }
    return { from, addr, subj, body, link, href, att, phish: true, flags, level };
  }
  const flags = ["Domain exactly matches " + b.d, "Nothing asks for a password or payment details"]; let subj = "", body: string[] = [], link = "", href = "", addr = `no-reply@${b.d}`, att: string | undefined;
  if (level === 1) { subj = `Your ${b.n} receipt`; body = [`Hi ${name},`, `Thanks for your recent activity regarding ${topic}. You can review it any time by opening the app yourself.`]; link = "Open the app"; href = `https://${b.d}/app`; if (Math.random() < .4) att = `receipt_${rnd(9999)}.pdf`; }
  else if (level === 2) { subj = `Security alert: ${topic}`; body = [`Hi ${name},`, `We noticed ${topic}. If this was you, no action is needed. If not, secure your account from the official site.`]; addr = `security@accounts.${b.d}`; link = `Go to ${b.d}`; href = `https://${b.d}/security`; flags.push("Sounds urgent, but real sites say it plainly and send you to the normal address", "Subdomain accounts." + b.d + " belongs to the company"); }
  else { subj = pick([`Password reset requested`, `Your verification code`]); body = [`Hi ${name},`, `You asked to reset your password a few minutes ago. If this was you, use the button below within 30 minutes. If it wasn't, ignore this email and nothing changes.`]; addr = `no-reply@${b.d}`; link = "Reset password"; href = `https://${b.d}/reset?token=${(Math.random() + 1).toString(36).slice(2, 12)}`; flags.push("Looks urgent and has a link, BUT it is a reset YOU requested, from the exact domain", "Tells you to ignore it if you didn't ask"); }
  return { from: b.n, addr, subj, body, link, href, att, phish: false, flags, level };
}

/* ───────── Fake link spotter ───────── */
function genLinks(): { urls: string[]; bad: number; why: string } {
  const b = pick(BR), name = b.d.slice(0, b.d.lastIndexOf(".")), k = rnd(5);
  const legit = () => pick([`https://${b.d}/signin`, `https://www.${b.d}/account/orders`, `https://accounts.${b.d}/login?next=%2Fhome`, `https://support.${b.d}/help/${rnd(999)}`]);
  const bads: [string, string][] = [[`https://${b.d.replace("o", "0")}/signin`, "Zero instead of the letter o"], [`https://${b.d}.account-verify.net/login`, `The domain really ends in account-verify.net. ${b.d} is just a prefix`], [`https://${b.d}@${pick(["203.0.113." + rnd(250), "login-check.top"])}/signin`, "Everything before the @ is ignored. The real host is after it"], [`https://${name}-support-login.com/signin`, "Not the company's domain. Extra words glued on with hyphens"], [`https://xn--${name}-9xa.com/signin`, "xn-- marks look-alike foreign characters (punycode)"]];
  const bad = bads[k]!, urls = new Set<string>(); while (urls.size < 3) urls.add(legit());
  const arr = [...urls]; const pos = rnd(4); arr.splice(pos, 0, bad[0]); return { urls: arr, bad: pos, why: bad[1] };
}

/* ───────── Password cracker ───────── */
const COMMON = ["password", "123456", "qwerty", "letmein", "welcome", "admin", "iloveyou", "monkey", "dragon", "football", "abc123", "111111", "login"];
const WORDS = ["copper", "lantern", "river", "orbit", "maple", "falcon", "velvet", "harbor", "quartz", "meadow", "tundra", "ember", "pixel", "saddle", "glacier", "nickel", "violet", "anchor", "pepper", "comet"];
function analyze(pw: string) {
  if (!pw) return null; let cs = 0; if (/[a-z]/.test(pw)) cs += 26; if (/[A-Z]/.test(pw)) cs += 26; if (/\d/.test(pw)) cs += 10; if (/[^a-zA-Z0-9]/.test(pw)) cs += 33;
  let bits = pw.length * Math.log2(cs || 1); const low = pw.toLowerCase(); const notes: string[] = [];
  if (COMMON.some((c) => low.includes(c))) { bits = Math.min(bits, 14); notes.push("Contains one of the most common passwords. Attackers try these first."); }
  if (/(.)\1{2,}/.test(pw)) { bits -= 6; notes.push("Repeated characters are easy to guess."); } if (/(?:0123|1234|2345|abcd|qwer|asdf)/i.test(pw)) { bits -= 8; notes.push("Keyboard or number sequence."); }
  if (/(19|20)\d\d/.test(pw)) { bits -= 5; notes.push("Contains a year."); } if (pw.length < 10) notes.push("Short. Length matters more than symbols."); bits = Math.max(1, bits);
  const g = 2 ** bits; return { bits, online: g / 2 / 100, offline: g / 2 / 1e10, notes };
}
const human = (s: number) => s < 1 ? "instantly" : s < 60 ? `${Math.round(s)} seconds` : s < 3600 ? `${Math.round(s / 60)} minutes` : s < 86400 ? `${Math.round(s / 3600)} hours` : s < 31557600 ? `${Math.round(s / 86400)} days` : s < 31557600 * 1e3 ? `${Math.round(s / 31557600)} years` : s < 31557600 * 1e9 ? `${(s / 31557600 / 1e6).toExponential(1).replace("e+", " × 10^")} million years`.replace("million years", "years") : "longer than the age of the universe";

/* ───────── SOC alert generator ───────── */
const ip = () => `${pick([203, 198, 185, 45, 91])}.${rnd(255)}.${rnd(255)}.${rnd(255)}`;
const ALERTS: (() => { t: string; a: "Block" | "Ignore" | "Escalate"; why: string })[] = [
  () => { const n = 150 + rnd(900); return { t: `${n} failed logins for 'admin' from ${ip()} in 60 seconds`, a: "Block", why: "Brute force from one source. Block it." }; },
  () => ({ t: `${pick(FIRST)} signed in from their usual laptop at ${9 + rnd(3)}:${10 + rnd(49)}`, a: "Ignore", why: "Normal behavior for this user." }),
  () => ({ t: `Port scan: ${20 + rnd(60)} ports probed in ${2 + rnd(5)} seconds from ${ip()}`, a: "Block", why: "Reconnaissance. Block and watch for follow-up." }),
  () => ({ t: `Service account exported the users table at ${rnd(4)}:${10 + rnd(49)} am`, a: "Escalate", why: "Possible data theft at an odd hour. A human must investigate." }),
  () => ({ t: `Signed software update downloaded over HTTPS from the vendor`, a: "Ignore", why: "Expected and signed." }),
  () => ({ t: `${pick(FIRST)} clicked a link in an email reported as phishing ${2 + rnd(8)} minutes ago`, a: "Escalate", why: "Credentials may be stolen. Escalate and reset them." }),
  () => ({ t: `UDP flood: ${300 + rnd(900)} Mbps aimed at the web server from ${20 + rnd(300)} addresses`, a: "Block", why: "Volumetric DoS. Throttle and block." }),
  () => ({ t: `New phone joined the guest Wi-Fi`, a: "Ignore", why: "Guest network is isolated by design." }),
  () => ({ t: `${pick(FIRST)}'s account logged in from ${pick(CITIES)} 6 minutes after logging in from New Jersey`, a: "Escalate", why: "Impossible travel. The account is likely compromised." }),
  () => ({ t: `Nightly backup finished ${rnd(40)} minutes later than usual`, a: "Ignore", why: "Slow, but nothing suspicious. Note it and move on." }),
  () => ({ t: `Workstation beaconing to ${ip()} every 60.0 seconds, exactly`, a: "Escalate", why: "Perfectly regular call-home is a botnet signature. Isolate the host." }),
  () => ({ t: `<script> payload in a comment field from ${ip()}`, a: "Block", why: "XSS attempt. The WAF should block and ban the source." }),
  () => ({ t: `Admin ran a vulnerability scan on the staging server (change ticket #${rnd(900)} approved)`, a: "Ignore", why: "Approved, expected activity." }),
];
const genAlert = () => pick(ALERTS)();

/* ───────── The hub ───────── */
type Tab = "phish" | "link" | "pw" | "acct" | "soc";
export function SimHub() {
  const [tab, setTab] = useState<Tab>("phish");
  return (
    <Frame eyebrow="Simulation hub" title="Fresh scenarios every time. How sharp are you?" note="Every scenario is generated randomly, so no two rounds are the same. All names and domains are made up.">
      <div className="ar-btns">{([["phish", "Phish or legit"], ["link", "Spot the fake link"], ["pw", "Password cracker"], ["acct", "Fake account spotter"], ["soc", "SOC analyst"]] as [Tab, string][]).map(([k, n]) => <button key={k} className={"lb-btn" + (tab === k ? "" : " ghost")} onClick={() => setTab(k)}>{n}</button>)}</div>
      {tab === "phish" && <MailSim />}{tab === "link" && <LinkGame />}{tab === "pw" && <PwGame />}{tab === "acct" && <FakeAccount />}{tab === "soc" && <SocGame />}
    </Frame>
  );
}

function Score({ s, streak, tot, ok }: { s: number; streak: number; tot: number; ok: number }) {
  return <div className="sh-score"><div><small>Score</small><b>{s}</b></div><div><small>Streak</small><b className={streak >= 3 ? "hot" : ""}>{streak}{streak >= 3 ? " 🔥" : ""}</b></div><div><small>Accuracy</small><b>{tot ? Math.round((ok / tot) * 100) : 0}%</b></div></div>;
}
export function PhishGame() {
  const [st, setSt] = useState({ s: 0, streak: 0, tot: 0, ok: 0 }); const lv = () => Math.min(3, 1 + Math.floor(st.streak / 3) + (Math.random() < 0.15 ? 1 : 0)); const [m, setM] = useState<Mail>(() => genMail(1)); const [res, setRes] = useState<boolean | null>(null); const [look, setLook] = useState(false);
  const ans = (p: boolean) => { if (res !== null) return; const ok = p === m.phish; setRes(ok); setSt((x) => ({ s: x.s + (ok ? 100 * m.level + (look ? 0 : 25) : 0), streak: ok ? x.streak + 1 : 0, tot: x.tot + 1, ok: x.ok + (ok ? 1 : 0) })); };
  const next = () => { setM(genMail(Math.min(3, lv()))); setRes(null); setLook(false); };
  return (<>
    <Score {...st} />
    <div className="ph-mail"><div className="ph-h"><b>Level {m.level === 1 ? "1 · Easy" : m.level === 2 ? "2 · Tricky" : "3 · Expert"}</b></div><div className="ph-h"><b>From:</b> {m.from} &lt;{m.addr}&gt;</div><div className="ph-h"><b>Subject:</b> {m.subj}</div>{m.body.map((l, i) => <p key={i}>{l}</p>)}
      <button className="ph-link" onClick={() => setLook(true)}>{m.link}</button>{look && <div className="ph-href">Link goes to: <code>{m.href}</code></div>}{m.att && <div className="ph-att">📎 {m.att}</div>}</div>
    {res === null ? <div className="ar-btns"><button className="lb-btn red" onClick={() => ans(true)}>Phishing</button><button className="lb-btn ok" onClick={() => ans(false)}>Legit</button><button className="lb-btn ghost" onClick={() => setLook(true)}>Inspect the link first (+25 if you do)</button></div>
      : <><p className={"lb-out big " + (res ? "good" : "bad")}>{res ? "Correct." : "Not quite."} It was {m.phish ? "a phishing email" : "legitimate"}.</p><ul className="sh-why">{m.flags.map((f, i) => <li key={i}>{f}</li>)}</ul><div className="ar-btns"><button className="lb-btn" onClick={next}>Next email</button></div></>}
  </>);
}
function LinkGame() {
  const [st, setSt] = useState({ s: 0, streak: 0, tot: 0, ok: 0 }); const [r, setR] = useState(genLinks); const [pick_, setPick] = useState<number | null>(null);
  const go = (i: number) => { if (pick_ !== null) return; setPick(i); const ok = i === r.bad; setSt((x) => ({ s: x.s + (ok ? 100 : 0), streak: ok ? x.streak + 1 : 0, tot: x.tot + 1, ok: x.ok + (ok ? 1 : 0) })); };
  return (<><Score {...st} /><p className="lb-out big">Exactly one of these links is fake. Click it.</p>
    <div className="lk-list">{r.urls.map((u, i) => <button key={u + i} className={"lk" + (pick_ === null ? "" : i === r.bad ? " bad" : i === pick_ ? " wrong" : "")} onClick={() => go(i)}>{u}</button>)}</div>
    {pick_ !== null && <><p className={"lb-out big " + (pick_ === r.bad ? "good" : "bad")}>{pick_ === r.bad ? "Correct." : "That one was real."} {r.why}</p><div className="ar-btns"><button className="lb-btn" onClick={() => { setR(genLinks()); setPick(null); }}>Next round</button></div></>}</>);
}
function PwGame() {
  const [pw, setPw] = useState(""); const a = useMemo(() => analyze(pw), [pw]); const [tick, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 70); return () => clearInterval(id); }, []);
  const scramble = (n: number) => Array.from({ length: n }, () => String.fromCharCode(33 + rnd(90))).join("");
  const wk = a ? a.offline < 1 : false;
  const gen = () => setPw([pick(WORDS), pick(WORDS), pick(WORDS), pick(WORDS)].join("-"));
  return (<>
    <input className="xs-in" type="text" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Type a password to test (nothing is sent anywhere)" aria-label="Password to test" autoComplete="off" spellCheck={false} />
    <div className="ar-btns"><button className="lb-btn" onClick={gen}>Generate a strong passphrase</button>{["password123", "Summer2024!", "Tr0ub4dor&3"].map((p) => <button key={p} className="lb-btn ghost" onClick={() => setPw(p)}>{p}</button>)}</div>
    {a && <><div className="pw-bar"><u style={{ width: Math.min(100, (a.bits / 80) * 100) + "%", background: a.bits < 28 ? "#ff3b5c" : a.bits < 50 ? "#ffa23d" : a.bits < 65 ? "#ffd24a" : "#3dffa0" }} /></div>
      <div className="pw-crack" aria-hidden="true">{wk ? <span className="r">{pw.split("").map((c, i) => (i < (tick % (pw.length + 4)) ? c : scramble(1))).join("")}</span> : <span className="g">{scramble(Math.min(28, Math.max(10, pw.length)))}</span>}</div>
      <div className="ds-stats"><div><small>Entropy</small><b>{Math.round(a.bits)} bits</b></div><div><small>Website with login limits</small><b className="y">{human(a.online)}</b></div><div><small>Stolen hash, fast GPU rig</small><b className={wk ? "r" : "g"}>{human(a.offline)}</b></div><div><small>Verdict</small><b className={wk ? "r" : a.bits < 50 ? "y" : "g"}>{wk ? "Cracked" : a.bits < 50 ? "Weak" : a.bits < 65 ? "Decent" : "Strong"}</b></div></div>
      {a.notes.length > 0 && <ul className="sh-why">{a.notes.map((n) => <li key={n}>{n}</li>)}</ul>}</>}
  </>);
}
function SocGame() {
  const [st, setSt] = useState({ s: 0, streak: 0, tot: 0, ok: 0 }); const [al, setAl] = useState(genAlert); const [left, setLeft] = useState(100); const [fb, setFb] = useState<{ ok: boolean; why: string } | null>(null);
  const spd = useRef(1.6); spd.current = Math.min(4, 1.6 + st.ok * 0.1);
  useEffect(() => { if (fb) return; const id = setInterval(() => setLeft((l) => Math.max(0, l - spd.current)), 100); return () => clearInterval(id); }, [fb, al]);
  useEffect(() => { if (left <= 0 && !fb) { setSt((x) => ({ ...x, streak: 0, tot: x.tot + 1 })); setFb({ ok: false, why: "Too slow. " + al.why }); } }, [left, fb, al]);
  const pickA = (a: string) => { if (fb) return; const ok = a === al.a; setSt((x) => ({ s: x.s + (ok ? 100 + Math.round(left) + x.streak * 20 : 0), streak: ok ? x.streak + 1 : 0, tot: x.tot + 1, ok: x.ok + (ok ? 1 : 0) })); setFb({ ok, why: al.why }); };
  const next = () => { setAl(genAlert()); setFb(null); setLeft(100); };
  return (<><Score {...st} /><div className="tr-bar"><u style={{ width: left + "%", background: left > 40 ? "var(--primary)" : "#ff4d6d" }} /></div>
    <div className={"tr-card" + (fb ? (fb.ok ? " ok" : " no") : "")}><small>Incoming alert · gets faster as you improve</small><p>{al.t}</p>{fb && <span>{fb.ok ? "✓ " : "✕ "}{fb.why}</span>}</div>
    <div className="ar-btns">{fb ? <button className="lb-btn" onClick={next}>Next alert</button> : <><button className="lb-btn red" onClick={() => pickA("Block")}>Block</button><button className="lb-btn" onClick={() => pickA("Escalate")}>Escalate</button><button className="lb-btn ok" onClick={() => pickA("Ignore")}>Ignore</button></>}</div></>);
}
export { shuffle };
