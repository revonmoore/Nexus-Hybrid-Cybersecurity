const fs=require("fs");let t=fs.readFileSync("src/App.tsx","utf8");
const rep=(a,b)=>{if(!t.includes(a))throw new Error("missing "+a.slice(0,40));t=t.replace(a,()=>b)};
const comp=`
type InfoCard = { icon: string; title: string; desc: string; go?: string; cta?: string };
function InfoSection({ label, title, cards, go }: { label: string; title: string; cards: InfoCard[]; go?: (id: string) => void }) {
  return (
    <section style={{ marginTop: 72 }}>
      <p className="section-label" style={{ marginBottom: 12 }}>{label}</p>
      <h2 className="section-title" style={{ marginBottom: 32 }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20 }}>
        {cards.map((c) => (
          <div key={c.title} className="glass-panel" style={{ padding: "26px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 26 }} aria-hidden="true">{c.icon}</div>
            <h3 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: "var(--card-foreground)" }}>{c.title}</h3>
            <p style={{ fontSize: 15, lineHeight: 1.7, margin: 0, color: "var(--muted-foreground, #9fb3d9)", flex: 1 }}>{c.desc}</p>
            {c.go && go && <button type="button" onClick={() => go(c.go!)} style={{ alignSelf: "flex-start", background: "none", border: "1px solid rgba(56,232,208,.45)", color: "#38e8d0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>{c.cta ?? "Open"}</button>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TechPage() {`;
rep("\nfunction TechPage() {",comp);
rep("function CyberPage() {","function CyberPage({ go }: { go?: (id: string) => void }) {");
rep("{page === \"cyber\"    && <CyberPage />}","{page === \"cyber\"    && <CyberPage go={go} />}");
rep("{page === \"tech\"     && <TechPage  />}","{page === \"tech\"     && <TechPage go={go} />}");
rep("function TechPage() {\n  const qa","function TechPage({ go }: { go?: (id: string) => void }) {\n  const qa");
const qaEnd=`            <QAPanel key={idx} idx={idx} item={item} />
          ))}
        </div>
`;
const first=t.indexOf(qaEnd);const second=t.indexOf(qaEnd,first+10);
if(first<0||second<0)throw new Error("qa blocks");
const tech=`
        <InfoSection label="Focus areas" title="Where I am building skills" go={go} cards={[
          { icon: "🌐", title: "Networking", desc: "Routing, switching, addressing and how traffic moves between systems. Practiced in Packet Tracer and on the Network Monitor page." , go: "monitor", cta: "Network Monitor" },
          { icon: "⚙️", title: "Systems administration", desc: "Operating systems, users and permissions, services and keeping machines healthy and patched." },
          { icon: "☁️", title: "Cloud", desc: "How hosted infrastructure is deployed and managed. This site itself is published through GitHub Pages." },
          { icon: "🛡️", title: "Security", desc: "Detecting and defending against attacks, from botnets to injection. See the research and defense pages.", go: "botnet", cta: "Botnet research" },
        ]} />

        <InfoSection label="Behind this site" title="The stack it is built on" go={go} cards={[
          { icon: "⚛️", title: "Front end", desc: "React and TypeScript with Vite. Every page and interactive lab runs in the browser." },
          { icon: "🧩", title: "API", desc: "Express with rate limiting, input validation and session cookies protecting sign-in." },
          { icon: "🗄️", title: "Database", desc: "MySQL stores accounts, devices and events behind the API.", go: "architecture", cta: "Architecture" },
        ]} />
`;
const cyber=`
        <InfoSection label="Core ideas" title="Security principles I keep coming back to" go={go} cards={[
          { icon: "🔐", title: "Confidentiality, integrity, availability", desc: "The CIA triad: keep data private, keep it accurate, and keep it reachable when it is needed." },
          { icon: "🧱", title: "Defense in depth", desc: "Stack several controls so one failure does not expose everything.", go: "architecture", cta: "See the layers" },
          { icon: "🎯", title: "Least privilege", desc: "Give each account and service only the access its job requires, nothing more." },
          { icon: "🪪", title: "Strong authentication", desc: "Hashed passwords plus a second factor make stolen credentials far less useful." },
        ]} />

        <InfoSection label="Put to practice" title="Where to see it on this site" go={go} cards={[
          { icon: "🧭", title: "Threat model", desc: "Six STRIDE threats, each paired with a control and a live test.", go: "threat", cta: "Open" },
          { icon: "🛑", title: "XSS defenses", desc: "Type a payload and watch each layer stop it.", go: "xss", cta: "Open" },
          { icon: "📈", title: "DoS and DDoS detection", desc: "Traffic baselines and a rate rule applied to real attack data.", go: "ddos", cta: "Open" },
        ]} />
`;
// first QA block = tech page, second = cyber page
t=t.slice(0,first+qaEnd.length)+tech+t.slice(first+qaEnd.length);
const s2=t.indexOf(qaEnd,first+qaEnd.length+tech.length);
t=t.slice(0,s2+qaEnd.length)+cyber+t.slice(s2+qaEnd.length);
fs.writeFileSync("src/App.tsx",t);
let h=fs.readFileSync("src/PageHero.tsx","utf8");
h=h.replace(`["Grey", "means not available on this host"]`,`["Live", "service status refreshes automatically"]`);
fs.writeFileSync("src/PageHero.tsx",h);
