import { useState } from "react";

/* Fake-account spotter: random profiles and messages (DM, SMS, job offer) built fresh every round.
   Scam and real accounts are generated from different building blocks; every name and brand is fictional. */

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const int = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const rid = (n: number) => Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz23456789"[int(0, 30)]).join("");
const FIRST = ["Maya", "Jordan", "Priya", "Marcus", "Elena", "Tariq", "Sofia", "Devon", "Hannah", "Luis", "Amara", "Owen", "Nadia", "Caleb"];
const LAST = ["Whitfield", "Okafor", "Reyes", "Chen", "Patel", "Novak", "Brooks", "Haddad", "Carter", "Silva"];
const SHOP = ["ShopNest", "Brightline", "StreamBox", "Parcelly", "Harbor Federal", "CloudDrive"];

type Row = [string, string, boolean]; // label, value, suspicious
type Card = { scam: boolean; kind: string; name: string; handle: string; rows: Row[]; msg: string[]; why: string[] };

function scamCard(): Card {
  const f = pick(FIRST), l = pick(LAST), brand = pick(SHOP), amt = int(2, 9) * 100, kind = pick(["giveaway", "support", "job", "romance", "crypto", "sms"]);
  const fresh = `${int(2, 21)} days ago`;
  const base = { scam: true };
  if (kind === "giveaway") return { ...base, kind: "Direct message", name: `${brand} Official`, handle: `@${brand.toLowerCase().replace(/\W/g, "")}_${pick(["rewards", "win", "promo"])}${int(1, 99)}`, rows: [["Joined", fresh, true], ["Followers / Following", `${int(20, 90)} / ${int(1800, 4800)}`, true], ["Verified badge", "None", true], ["Profile photo", "Company logo copied from the real page", true], ["Link in bio", `${brand.toLowerCase().replace(/\W/g, "")}-claim.${pick(["xyz", "top", "info"])}`, true]], msg: [`Congratulations! You were picked for our $${amt} loyalty giveaway.`, `Claim within 2 hours or it goes to the next winner. Just verify with your login here.`], why: ["The real brand account is verified and old; this one is days old and follows thousands to look popular.", "A prize you never entered, with a 2-hour clock, is a classic hook.", "The link domain is not the brand's real domain."] };
  if (kind === "support") return { ...base, kind: "Reply to your public post", name: `${brand} Help Desk`, handle: `@${brand.toLowerCase().replace(/\W/g, "")}support_${rid(3)}`, rows: [["Joined", fresh, true], ["Followers / Following", `${int(0, 40)} / ${int(5, 60)}`, true], ["Verified badge", "None", true], ["Reached you", "Replied within a minute of your complaint", true], ["Contact method", "Asks you to move to a private chat", true]], msg: [`Sorry for the trouble! Our team can fix this today.`, `Please DM your account email and the code we text you so we can verify you.`], why: ["Scammers watch public complaints and reply instantly with a fake support account.", "Real support never asks for a code that was texted to you. That code is the key to your account.", "A brand-new, unverified account is not the company."] };
  if (kind === "job") return { ...base, kind: "Recruiter message", name: `${f} ${l} · Talent Partner`, handle: `@${f.toLowerCase()}.${l.toLowerCase()}.hiring`, rows: [["Joined", fresh, true], ["Connections", `${int(12, 60)}`, true], ["Photo", "Looks like a stock photo", true], ["Company page", "None found", true], ["Pay offered", `$${int(38, 70)}/hour, remote, no experience needed`, true]], msg: [`We loved your profile! You can start Monday.`, `We will mail you a check for equipment. Deposit it and send back $${amt - 50} to our vendor. Keep the rest.`], why: ["Too-good pay for no experience is the bait.", "A check that you deposit and then send money back from is the fake-check scam. The check bounces after you send real money.", "No company page and a stock photo."] };
  if (kind === "romance") return { ...base, kind: "Direct message", name: `${f}, 34 · Engineer abroad`, handle: `@${f.toLowerCase()}_${rid(4)}`, rows: [["Joined", `${int(1, 5)} weeks ago`, true], ["Mutual friends", "0", true], ["Photos", "Only a few, all very polished", true], ["Location", "Offshore, can never video call", true], ["Followers / Following", `${int(30, 90)} / ${int(30, 90)}`, false]], msg: [`Hi, I know this is out of the blue, but I felt we had a connection.`, `I have a small emergency with a shipment. Could you send $${amt} in gift cards? I will pay you back, I promise.`], why: ["Instant closeness with a stranger is the hook. Scammers build trust quickly.", "Gift cards and wires are asked for because they cannot be reversed.", "Never a video call, no mutual friends, and a very new account."] };
  if (kind === "crypto") return { ...base, kind: "Direct message", name: `${f} ${l} Trading`, handle: `@${f.toLowerCase()}trades_${int(10, 99)}`, rows: [["Joined", fresh, true], ["Followers / Following", `${int(2000, 9000)} / ${int(1, 20)}`, true], ["Comments on posts", "All from similar accounts praising profits", true], ["Link in bio", "Messaging app invite", true], ["Claim", `Turn $${amt} into $${amt * 6} in 3 days`, true]], msg: [`Thank you for following! I am helping a few people grow their money this week.`, `Send $${amt} to my wallet and I will return $${amt * 6}. Only 3 spots left.`], why: ["Guaranteed returns do not exist. 'Send money and get more back' is an advance-fee scam.", "Bought followers and copycat comments make it look real.", "Few spots and a short time are pressure tactics."] };
  return { ...base, kind: "Text message (unknown number)", name: `+1 ${int(200, 989)}-${int(200, 999)}-${int(1000, 9999)}`, handle: "SMS", rows: [["Saved contact", "No", true], ["Sender", "Random 10-digit number", true], ["Mentions", `${brand} order you never made`, true], ["Link", `${brand.toLowerCase().replace(/\W/g, "")}-${pick(["track", "pay"])}.${pick(["top", "xyz"])}/${rid(5)}`, true], ["Deadline", "Reply within 24 hours", true]], msg: [`${brand}: your order of $${amt} will ship. If this was not you, cancel here:`, `${brand.toLowerCase().replace(/\W/g, "")}-cancel.${pick(["top", "xyz"])}/${rid(5)}`], why: ["Texts about orders you never placed are bait to make you click.", "Real companies text from short codes tied to the brand, not random numbers.", "The link domain is not the real company."] };
}

