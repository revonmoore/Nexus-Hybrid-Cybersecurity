import { useMemo, useRef, useState, type CSSProperties } from "react";
import { askAssistant } from "./NexusAI";

/* Phish or Legit, mail client edition.
   A shift is 10 emails built from random templates (random names, amounts, cities, ids). You can open them in any
   order, hover links, expand the sender, read the raw headers and ask the analyst. All brands and domains are made up. */

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const int = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const rid = (n: number) => Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz23456789"[int(0, 30)]).join("");
const shuf = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = int(0, i); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
const FIRST = ["Maya", "Jordan", "Priya", "Marcus", "Elena", "Tariq", "Sofia", "Devon", "Hannah", "Luis", "Amara", "Owen"];
const LAST = ["Whitfield", "Okafor", "Reyes", "Chen", "Patel", "Novak", "Brooks", "Haddad", "Lindqvist", "Carter"];
const CITIES = ["Kyiv", "Lagos", "Ho Chi Minh City", "Bucharest", "Lima", "Manila", "Warsaw", "Jakarta", "Casablanca"];
const PROJ = ["Q3 forecast", "vendor audit", "onboarding plan", "rollout schedule", "budget review", "client roadmap"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Msg = {
  id: string; phish: boolean; level: 1 | 2 | 3; brand: string; color: string; logo: string;
  name: string; addr: string; replyTo?: string; subject: string; preview: string; time: string;
  body: string[]; btn?: { label: string; href: string }; att?: { name: string; size: string; note: string }; qr?: string; footer: string;
  hdr: [string, string][];
  clue: { sender: string; link: string; auth: string; att: string; tone: string };
  tells: string[];
};
type Auth = "pass" | "fail" | "softfail" | "none";

function headers(o: { dom: string; from: string; spf: Auth; dkim: Auth; dmarc: Auth; replyTo?: string; rpath?: string; hop?: string; via?: string }): [string, string][] {
  const ip = `${pick(["203.0.113", "198.51.100", "192.0.2"])}.${int(2, 250)}`;
  const h: [string, string][] = [
    ["Return-Path", `<${o.rpath ?? o.from}>`],
    ["Received", `from ${o.hop ?? "mail." + o.dom} (${ip}) by mx.atlascorp.com`],
    ["Authentication-Results", `spf=${o.spf} smtp.mailfrom=${(o.rpath ?? o.from).split("@")[1]}`],
    ["", `dkim=${o.dkim}${o.dkim === "pass" ? " header.d=" + o.dom : ""}`],
    ["", `dmarc=${o.dmarc} header.from=${o.from.split("@")[1]}`],
    ["From", o.from],
  ];
  if (o.replyTo) h.push(["Reply-To", o.replyTo]);
  if (o.via) h.push(["X-Mailer", o.via]);
  h.push(["Message-ID", `<${rid(14)}@${o.dom}>`]);
  return h;
}
const authText = (spf: Auth, dkim: Auth, dmarc: Auth) => `SPF ${spf}, DKIM ${dkim}, DMARC ${dmarc}.`;

type Ctx = { f: string; l: string; col: string; city: string; proj: string; n: number };
const ctx = (): Ctx => ({ f: pick(FIRST), l: pick(LAST), col: pick(FIRST), city: pick(CITIES), proj: pick(PROJ), n: int(1000, 9999) });

/* ── phishing templates ── */
const PHISH: ((c: Ctx) => Omit<Msg, "id" | "time" | "phish" | "preview">)[] = [
  (c) => ({ level: 1, brand: "Harbor Federal CU", color: "#0b5ea8", logo: "HF", name: "Harbor Federal Security", addr: "security@harborfed-secure.com", subject: "Action required: your account has been limited",
    body: [`Dear customer,`, `We detected ${int(3, 9)} unusual sign-in attempts from ${c.city}. For your protection your account has been limited.`, `Confirm your details within 24 hours or your account will be permanently closed.`],
    btn: { label: "Confirm my identity", href: `https://harborfed-secure.com/verify?s=${rid(10)}` }, footer: "Harbor Federal Credit Union · harborfed.com · Member NCUA",
    hdr: headers({ dom: "harborfed-secure.com", from: "security@harborfed-secure.com", spf: "fail", dkim: "none", dmarc: "fail" }),
    clue: { sender: "The display name says Harbor Federal Security, but the address is security@harborfed-secure.com. The bank's own domain, shown in the footer, is harborfed.com.", link: "The button goes to harborfed-secure.com, not harborfed.com.", auth: authText("fail", "none", "fail") + " Nothing vouches for this sender.", att: "No attachment.", tone: "Generic greeting, a threat to close the account, and a 24-hour deadline." },
    tells: ["Look-alike domain: harborfed-secure.com is not harborfed.com.", "Authentication failed on all three checks.", "Fear plus a deadline, with a generic greeting."] }),
  (c) => ({ level: 1, brand: "Parcelly Express", color: "#e8590c", logo: "PX", name: "Parcelly Delivery", addr: "no-reply@parcelly-delivery.info", subject: `Package #PX${c.n}${int(100, 999)} is on hold: small fee required`,
    body: [`Hello,`, `We tried to deliver your parcel but the address was incomplete. A redelivery fee of $${(int(150, 399) / 100).toFixed(2)} is required.`, `Your package will be returned to the sender in 48 hours.`],
    btn: { label: "Pay fee and reschedule", href: `http://parcelly-redeliver.info/pay/${rid(8)}` }, footer: "Parcelly Express · parcelly.com",
    hdr: headers({ dom: "parcelly-delivery.info", from: "no-reply@parcelly-delivery.info", spf: "softfail", dkim: "none", dmarc: "fail" }),
    clue: { sender: "Sent from parcelly-delivery.info. The company's real domain, in the footer, is parcelly.com.", link: "The link is plain http (not https) and goes to parcelly-redeliver.info, a different domain again.", auth: authText("softfail", "none", "fail"), att: "No attachment.", tone: "A tiny fee and a short deadline. Fee scams are built to look too small to worry about." },
    tells: ["Two different look-alike domains, neither is parcelly.com.", "Real carriers do not ask for card payment through an emailed link.", "The link is not even encrypted (http)."] }),
  () => ({ level: 2, brand: "Atlas Corp", color: "#334155", logo: "AC", name: `Dana Whitfield`, addr: "dana.whitfield.ceo@mailbox-free.com", subject: "Quick favor, are you at your desk?",
    body: [`Hi,`, `I'm stuck in back-to-back meetings and can't talk. I need ${int(3, 6)} gift cards of $100 for a client gift today. I'll reimburse you this week.`, `Buy them and reply with the codes. Please keep this between us for now.`, `Sent from my iPhone`],
    footer: "", hdr: headers({ dom: "mailbox-free.com", from: "dana.whitfield.ceo@mailbox-free.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "The name matches your CEO, but the address is a free-mail account, not an atlascorp.com address.", link: "There is no link. The scam is the request itself.", auth: authText("pass", "pass", "pass") + " It authenticates, but only as the free-mail provider. That proves nothing about who Dana is.", att: "No attachment.", tone: "Urgency, secrecy, gift cards and 'I can't talk'. That combination is the classic executive impersonation scam." },
    tells: ["Passing SPF/DKIM does not make a message trustworthy; it only proves the sender owns that domain.", "Real executives do not email employees from free-mail addresses to buy gift cards.", "Secrecy plus an unusual payment request."] }),
  (c) => ({ level: 3, brand: "Atlas Corp", color: "#334155", logo: c.col[0]! + c.l[0]!, name: `${c.col} ${c.l}`, addr: `${c.col.toLowerCase()}.${c.l.toLowerCase()}@atlascorp.com`, subject: `Re: ${c.proj}`,
    body: [`Hi,`, `Sharing the updated sheet we talked about. You'll need to sign in with your work account to open it.`, `Thanks!`],
    btn: { label: "Open document", href: `https://docs-clouddrive-share.net/d/${rid(12)}` }, footer: "",
    hdr: headers({ dom: "atlascorp.com", from: `${c.col.toLowerCase()}.${c.l.toLowerCase()}@atlascorp.com`, spf: "pass", dkim: "pass", dmarc: "pass", hop: "mail.atlascorp.com" }),
    clue: { sender: `A genuine internal address for a coworker, and it authenticates cleanly.`, link: "The button goes to docs-clouddrive-share.net. That is not your company's file system and not CloudDrive's real domain (clouddrive.com).", auth: authText("pass", "pass", "pass") + " A hijacked mailbox sends perfectly authenticated mail.", att: "No attachment.", tone: "Short and friendly, but it never says which document, and the only way in is a sign-in page." },
    tells: ["A compromised coworker account passes every technical check.", "Judge the link and the request, not just the sender.", "Confirm with the person through another channel (chat or phone)."] }),
  (c) => ({ level: 2, brand: "Brightline Supplies", color: "#7c3aed", logo: "BS", name: "Brightline Supplies Billing", addr: "billing@brightline-accounts.com", subject: `Invoice ${c.n} overdue`,
    body: [`Hello,`, `Please see the attached invoice for your recent order. Payment is now overdue.`, `Open the document and click "Enable content" to view the line items.`],
    att: { name: `Invoice_${c.n}.docm`, size: `${int(60, 140)} KB`, note: "Word document with macros enabled (.docm). Macros are small programs that run inside the document." }, footer: "Brightline Supplies · brightlinesupplies.com",
    hdr: headers({ dom: "brightline-accounts.com", from: "billing@brightline-accounts.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "The address is billing@brightline-accounts.com. The supplier's website in the footer is brightlinesupplies.com.", link: "No link, but see the attachment.", auth: authText("pass", "pass", "pass") + " It authenticates for brightline-accounts.com, a domain anyone can register.", att: "Invoice_*.docm is a macro-enabled Word file. A genuine invoice is normally a PDF, and 'Enable content' is how this malware runs.", tone: "Overdue pressure plus an instruction to enable macros." },
    tells: ["'Enable content' on a .docm file runs code, which is the delivery trick.", "The sender domain is not the supplier's real domain.", "Authentication passed anyway because the attacker owns the domain."] }),
  (c) => ({ level: 3, brand: "CloudDrive", color: "#0ea5e9", logo: "CD", name: "CloudDrive", addr: "no-reply@clouddrlve.com", subject: `New sign-in to your CloudDrive from ${c.city}`,
    body: [`Hi,`, `We noticed a new sign-in to your account from ${c.city} on a new device.`, `If this was you, no action is needed. If not, secure your account now.`],
    btn: { label: "Secure my account", href: `https://clouddrlve.com/security/${rid(9)}` }, footer: "CloudDrive Inc. · clouddrive.com",
    hdr: headers({ dom: "clouddrlve.com", from: "no-reply@clouddrlve.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "Read the domain slowly: clouddrlve.com has an 'l' where clouddrive.com has an 'i'.", link: "The button goes to the same misspelled domain, clouddrlve.com.", auth: authText("pass", "pass", "pass") + " It passes because the attacker registered and configured that look-alike domain.", att: "No attachment.", tone: "Calm and plausible. It does not rush you, it just gives you a button." },
    tells: ["One swapped letter: clouddrlve.com is not clouddrive.com.", "Everything passes authentication, because the look-alike domain is real and configured.", "If worried, go to the service by typing its address yourself."] }),
  () => ({ level: 3, brand: "Atlas Corp HR", color: "#0f766e", logo: "HR", name: "Atlas Corp HR", addr: "hr@atlascorp.com.benefits-hub.net", subject: "Open enrollment closes Friday: confirm your direct deposit",
    body: [`Hi,`, `Open enrollment closes this Friday. To keep your benefits active, confirm your direct deposit details in the portal.`, `Employees who do not confirm may see a delay in their next paycheck.`],
    btn: { label: "Update my details", href: `https://atlascorp.com.benefits-hub.net/login` }, footer: "Atlas Corp Human Resources",
    hdr: headers({ dom: "benefits-hub.net", from: "hr@atlascorp.com.benefits-hub.net", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "Read the address from right to left: it ends in benefits-hub.net. 'atlascorp.com' is only a subdomain label in front of it.", link: "Same trick in the link: the real domain is benefits-hub.net.", auth: authText("pass", "pass", "pass") + " It authenticates for benefits-hub.net, which is not your company.", att: "No attachment.", tone: "Paycheck delay is a pressure point that targets everyone." },
    tells: ["The registered domain is whatever comes right before the final dot-something: benefits-hub.net.", "Putting your company name on the left of an unrelated domain is a common disguise.", "Payroll changes are a favorite target."] }),
  (c) => ({ level: 3, brand: "Atlas Corp IT", color: "#1d4ed8", logo: "IT", name: "IT Security", addr: "it-security@atlascorp-helpdesk.com", subject: "MFA reset required: scan to re-enroll",
    body: [`Hello ${c.f},`, `We are upgrading our authenticator. Scan the code below with your phone's camera to re-enroll before ${MONTHS[int(0, 11)]} ${int(1, 28)}.`, `Accounts that are not re-enrolled will be locked.`],
    qr: `https://atlascorp-helpdesk.com/mfa/${rid(8)}`, footer: "Atlas Corp IT Security",
    hdr: headers({ dom: "atlascorp-helpdesk.com", from: "it-security@atlascorp-helpdesk.com", spf: "pass", dkim: "none", dmarc: "none" }),
    clue: { sender: "The address uses atlascorp-helpdesk.com. Your IT team writes from atlascorp.com.", link: "There is no clickable link; the destination is hidden inside the QR code. Tap the code to see where it points.", auth: authText("pass", "none", "none") + " No DKIM signature and no DMARC policy.", att: "No attachment.", tone: "Lock-out threat and a request to move to your personal phone." },
    tells: ["QR codes hide the destination and move you onto a personal phone that company filters cannot see.", "The domain is a look-alike for the company.", "Real MFA changes are announced on an internal channel, not by a surprise email."] }),
  (c) => ({ level: 3, brand: "Brightline Supplies", color: "#7c3aed", logo: "BS", name: "Brightline Supplies Accounts", addr: "accounts@brightlinesupplies.com", replyTo: "accounts@brightline-supplies.co", subject: `Re: Invoice ${c.n}: updated bank details`,
    body: [`Hello,`, `Please note our bank has changed. Use the new account details below for all future payments, starting with invoice ${c.n}.`, `Routing ${int(100000000, 999999999)}, account ${int(10000000, 99999999)}. Please confirm by reply.`],
    footer: "Brightline Supplies · brightlinesupplies.com",
    hdr: headers({ dom: "brightlinesupplies.com", from: "accounts@brightlinesupplies.com", spf: "softfail", dkim: "none", dmarc: "fail", replyTo: "accounts@brightline-supplies.co", hop: "relay-" + rid(4) + ".example-host.net" }),
    clue: { sender: "The From address is the supplier's real domain, but the message did not come from that supplier's servers (see headers).", link: "No link. The request is to change where money goes.", auth: authText("softfail", "none", "fail") + " The Reply-To points to a different domain, brightline-supplies.co, so your reply would go to someone else.", att: "No attachment.", tone: "Calm, businesslike, and it asks for a payment-detail change. That is exactly the point." },
    tells: ["A spoofed From address with a Reply-To on a different domain.", "Authentication failed, so the supplier's servers did not send it.", "Any bank-detail change should be confirmed by calling a known number."] }),
];

/* ── legitimate templates ── */
const LEGIT: ((c: Ctx) => Omit<Msg, "id" | "time" | "phish" | "preview">)[] = [
  () => ({ level: 2, brand: "CloudDrive", color: "#0ea5e9", logo: "CD", name: "CloudDrive", addr: "no-reply@clouddrive.com", subject: "Reset your CloudDrive password",
    body: [`Hi,`, `We received a request to reset your password. Use the button below to choose a new one. The link expires in 60 minutes.`, `If you did not request this, you can ignore this email and your password will stay the same.`],
    btn: { label: "Reset password", href: `https://clouddrive.com/reset?token=${rid(24)}` }, footer: "CloudDrive Inc. · clouddrive.com",
    hdr: headers({ dom: "clouddrive.com", from: "no-reply@clouddrive.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "no-reply@clouddrive.com matches the company's real domain.", link: "The button goes to clouddrive.com, the same domain as the sender.", auth: authText("pass", "pass", "pass") + " All aligned with clouddrive.com.", att: "No attachment.", tone: "Calm, expiring link, and it says to ignore the email if you did not ask. I cannot see whether you requested it. If you did not, do not click; go to the site yourself." },
    tells: ["Domain, link and authentication all agree.", "It does not pressure you; it tells you to ignore it if unexpected.", "A reset email you did not request is a reason to change your password via the site, not to click."] }),
  (c) => ({ level: 3, brand: "ShopNest", color: "#16a34a", logo: "SN", name: "ShopNest Orders", addr: "orders@shopnest.com", subject: `Your order #${c.n}${int(10, 99)} has shipped`,
    body: [`Hi ${c.f},`, `Good news, your order is on its way. Estimated delivery: ${MONTHS[int(0, 11)]} ${int(1, 28)}.`, `You can follow your package with the link below.`],
    btn: { label: "Track your package", href: `https://email.shopnest.com/c/${rid(40)}` }, footer: "ShopNest · shopnest.com · You are receiving this because you placed an order.",
    hdr: headers({ dom: "shopnest.com", from: "orders@shopnest.com", spf: "pass", dkim: "pass", dmarc: "pass", via: "ShopNest Mailer", hop: "o1.email.shopnest.com" }),
    clue: { sender: "orders@shopnest.com is the shop's own domain.", link: "The link is long and full of random characters, but its host is email.shopnest.com, a subdomain of the shop's real domain. That is how marketing and tracking links usually look.", auth: authText("pass", "pass", "pass") + " Signed by shopnest.com.", att: "No attachment.", tone: "Informational, no payment or login requested. I cannot see whether you ordered anything." },
    tells: ["Long tracking URLs are normal. What matters is the host: email.shopnest.com ends in shopnest.com.", "No login, no payment, no threat.", "If you did not order anything, treat it with suspicion anyway."] }),
  () => ({ level: 1, brand: "Atlas Corp IT", color: "#1d4ed8", logo: "IT", name: "IT Helpdesk", addr: "helpdesk@atlascorp.com", subject: `Planned maintenance: Saturday ${int(1, 11)}:00 PM`,
    body: [`Hi all,`, `The file servers will be offline for about two hours on Saturday for scheduled maintenance.`, `No action is needed from you. Please save your work before leaving on Friday.`],
    footer: "Atlas Corp IT Helpdesk · extension 4400", hdr: headers({ dom: "atlascorp.com", from: "helpdesk@atlascorp.com", spf: "pass", dkim: "pass", dmarc: "pass", hop: "mail.atlascorp.com" }),
    clue: { sender: "helpdesk@atlascorp.com is your company's real domain.", link: "There are no links to click.", auth: authText("pass", "pass", "pass"), att: "No attachment.", tone: "Informational, no action requested, no deadline pressure." },
    tells: ["Real domain, passes authentication.", "No link, no attachment, no request. There is nothing to attack.", "Not every scary-sounding notice is a trap."] }),
  (c) => ({ level: 2, brand: "Atlas Corp", color: "#334155", logo: c.col[0]! + c.l[0]!, name: `${c.col} ${c.l}`, addr: `${c.col.toLowerCase()}.${c.l.toLowerCase()}@atlascorp.com`, subject: `Invite: ${c.proj} sync`,
    body: [`Hi,`, `Setting up a 30-minute sync on the ${c.proj}. Calendar invite attached. Let me know if the time does not work.`, `Thanks`],
    att: { name: "invite.ics", size: "2 KB", note: "Calendar event file (.ics). It is plain text describing a meeting, not a program." }, footer: "",
    hdr: headers({ dom: "atlascorp.com", from: `${c.col.toLowerCase()}.${c.l.toLowerCase()}@atlascorp.com`, spf: "pass", dkim: "pass", dmarc: "pass", hop: "mail.atlascorp.com" }),
    clue: { sender: "A coworker's internal address, authenticated cleanly.", link: "No links.", auth: authText("pass", "pass", "pass"), att: "invite.ics is a calendar file, plain text with the meeting details. It cannot run code by itself.", tone: "Ordinary and specific to a real project. Nothing unusual is asked." },
    tells: [".ics is a calendar format, not an executable.", "Specific, ordinary request from an internal address.", "Compare with the hijacked-coworker phish: that one pushed a sign-in link."] }),
  (c) => ({ level: 1, brand: "Harbor Federal CU", color: "#0b5ea8", logo: "HF", name: "Harbor Federal", addr: "statements@harborfed.com", subject: `Your ${MONTHS[int(0, 11)]} statement is ready`,
    body: [`Hello ${c.f},`, `Your monthly statement is now available. Sign in through the Harbor Federal app or at harborfed.com to view it.`, `We will never ask for your password, PIN or full card number by email.`],
    footer: "Harbor Federal Credit Union · harborfed.com · Member NCUA", hdr: headers({ dom: "harborfed.com", from: "statements@harborfed.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "statements@harborfed.com is the bank's real domain.", link: "There is no link. It tells you to open the app or type the site address yourself.", auth: authText("pass", "pass", "pass"), att: "No attachment.", tone: "Calm, no urgency, and it states what the bank will never ask for." },
    tells: ["No link to click, and it tells you to go to the site yourself.", "Real domain with full authentication.", "It explicitly warns against giving secrets by email."] }),
  () => ({ level: 2, brand: "StreamBox", color: "#dc2626", logo: "SB", name: "StreamBox Offers", addr: "offers@news.streambox.com", subject: "48 hours only: 40% off your first 3 months",
    body: [`Last chance!`, `Our biggest sale ends in 48 hours. Get 40% off your first three months of StreamBox.`, `Do not miss out.`],
    btn: { label: "Claim the offer", href: `https://streambox.com/offer?c=${rid(6)}` }, footer: "StreamBox · streambox.com · Unsubscribe at streambox.com/prefs",
    hdr: headers({ dom: "streambox.com", from: "offers@news.streambox.com", spf: "pass", dkim: "pass", dmarc: "pass", via: "StreamBox Mailer" }),
    clue: { sender: "offers@news.streambox.com is a subdomain of streambox.com, the company's real domain.", link: "The button goes to streambox.com, matching the sender.", auth: authText("pass", "pass", "pass") + " Signed by streambox.com.", att: "No attachment.", tone: "Pushy sales language, but it asks for no login or payment through the email. Annoying is not the same as malicious." },
    tells: ["A sales deadline is marketing pressure, not a credential grab.", "Sender, link and signature all point to streambox.com.", "Safe to ignore; go to the site if you want the deal."] }),
  (c) => ({ level: 3, brand: "Atlas Corp HR", color: "#0f766e", logo: "HR", name: "Atlas Corp HR via Evergreen Benefits", addr: "noreply@evergreenbenefits.com", replyTo: "hr@atlascorp.com", subject: `Reminder: open enrollment closes ${MONTHS[int(9, 11)]} ${int(10, 28)}`,
    body: [`Hi ${c.f},`, `A reminder that open enrollment closes soon. As announced at the October all-hands, enrollment is now handled by Evergreen Benefits, our provider.`, `Sign in with your company single sign-on to review your choices. Questions? Reply to HR.`],
    btn: { label: "Review my benefits", href: `https://atlascorp.evergreenbenefits.com/sso` }, footer: "Atlas Corp Human Resources · sent by Evergreen Benefits on behalf of Atlas Corp",
    hdr: headers({ dom: "evergreenbenefits.com", from: "noreply@evergreenbenefits.com", spf: "pass", dkim: "pass", dmarc: "pass", replyTo: "hr@atlascorp.com", via: "Evergreen Mailer on behalf of atlascorp.com" }),
    clue: { sender: "It comes from a third party, evergreenbenefits.com, on behalf of your HR. The body says this provider was announced to employees.", link: "The link host ends in evergreenbenefits.com, the same provider as the sender, and uses company single sign-on.", auth: authText("pass", "pass", "pass") + " Reply-To goes to your real HR address on atlascorp.com.", att: "No attachment.", tone: "Reminder with a normal deadline. The danger sign would be an unrelated provider you had never heard of." },
    tells: ["It looks like the 'company name before another domain' trick, but here the real domain is the provider's and it was announced to staff.", "Authentication passes for the same domain that sends and hosts the link; Reply-To is the real HR address.", "When unsure, check the intranet or ask HR through a known channel."] }),
  (c) => ({ level: 1, brand: "Parcelly Express", color: "#e8590c", logo: "PX", name: "Parcelly Express", addr: "updates@parcelly.com", subject: `Your package is out for delivery today`,
    body: [`Hi ${c.f},`, `Your package #PX${c.n}${int(100, 999)} is out for delivery and should arrive today between ${int(9, 12)}:00 and ${int(1, 5)}:00 PM.`, `No payment is needed. You can see live tracking below.`],
    btn: { label: "Track delivery", href: `https://parcelly.com/track/PX${c.n}` }, footer: "Parcelly Express · parcelly.com",
    hdr: headers({ dom: "parcelly.com", from: "updates@parcelly.com", spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: "updates@parcelly.com is the carrier's real domain.", link: "The link goes to parcelly.com over https and asks for nothing but a tracking number.", auth: authText("pass", "pass", "pass"), att: "No attachment.", tone: "Informational and explicitly says no payment is needed." },
    tells: ["Real domain, https, passes authentication.", "No payment or login requested.", "Contrast this with the fee-scam version of the same idea."] }),
];

/* ── procedural generator: every shift builds brand-new sender accounts, domains, pretexts and people ── */
type Part = Omit<Msg, "id" | "time" | "phish" | "preview">;
type Br = { name: string; dom: string; base: string; logo: string; color: string; kind: "bank" | "ship" | "stream" | "cloud" | "shop" | "hr" | "it" | "pay" };
const BR: Br[] = [
  { name: "Harbor Federal CU", dom: "harborfed.com", base: "harborfed", logo: "HF", color: "#0b5ea8", kind: "bank" },
  { name: "Summit Trust Bank", dom: "summittrust.com", base: "summittrust", logo: "ST", color: "#14532d", kind: "bank" },
  { name: "Parcelly Express", dom: "parcelly.com", base: "parcelly", logo: "PX", color: "#e8590c", kind: "ship" },
  { name: "SwiftRoute Freight", dom: "swiftroute.com", base: "swiftroute", logo: "SR", color: "#7c3aed", kind: "ship" },
  { name: "StreamBox", dom: "streambox.com", base: "streambox", logo: "SB", color: "#dc2626", kind: "stream" },
  { name: "Tunewave", dom: "tunewave.com", base: "tunewave", logo: "TW", color: "#16a34a", kind: "stream" },
  { name: "CloudDrive", dom: "clouddrive.com", base: "clouddrive", logo: "CD", color: "#0ea5e9", kind: "cloud" },
  { name: "Vaultly", dom: "vaultly.com", base: "vaultly", logo: "VL", color: "#4f46e5", kind: "cloud" },
  { name: "ShopNest", dom: "shopnest.com", base: "shopnest", logo: "SN", color: "#f59e0b", kind: "shop" },
  { name: "Brightline Supplies", dom: "brightline.com", base: "brightline", logo: "BL", color: "#0891b2", kind: "shop" },
  { name: "Evergreen Benefits", dom: "evergreenbenefits.com", base: "evergreenbenefits", logo: "EB", color: "#15803d", kind: "hr" },
  { name: "Atlas Corp IT Desk", dom: "atlascorp.com", base: "atlascorp", logo: "AC", color: "#334155", kind: "it" },
  { name: "PayLoop", dom: "payloop.com", base: "payloop", logo: "PL", color: "#2563eb", kind: "pay" },
  { name: "Coinbridge Wallet", dom: "coinbridge.com", base: "coinbridge", logo: "CB", color: "#ea580c", kind: "pay" },
];
type Pre = { s: string; b: string[]; btn: string; tone: string };
const PRE: Record<Br["kind"], Pre[]> = {
  bank: [
    { s: "Unusual sign-in blocked: confirm it was you", b: ["Dear customer,", "We blocked {n} sign-in attempts from {city}. Confirm your identity within {h} hours to keep your account active."], btn: "Confirm identity", tone: "A fear trigger with a countdown and a generic greeting." },
    { s: "Your card ending {d4} has been suspended", b: ["Hello,", "Your debit card ending {d4} was suspended after a ${amt} charge in {city}. Verify your details to restore it."], btn: "Restore my card", tone: "A scary charge you did not make, pushing you to act before thinking." },
    { s: "New payee added to your account", b: ["Dear member,", "A new payee was added to your account. If this was not you, cancel it now before funds are sent."], btn: "Cancel payee", tone: "Makes you panic about money leaving, so you click without checking." },
  ],
  ship: [
    { s: "Package #{ref} is on hold: small fee required", b: ["Hello,", "We could not deliver your parcel because the address was incomplete. A redelivery fee of ${fee} is required.", "It returns to the sender in {h} hours."], btn: "Pay and reschedule", tone: "A tiny fee and a short deadline. Fee scams look too small to worry about." },
    { s: "Delivery attempt failed (#{ref})", b: ["Dear customer,", "Our driver missed you today. Confirm your address so we can try again tomorrow."], btn: "Confirm address", tone: "Routine-sounding, which is why people click without reading the address." },
  ],
  stream: [
    { s: "Your payment was declined: update billing now", b: ["Hi,", "We could not renew your membership. Update your payment method within {h} hours or your account will be cancelled."], btn: "Update billing", tone: "A billing threat that asks for a card, from a link instead of the real app." },
    { s: "Unusual activity: a new device signed in", b: ["Hi,", "A device in {city} signed in to your account. If this was not you, secure your account."], btn: "Secure account", tone: "A security scare used to harvest the very password it claims to protect." },
  ],
  cloud: [
    { s: "{f} {l} shared a file with you", b: ["Hi,", "{f} {l} shared \"{proj}\" with you. Sign in to view it."], btn: "Open file", tone: "A believable share request. The login page behind it is the trap." },
    { s: "Your storage is {pct}% full: files will be deleted", b: ["Hello,", "Your storage is {pct}% full. Upgrade or unused files will be removed in {h} hours."], btn: "Manage storage", tone: "Fear of losing files, plus a deadline." },
  ],
  shop: [
    { s: "Order #{ref} confirmed: ${amt}", b: ["Hi,", "Thanks for your order of ${amt}. If you did not place it, cancel it immediately using the button below."], btn: "Cancel order", tone: "An order you never made. It wants you to click to dispute it." },
    { s: "You won a ${amt} gift card", b: ["Congratulations,", "You were selected for a ${amt} gift card. Claim it within {h} hours."], btn: "Claim reward", tone: "Too-good-to-be-true reward with a deadline." },
  ],
  hr: [
    { s: "Action needed: open enrollment closes today", b: ["Hello,", "Your benefits election is incomplete. Sign in with your work account before {h} hours or lose coverage."], btn: "Review benefits", tone: "Official HR tone plus a coverage threat." },
    { s: "Updated payroll details for {proj}", b: ["Hi,", "Please review the updated payroll sheet and sign in to confirm your direct deposit details."], btn: "Confirm details", tone: "Asks you to re-enter bank details, which HR never needs by email." },
  ],
  it: [
    { s: "Your password expires in {h} hours", b: ["Dear user,", "Your mailbox password expires soon. Keep your current password by signing in below."], btn: "Keep password", tone: "IT-themed urgency. Real IT rarely asks you to sign in from an emailed link." },
    { s: "Mailbox quota exceeded: messages blocked", b: ["Dear user,", "Your mailbox is over quota and incoming mail is being blocked. Click to restore service."], btn: "Restore mailbox", tone: "A service disruption threat from an unfamiliar helpdesk address." },
  ],
  pay: [
    { s: "You received ${amt}: accept the payment", b: ["Hi,", "{f} {l} sent you ${amt}. Sign in to accept it before it is returned in {h} hours."], btn: "Accept payment", tone: "Free money with a deadline. Real payment apps tell you inside the app." },
    { s: "Your wallet was limited after a failed login", b: ["Dear user,", "Your wallet was limited. Verify your identity to withdraw funds."], btn: "Verify wallet", tone: "Account limitation scare, to push credential entry." },
  ],
};
const TLD = [".co", ".biz", ".info", ".xyz", ".top", ".net"];
const SECURE = ["secure", "verify", "support", "alerts", "account", "login", "service"];
const swapName = (s: string) => { const rep: [string, string][] = [["rn", "m"], ["m", "rn"], ["l", "1"], ["o", "0"], ["i", "l"], ["vv", "w"], ["w", "vv"]]; const opts = rep.filter(([a]) => s.includes(a)); const [a, b] = opts.length ? pick(opts) : (["e", "3"] as [string, string]); return s.replace(a, b); };
const fill = (t: string, extra: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => extra[k] ?? "");
const tokens = (c: Ctx): Record<string, string> => ({ n: String(int(3, 9)), h: String(pick([12, 24, 24, 48])), d4: String(int(1000, 9999)), amt: (int(40, 980) + int(0, 99) / 100).toFixed(2), fee: (int(150, 399) / 100).toFixed(2), ref: "PX" + c.n + int(100, 999), pct: String(int(94, 99)), city: c.city, f: c.f, l: c.l, proj: c.proj });

function genPhish(c: Ctx): Part {
  const b = pick(BR), p = pick(PRE[b.kind]), tk = tokens(c);
  const tactic = pick(["hyphen", "tld", "swap", "sub", "free", "mismatch", "hyphen", "swap"]) as "hyphen" | "tld" | "swap" | "sub" | "free" | "mismatch";
  const persona = pick(["Security Team", "Support", "Billing", "Account Services", "Notifications", "Verification Desk"]);
  let sdom = b.dom, ldom = b.dom, level: 1 | 2 | 3 = 1, why = "", authv: [Auth, Auth, Auth] = ["fail", "none", "fail"], local = pick(["security", "support", "no-reply", "alerts", "service", "notify"]);
  const name = `${b.name.split(" ")[0]} ${persona}`;
  if (tactic === "hyphen") { sdom = `${b.base}-${pick(SECURE)}.com`; ldom = sdom; why = `The sender domain ${sdom} only borrows the brand's name. The real domain, shown in the footer, is ${b.dom}.`; }
  if (tactic === "tld") { sdom = `${b.base}${pick(TLD)}`; ldom = sdom; why = `${sdom} uses a different ending than the real ${b.dom}. Anyone can register it.`; }
  if (tactic === "swap") { sdom = swapName(b.base) + ".com"; ldom = sdom; level = 2; authv = [pick(["fail", "softfail"]) as Auth, "none", "fail"]; why = `${sdom} swaps characters so it looks like ${b.base}.com at a glance. Read it letter by letter.`; }
  if (tactic === "sub") { sdom = `${b.dom}.${pick(["account-check", "id-portal", "secure-login"])}${pick(TLD)}`; ldom = sdom; level = 2; why = `The real name appears at the start but the actual domain is the last part: ${sdom.split(".").slice(-2).join(".")}. Domains read right to left.`; }
  if (tactic === "free") { sdom = pick(["mailbox-free.com", "freemail.net", "quickmail.co"]); local = `${b.base}.${pick(["helpdesk", "accounts", "billing"])}${int(10, 99)}`; level = 3; authv = ["pass", "pass", "pass"]; why = `The brand name is only in the username. The domain ${sdom} is a free-mail provider, not ${b.dom}. It passes authentication only as that provider.`; }
  if (tactic === "mismatch") { level = 3; authv = ["pass", "pass", "pass"]; ldom = pick(["docs-share", "review-portal", "secure-forms"]) + int(10, 99) + pick(TLD); local = pick(["no-reply", "notify", "updates"]); why = `The sender is genuine: ${b.dom} passes authentication, which suggests a compromised or abused account. The danger is the link, which leaves for ${ldom}.`; }
  const addr = `${local}@${sdom}`;
  const href = `${tactic === "swap" || tactic === "tld" ? "http" : "https"}://${ldom}/${pick(["verify", "login", "account", "review"])}?s=${rid(10)}`;
  const lines = p.b.map((x) => fill(x, tk));
  const kindName = tactic === "mismatch" ? "mismatched link" : tactic === "free" ? "free-mail sender" : tactic === "sub" ? "sub-domain trick" : tactic === "swap" ? "look-alike spelling" : tactic === "tld" ? "wrong ending" : "hyphenated look-alike";
  return {
    level, brand: b.name, color: b.color, logo: b.logo, name, addr, subject: fill(p.s, tk), body: lines,
    btn: { label: p.btn, href }, footer: `${b.name} · ${b.dom}`,
    hdr: headers({ dom: sdom, from: addr, spf: authv[0], dkim: authv[1], dmarc: authv[2] }),
    clue: { sender: why, link: ldom === b.dom ? `The link goes to ${b.dom}.` : `The button goes to ${ldom}${href.startsWith("http:") ? " over plain http" : ""}, not ${b.dom}.`, auth: authText(...authv) + (authv[0] === "pass" ? " It authenticates, but that only proves who sent it, not that the content is safe." : " Nothing vouches for this sender."), att: "No attachment.", tone: p.tone },
    tells: [`Domain trick (${kindName}): ${why}`, `Pressure: ${p.tone}`, "Go to the company's site by typing it yourself rather than using this button."],
  };
}

const LGPRE: Record<Br["kind"], { s: string; b: string[]; btn: string; path: string; tone: string }[]> = {
  bank: [{ s: "Your monthly statement is ready", b: ["Hello,", "Your statement for {mo} is ready. Sign in to the app or website to view it."], btn: "Go to statements", path: "statements", tone: "Routine and tells you to use the app. No threat, no deadline." }],
  ship: [{ s: "Your package is out for delivery", b: ["Hi,", "Package {ref} is out for delivery today. Track it with your tracking number, no payment needed."], btn: "Track package", path: "track", tone: "Informational, and explicitly asks for no payment." }],
  stream: [{ s: "Your receipt for {mo}", b: ["Hi,", "Thanks for being a member. Your payment of ${amt} went through. No action is needed."], btn: "View receipt", path: "billing", tone: "Confirms a payment you expect. No action required." }],
  cloud: [{ s: "Your weekly activity summary", b: ["Hi,", "Here is what changed in your folders this week: {n} new files and {n} edits."], btn: "Open dashboard", path: "activity", tone: "A summary with no threat or deadline." }],
  shop: [{ s: "Your order #{ref} has shipped", b: ["Hi,", "Good news, your order shipped today. You can follow it from your account."], btn: "View order", path: "orders", tone: "Matches an order you actually placed." }],
  hr: [{ s: "Reminder: benefits information session on Thursday", b: ["Hello,", "We are hosting a short benefits Q&A on Thursday. No registration is required."], btn: "See details", path: "events", tone: "Calendar information with no request for credentials." }],
  it: [{ s: "Scheduled maintenance this weekend", b: ["Hello,", "Email will be briefly unavailable Saturday between 1 and 3 AM. No action is needed."], btn: "Read notice", path: "status", tone: "Planned notice. It asks you to do nothing." }],
  pay: [{ s: "Weekly payment summary", b: ["Hi,", "You sent {n} payments and received {n} this week. See your history in the app."], btn: "View activity", path: "activity", tone: "A summary with nothing urgent." }],
};
function genLegit(c: Ctx): Part {
  const b = pick(BR), p = pick(LGPRE[b.kind]), tk = { ...tokens(c), mo: pick(MONTHS) };
  const addr = `${pick(["no-reply", "notifications", "updates", "hello"])}@${b.dom}`;
  return {
    level: pick([1, 2, 2, 3]) as 1 | 2 | 3, brand: b.name, color: b.color, logo: b.logo, name: b.name, addr, subject: fill(p.s, tk), body: p.b.map((x) => fill(x, tk)),
    btn: { label: p.btn, href: `https://${b.dom}/${p.path}` }, footer: `${b.name} · ${b.dom}`,
    hdr: headers({ dom: b.dom, from: addr, spf: "pass", dkim: "pass", dmarc: "pass" }),
    clue: { sender: `${addr.split("@")[1]} is ${b.name}'s real domain.`, link: `The button goes to ${b.dom} over https, the same domain as the sender.`, auth: authText("pass", "pass", "pass") + ` All aligned with ${b.dom}.`, att: "No attachment.", tone: p.tone },
    tells: ["Domain, link and authentication all agree.", `Tone: ${p.tone}`, "Nothing asks for a password, card or payment through the email."],
  };
}

const BASE = Math.floor(Date.now() / 60000);
const clockStr = (mins: number) => { const d = new Date((BASE - mins) * 60000); return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); };

function shift(): Msg[] {
  const c = ctx();
  const total = 10, nP = int(4, 6);
  const mixP = (): (typeof PHISH)[number] => (Math.random() < 0.65 ? genPhish : pick(PHISH));
  const mixL = (): (typeof LEGIT)[number] => (Math.random() < 0.6 ? genLegit : pick(LEGIT));
  const ph = Array.from({ length: nP }, () => ({ f: mixP(), phish: true }));
  const lg = Array.from({ length: total - nP }, () => ({ f: mixL(), phish: false }));
  let t = int(2, 6);
  return shuf([...ph, ...lg]).map((x, i) => {
    const m = x.f({ ...c, f: pick(FIRST), col: pick(FIRST), l: pick(LAST), n: int(1000, 9999), city: pick(CITIES), proj: pick(PROJ) });
    t += int(7, 40);
    return { ...m, id: "m" + i + rid(4), phish: x.phish, time: clockStr(t), preview: m.body[1] ?? m.body[0]! } as Msg;
  });
}

type Res = { say: "phish" | "legit"; ok: boolean; pts: number; looked: string[]; hints: number };
type Chat = { who: "you" | "ai"; text: string };

export function MailSim() {
  const [mails, setMails] = useState<Msg[]>(() => shift());
  const [cur, setCur] = useState(0);
  const [res, setRes] = useState<Record<string, Res>>({});
  const [look, setLook] = useState<Record<string, Set<string>>>({});
  const [hov, setHov] = useState<string | null>(null);
  const [hdrOn, setHdrOn] = useState(false);
  const [det, setDet] = useState(false);
  const [attOn, setAttOn] = useState(false);
  const [qrOn, setQrOn] = useState(false);
  const [chat, setChat] = useState<Record<string, Chat[]>>({});
  const [hints, setHints] = useState<Record<string, number>>({});
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const [shiftNo, setShiftNo] = useState(1);
  const logRef = useRef<HTMLDivElement>(null);

  const m = mails[cur]!;
  const done = Object.keys(res).length;
  const finished = done === mails.length;
  const r = res[m.id];
  const looked = look[m.id] ?? new Set<string>();
  const mark = (k: string) => setLook((s) => { const c = new Set(s[m.id] ?? []); c.add(k); return { ...s, [m.id]: c }; });
  const open = (i: number) => { setCur(i); setHdrOn(false); setDet(false); setAttOn(false); setQrOn(false); setHov(null); };

  const tot = useMemo(() => {
    const v = Object.values(res);
    return { score: v.reduce((a, b) => a + b.pts, 0), ok: v.filter((x) => x.ok).length, breach: v.filter((x) => !x.ok && x.say === "legit").length, blocked: v.filter((x) => !x.ok && x.say === "phish").length };
  }, [res]);

  const decide = (say: "phish" | "legit") => {
    if (r) return;
    const ok = (say === "phish") === m.phish;
    const inspected = ["sender", "link", "auth", "att"].filter((k) => looked.has(k));
    const h = hints[m.id] ?? 0;
    const pts = ok ? Math.max(20, 100 * m.level + Math.min(3, inspected.length) * 20 - h * 15) : 0;
    setRes((s) => ({ ...s, [m.id]: { say, ok, pts, looked: inspected, hints: h } }));
  };

  const say = (id: string, c: Chat) => setChat((s) => ({ ...s, [id]: [...(s[id] ?? []), c] }));
  const ask = async (text: string) => {
    const t = text.trim(); if (!t || busy) return;
    const id = m.id; say(id, { who: "you", text: t }); setQ("");
    const low = t.toLowerCase(); let ans: string | null = null; let cost = true;
    const general = /^(what is|what's|what are|explain|define|how does|how do)\b/.test(low) && !/(sender|link|attachment|attached|tone|this|here|email|message)/.test(low);
    if (general) ans = null;
    else if (/(sender|from\b|who sent|address|domain|name)/.test(low)) { ans = m.clue.sender; mark("sender"); }
    else if (/(link|url|href|button|click|qr|website)/.test(low)) { ans = m.clue.link; mark("link"); }
    else if (/(header|spf|dkim|dmarc|auth|spoof|reply|received|routing)/.test(low)) { ans = m.clue.auth; mark("auth"); }
    else if (/(attach|file|pdf|doc|download|macro)/.test(low)) { ans = m.clue.att; mark("att"); }
    else if (/(urgent|tone|pressure|grammar|wording|language|scare|deadline)/.test(low)) ans = m.clue.tone;
    else if (/(phish|legit|safe|verdict|answer|real|fake|should i|trust|scam)/.test(low)) {
      cost = false;
      const todo = ["sender", "link", "auth", "att"].filter((k) => !looked.has(k)).map((k) => ({ sender: "the sender's real address", link: "where the link goes", auth: "the authentication headers", att: "any attachment" } as Record<string, string>)[k]);
      ans = "I will not hand you the verdict, that is your call, but I can point you at the evidence." + (todo.length ? ` You have not checked ${todo.join(", ")} yet.` : " You have checked every angle, so weigh what you found against how the message makes you feel.");
    }
    if (ans) { setHints((s) => ({ ...s, [id]: (s[id] ?? 0) + (cost ? 1 : 0) })); setTimeout(() => say(id, { who: "ai", text: ans! }), 450); setTimeout(() => logRef.current?.scrollTo({ top: 9999 }), 520); return; }
    setBusy(true);
    try { const a = await askAssistant(t, "cyber"); say(id, { who: "ai", text: a || "Try asking about the sender, the link, the headers, the attachment or the tone." }); }
    catch { say(id, { who: "ai", text: "Try asking about the sender, the link, the headers, the attachment or the tone." }); }
    setBusy(false); setTimeout(() => logRef.current?.scrollTo({ top: 9999 }), 60);
  };

  const newShift = () => { setMails(shift()); setRes({}); setLook({}); setChat({}); setHints({}); setShiftNo((n) => n + 1); open(0); };
  const grade = tot.score >= 1100 ? "Threat hunter" : tot.score >= 800 ? "Senior analyst" : tot.score >= 500 ? "Analyst" : "Trainee";
  const statusUrl = hov;

  return (
    <div className="mx">
      <div className="mx-top">
        <span><small>SHIFT</small><b>#{shiftNo}</b></span>
        <span><small>REVIEWED</small><b>{done} / {mails.length}</b></span>
        <span><small>SCORE</small><b>{tot.score}</b></span>
        <span><small>CREDENTIALS STOLEN</small><b className={tot.breach ? "bad" : ""}>{tot.breach}</b></span>
        <span><small>REAL MAIL BLOCKED</small><b className={tot.blocked ? "warn" : ""}>{tot.blocked}</b></span>
      </div>
      <div className="mx-body">
        <aside className="mx-list" aria-label="Inbox">
          <div className="mx-inbox">Inbox · atlascorp.com</div>
          {mails.map((x, i) => { const rr = res[x.id]; return (
            <button key={x.id} className={`${i === cur ? "on" : ""} ${rr ? "done" : ""}`} onClick={() => open(i)}>
              <i className="av" style={{ background: x.color }}>{x.logo}</i>
              <span className="mx-l1"><b>{x.name}</b><em>{x.time}</em></span>
              <span className="mx-l2">{x.subject}</span>
              <span className="mx-l3">{x.preview}</span>
              {rr ? <u className={rr.ok ? "ok" : "bad"}>{rr.ok ? "✓" : "✗"}</u> : <s />}
            </button>); })}
        </aside>
        <section className="mx-read">
          <div className="mx-subj">{m.subject}</div>
          <div className="mx-from">
            <i className="av big" style={{ background: m.color }}>{m.logo}</i>
            <div>
              <button className="mx-name" onClick={() => { setDet(!det); mark("sender"); }}><b>{m.name}</b> <span>{det ? "▲" : "▼"}</span></button>
              <div className="mx-to">to me · {m.time}</div>
              {det && <div className="mx-det"><div><span>From</span>{m.name} &lt;{m.addr}&gt;</div>{m.replyTo && <div><span>Reply-To</span>{m.replyTo}</div>}<div><span>To</span>you@atlascorp.com</div></div>}
            </div>
            <button className="mx-hbtn" onClick={() => { setHdrOn(!hdrOn); mark("auth"); }}>{hdrOn ? "Hide headers" : "View headers"}</button>
          </div>
          {hdrOn && <pre className="mx-hdr">{m.hdr.map(([k, v]) => (k ? k + ": " : "    ") + v).join("\n")}</pre>}
          <div className="mx-mail" style={{ "--b": m.color } as CSSProperties}>
            <div className="mx-brand"><i className="av" style={{ background: m.color }}>{m.logo}</i><b>{m.brand}</b></div>
            {m.body.map((p, i) => <p key={i}>{p}</p>)}
            {m.btn && <button className="mx-cta" onMouseEnter={() => { setHov(m.btn!.href); mark("link"); }} onMouseLeave={() => setHov(null)} onFocus={() => { setHov(m.btn!.href); mark("link"); }} onBlur={() => setHov(null)} onClick={() => { setHov(m.btn!.href); mark("link"); }}>{m.btn.label}</button>}
            {m.qr && <div className="mx-qr"><button onClick={() => { setQrOn(true); mark("link"); }} aria-label="QR code">{Array.from({ length: 81 }, (_, i) => <i key={i} className={((i * 7 + (m.qr!.charCodeAt(i % m.qr!.length) || 3)) % 3) ? "k" : ""} />)}</button><span>{qrOn ? <>Phone preview shows: <code>{m.qr}</code></> : "Tap the code to see what a phone camera would open."}</span></div>}
            {m.att && <button className="mx-att" onClick={() => { setAttOn(!attOn); mark("att"); }}>📎 {m.att.name} <small>{m.att.size}</small></button>}
            {attOn && m.att && <div className="mx-attd">{m.att.note}</div>}
            {m.footer && <div className="mx-foot">{m.footer}</div>}
          </div>
          <div className="mx-status" aria-live="polite">{statusUrl ? <>🔗 {statusUrl}</> : <span>Hover (or tap) the button to see where it really goes</span>}</div>

          {!r ? (
            <div className="mx-act">
              <button className="lb-btn red" onClick={() => decide("phish")}>Report as phishing</button>
              <button className="lb-btn ok" onClick={() => decide("legit")}>Looks legitimate</button>
              <span className="mx-ins">{looked.size ? `Checked: ${[...looked].map((k) => ({ sender: "sender", link: "link", auth: "headers", att: "attachment" } as Record<string, string>)[k]).join(", ")}` : "You have not inspected anything yet"}</span>
            </div>
          ) : (
            <div className={`mx-res ${r.ok ? "good" : "bad"}`}>
              <b>{r.ok ? `Correct. +${r.pts}` : "Missed it."} This was {m.phish ? "a phishing email" : "legitimate"}.</b>
              {!r.ok && <p>{m.phish ? "You marked it legitimate. In a real inbox that is where the credentials leave." : "You reported real mail. In a real company this blocks work and teaches people to ignore your reports."}</p>}
              <ul>{m.tells.map((t, i) => <li key={i}>{t}</li>)}</ul>
              <small>{r.looked.length ? `You inspected ${r.looked.length} of 4 evidence areas` : "You decided without inspecting anything"}{r.hints ? ` · ${r.hints} analyst hint${r.hints > 1 ? "s" : ""} (-${r.hints * 15})` : ""}</small>
              {!finished && <button className="lb-btn" onClick={() => { const n = mails.findIndex((x, i) => !res[x.id] && i !== cur); if (n >= 0) open(n); }}>Next email</button>}
            </div>
          )}
        </section>
      </div>

      <div className="mx-chat">
        <div className="mx-chat-h"><b>Ask the analyst</b><span>Questions about this email. Hints cost 15 points.</span></div>
        <div className="mx-log" ref={logRef}>
          {(chat[m.id] ?? []).length === 0 && <div className="mx-hello">Ask about the sender, the link, the headers, the attachment or the tone, or any security term (for example: what is DMARC?).</div>}
          {(chat[m.id] ?? []).map((c, i) => <div key={i} className={`mx-msg ${c.who}`}>{c.text}</div>)}
          {busy && <div className="mx-msg ai">…</div>}
        </div>
        <div className="mx-chips">{["Check the sender", "Where does the link go?", "Read the headers", "Any attachment?", "Is the tone suspicious?", "Is it phishing?"].map((t) => <button key={t} onClick={() => ask(t)}>{t}</button>)}</div>
        <form className="mx-in" onSubmit={(e) => { e.preventDefault(); ask(q); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the analyst…" aria-label="Ask the analyst" /><button className="lb-btn" type="submit">Ask</button></form>
      </div>

      {finished && (
        <div className="mx-end">
          <b>Shift complete: {grade}</b>
          <span>{tot.ok} of {mails.length} correct · {tot.score} points · {tot.breach} phish got through · {tot.blocked} real emails blocked</span>
          <button className="lb-btn" onClick={newShift}>Start a new shift (all new emails)</button>
        </div>
      )}
    </div>
  );
}