function realCard(): Card {
  const f = pick(FIRST), l = pick(LAST), brand = pick(SHOP), kind = pick(["friend", "work", "store", "otp"]);
  const base = { scam: false };
  const old = `${int(3, 9)} years ago`;
  if (kind === "friend") return { ...base, kind: "Direct message", name: `${f} ${l}`, handle: `@${f.toLowerCase()}${l.toLowerCase()}`, rows: [["Joined", old, false], ["Mutual friends", `${int(8, 40)}`, false], ["Posting history", "Years of photos tagged with people you know", false], ["Link", "None", false], ["Request", "Asks about a plan, nothing financial", false]], msg: [`Hey! Are you coming to the study group on Thursday?`, `I can bring notes from last week if you want.`], why: ["A long, consistent history with mutual friends is hard to fake.", "Nothing asks for money, codes or links.", "It is a normal social message."] };
  if (kind === "work") return { ...base, kind: "Company chat", name: `${f} ${l} (Atlas Corp)`, handle: `@${f.toLowerCase()}.${l.toLowerCase()}`, rows: [["Account", "Inside the company directory", false], ["Manager", "Your team lead", false], ["Verified", "Company badge", false], ["Link", "Internal wiki page", false], ["Request", "Review a document you were already working on", false]], msg: [`Can you take a look at the project timeline before the 3pm sync?`, `It is in the wiki under your team page.`], why: ["Inside the company directory with a company badge.", "The link is to an internal page you can open yourself.", "Matches work you already know about."] };
  if (kind === "store") return { ...base, kind: "Text message (short code)", name: `${brand}`, handle: "SMS 8" + int(1000, 9999), rows: [["Sender", "Short code you have texted before", false], ["Reason", "You placed an order today", false], ["Link", `${brand.toLowerCase().replace(/\W/g, "")}.com/orders`, false], ["Asks for", "Nothing, only tracking info", false], ["Deadline", "None", false]], msg: [`${brand}: your order has shipped. Track it any time in your account.`, `Reply STOP to opt out.`], why: ["You expected this message because you ordered.", "The link is the company's own domain and asks for nothing.", "No threat or deadline."] };
  return { ...base, kind: "Text message (short code)", name: brand, handle: "SMS 3" + int(1000, 9999), rows: [["Reason", "You just tried to sign in", false], ["Sender", "Short code tied to the brand", false], ["Link", "None", false], ["Contains", "A 6-digit code, and a warning not to share it", false], ["Request", "Nothing; you enter the code yourself in the app", false]], msg: [`${brand}: your code is ${int(100000, 999999)}. Do not share it with anyone. We will never ask for it.`], why: ["You triggered it yourself by signing in, so it is expected.", "It tells you not to share the code and asks for nothing.", "No link, so there is nothing to click. Anyone asking you to read this code back is a scammer."] };
}

export function FakeAccount() {
  const [c, setC] = useState<Card>(() => (Math.random() < 0.55 ? scamCard() : realCard()));
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [res, setRes] = useState<boolean | null>(null);
  const [st, setSt] = useState({ s: 0, streak: 0, tot: 0, ok: 0 });
  const next = () => { setC(Math.random() < 0.55 ? scamCard() : realCard()); setOpen(new Set()); setRes(null); };
  const ans = (scam: boolean) => { if (res !== null) return; const ok = scam === c.scam; setRes(ok); setSt((x) => ({ s: x.s + (ok ? 100 + (open.size >= 2 ? 25 : 0) : 0), streak: ok ? x.streak + 1 : 0, tot: x.tot + 1, ok: x.ok + (ok ? 1 : 0) })); };
  return (
    <>
      <p className="lb-out">Score <b>{st.s}</b> · streak <b>{st.streak}</b> · correct <b>{st.ok}/{st.tot}</b></p>
      <p className="lb-out big">Is this account trying to scam you? Tap the profile details to inspect them first (+25 if you check two).</p>
      <div className="fa-card">
        <div className="fa-head"><span className="fa-av">{c.name.replace(/[^A-Za-z]/g, "")[0]}</span><div><b>{c.name}</b><small>{c.handle} · {c.kind}</small></div></div>
        <div className="fa-rows">{c.rows.map(([k, v, bad], i) => (
          <button key={i} className={"fa-row" + (open.has(i) ? " on" : "") + (open.has(i) && res !== null ? (bad ? " bad" : " good") : "")} onClick={() => setOpen((s) => new Set(s).add(i))}>
            <span>{k}</span><b>{open.has(i) || res !== null ? v : "Tap to reveal"}</b>
          </button>))}</div>
        <div className="fa-msg">{c.msg.map((t, i) => <p key={i}>{t}</p>)}</div>
      </div>
      {res === null
        ? <div className="ar-btns"><button className="lb-btn red" onClick={() => ans(true)}>Scam</button><button className="lb-btn ok" onClick={() => ans(false)}>Real</button></div>
        : <><p className={"lb-out big " + (res ? "good" : "bad")}>{res ? "Correct." : "Not quite."} This was {c.scam ? "a scam account" : "a real account"}.</p><ul className="sh-why">{c.why.map((w, i) => <li key={i}>{w}</li>)}</ul><div className="ar-btns"><button className="lb-btn" onClick={next}>Next account</button></div></>}
    </>
  );
}
