'use strict';
const initial=[
{id:'T01',cat:'Spoofing',title:'Stolen credentials / account impersonation',asset:'User accounts and sessions',path:'Attacker obtains a password or session credential and attempts to sign in as another user.',impactText:'Unauthorized access to personal or administrative functions.',control:'Verify bcrypt password storage, MFA, session expiration, and login throttling.',verify:'Attempt permitted test-account logins with wrong passwords; verify MFA and expired-session rejection.',l:3,i:4},
{id:'T02',cat:'Tampering',title:'SQL injection in database requests',asset:'MySQL data integrity',path:'Untrusted input reaches a SQL query constructed through string concatenation.',impactText:'Records may be read or modified without authorization.',control:'Use prepared statements and parameterized queries; validate input on the server.',verify:'Review query construction and compare vulnerable/secure examples in the isolated lab.',l:3,i:5},
{id:'T03',cat:'Tampering',title:'Cross-site scripting in user-supplied content',asset:'Browser sessions and displayed content',path:'Malicious text is rendered as executable HTML or script.',impactText:'Session abuse, content manipulation, or misleading interface changes.',control:'Escape untrusted output; avoid unsafe HTML rendering; consider a restrictive CSP.',verify:'Review all user-controlled render paths and test harmless encoded strings.',l:3,i:4},
{id:'T04',cat:'Repudiation',title:'Insufficient audit trails for privileged actions',asset:'Security logs and accountability',path:'A privileged action occurs without a reliable, attributable audit event.',impactText:'Incident investigations cannot reliably reconstruct who changed what.',control:'Log server-side security events with actor, timestamp, action, and result; protect logs.',verify:'Perform a permitted admin change and inspect the associated audit event.',l:3,i:3},
{id:'T05',cat:'Information Disclosure',title:'Secrets or personal data exposed to the browser',asset:'API keys, credentials, account records',path:'Server secrets are bundled into client code, returned by APIs, or committed to source control.',impactText:'Credential compromise and unauthorized data access.',control:'Keep keys in server-side environment variables; restrict API responses; exclude .env from Git.',verify:'Review build output, browser network responses, and tracked files for secrets.',l:3,i:5},
{id:'T06',cat:'Denial of Service',title:'Excessive requests overwhelm application resources',asset:'Website and API availability',path:'Repeated API or login requests exhaust CPU, memory, database connections, or external AI quotas.',impactText:'Service disruption and unexpected usage costs.',control:'Add rate limits, request-size limits, timeouts, and resource monitoring.',verify:'Inspect server configuration for limits; perform only bounded, authorized load tests.',l:3,i:4},
{id:'T07',cat:'Elevation of Privilege',title:'Regular user invokes administrator endpoint',asset:'Admin functions and user records',path:'A non-admin user calls an administrative API directly, bypassing hidden UI controls.',impactText:'Unauthorized account changes, data access, or security configuration changes.',control:'Enforce roles on the server for every admin endpoint; use least privilege.',verify:'Use a regular test account to confirm admin API requests return 403.',l:3,i:5},
{id:'T08',cat:'Information Disclosure',title:'Sensitive information forwarded to external AI service',asset:'Chat content and service configuration',path:'A user or application sends credentials, personal information, or internal details to an external provider.',impactText:'Unintended disclosure outside the application boundary.',control:'Keep provider keys server-side; minimize forwarded content; define retention and privacy rules.',verify:'Review the AI request payload and backend key handling.',l:2,i:4}
];
const entries=initial.map(x=>({...x}));
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const level=n=>n>=20?'Critical':n>=12?'High':n>=6?'Medium':'Low';
const $=id=>document.getElementById(id);
function render(){const category=$('filter').value;const visible=entries.filter(t=>category==='all'||t.cat===category);$('stats').innerHTML=`<div class="stat"><strong>${visible.length}</strong>Threats shown</div><div class="stat"><strong>${visible.filter(t=>t.l*t.i>=12).length}</strong>High / critical</div><div class="stat"><strong>${visible.filter(t=>t.l*t.i<12).length}</strong>Medium / low</div>`;$('threats').innerHTML=visible.map(t=>{const score=t.l*t.i,lev=level(score);return `<article class="threat"><div class="threat-top"><div><span class="tag">${t.id} · ${escapeHTML(t.cat)}</span><h3>${escapeHTML(t.title)}</h3></div><span class="pill ${lev.toLowerCase()}">${lev} · ${score}/25</span></div><p><b>Asset:</b> ${escapeHTML(t.asset)}</p><p><b>Attack path:</b> ${escapeHTML(t.path)}</p><p><b>Security consequence:</b> ${escapeHTML(t.impactText)}</p><div class="fields"><label>Likelihood (1–5)<select data-id="${t.id}" data-field="l">${[1,2,3,4,5].map(n=>`<option value="${n}" ${n===t.l?'selected':''}>${n}</option>`).join('')}</select></label><label>Impact (1–5)<select data-id="${t.id}" data-field="i">${[1,2,3,4,5].map(n=>`<option value="${n}" ${n===t.i?'selected':''}>${n}</option>`).join('')}</select></label></div><details><summary>Mitigation and verification steps</summary><p><b>Proposed control:</b> ${escapeHTML(t.control)}</p><p><b>How to verify:</b> ${escapeHTML(t.verify)}</p></details></article>`}).join('')||'<p>No threats match this filter.</p>'}
$('filter').addEventListener('change',render);$('threats').addEventListener('change',e=>{const el=e.target;if(!el.matches('select[data-id]'))return;const t=entries.find(x=>x.id===el.dataset.id);if(t){t[el.dataset.field]=Number(el.value);render()}});$('reset').addEventListener('click',()=>{entries.splice(0,entries.length,...initial.map(x=>({...x})));render()});$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({project:'Nexus Hybrid',method:'STRIDE',note:'Educational assessment; not a vulnerability scan',date:new Date().toISOString(),threats:entries.map(t=>({...t,score:t.l*t.i,severity:level(t.l*t.i)}))},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='nexus-threat-model.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)});render();

// Interactive boundary inspector and scenario workbench.
const nodeData={
browser:{name:'Web Browser / React',boundary:'Untrusted client → server API',assets:'Form fields, account UI, session cookie',risks:'XSS, manipulated requests, credential phishing',defense:'Escape output, avoid unsafe HTML, enforce HttpOnly cookies, validate all inputs again on the server',related:'T01, T03'},
api:{name:'Express Application Server',boundary:'User and role privileges → privileged API actions',assets:'Authentication, session state, API endpoints',risks:'Broken access control, login abuse, resource exhaustion',defense:'Server-side role enforcement, rate limiting, MFA checks, audit logs',related:'T01, T04, T06, T07'},
db:{name:'MySQL Data Store',boundary:'API service → protected persistent data',assets:'User records, session hashes, security events',risks:'SQL injection, data exposure, unauthorized modification',defense:'Prepared statements, least-privilege database account, backup and restricted credentials',related:'T02, T05'},
ai:{name:'External AI Service',boundary:'Internal application → external service provider',assets:'API credentials and chat content',risks:'Disclosure of private content, leaked keys, unexpected costs',defense:'Keep API keys server-side, minimize sent data, enforce quotas and content handling policy',related:'T05, T06, T08'}
};
function inspectNode(id){const d=nodeData[id];if(!d)return;document.querySelectorAll('[data-node]').forEach(b=>{b.classList.toggle('selected',b.dataset.node===id);b.setAttribute('aria-pressed',String(b.dataset.node===id))});$('node-inspector').innerHTML=`<span class="tag">Selected component</span><h3>${escapeHTML(d.name)}</h3><p><b>Trust boundary:</b> ${escapeHTML(d.boundary)}</p><p><b>Protected assets:</b> ${escapeHTML(d.assets)}</p><p><b>Threats:</b> ${escapeHTML(d.risks)}</p><p><b>Defenses to verify:</b> ${escapeHTML(d.defense)}</p><p><b>Related threat IDs:</b> ${escapeHTML(d.related)}</p>`}
$('architecture').addEventListener('click',e=>{const b=e.target.closest('[data-node]');if(b)inspectNode(b.dataset.node)});
inspectNode('browser');

let matrixFilter=null;
function drawMatrix(){
 const root=$('matrix');root.innerHTML='';
 function addCell(text,cls,aria,click){const el=document.createElement(click?'button':'div');el.className='cell '+cls;el.textContent=text;if(aria)el.setAttribute('aria-label',aria);if(click)el.addEventListener('click',click);root.appendChild(el)}
 addCell('L ↓ / I →','head');
 for(let impact=1;impact<=5;impact++)addCell(String(impact),'head');
 for(let likelihood=5;likelihood>=1;likelihood--){
  addCell(String(likelihood),'head');
  for(let impact=1;impact<=5;impact++){
   const score=likelihood*impact,items=entries.filter(t=>t.l===likelihood&&t.i===impact);
   const active=matrixFilter&&matrixFilter.l===likelihood&&matrixFilter.i===impact;
   addCell(items.length+' threats',level(score).toLowerCase()+'-bg'+(active?' selected-cell':''),`Likelihood ${likelihood}, impact ${impact}, ${items.length} threats`,()=>{matrixFilter=active?null:{l:likelihood,i:impact};render()});
  }
 }
 $('matrix-caption').textContent=matrixFilter?`Showing likelihood ${matrixFilter.l} / impact ${matrixFilter.i}`:'All risk scores';
}
$('clear-matrix').addEventListener('click',()=>{matrixFilter=null;render()});
const originalRender=render;
render=function(){
 originalRender();
 if(matrixFilter){
 const shown=entries.filter(t=>( $('filter').value==='all'||t.cat===$('filter').value )&&t.l===matrixFilter.l&&t.i===matrixFilter.i);
 const threatList=$('threats');
 [...threatList.querySelectorAll('article.threat')].forEach(el=>{const id=el.querySelector('.tag')?.textContent?.slice(0,3);el.hidden=!shown.some(t=>t.id===id)});
 if(!shown.length)threatList.insertAdjacentHTML('beforeend','<p class="matrix-empty">No threats at the selected risk coordinates.</p>');
 }
 drawMatrix();
};
const scenarios={
account:[
['Entry point','An attacker attempts to access an account using credentials obtained elsewhere.','Protect login with MFA, throttling, and careful error handling.'],
['Trust boundary','The Express API must independently validate identity and session state.','Reject invalid credentials and expired sessions on the server.'],
['Security decision','Even a valid session must not grant extra roles.','Enforce authorization for each privileged operation.'],
['Evidence','Review test-account outcomes and server audit records.','Record blocked login attempts and session invalidation behavior.']
],
sql:[
['Entry point','A form or API receives attacker-controlled text.','Treat all incoming fields as untrusted.'],
['Trust boundary','Application code passes user-supplied values to a SQL operation.','Bind values with prepared statements rather than concatenating SQL strings.'],
['Security decision','Database executes only the intended query structure.','Validate types and use a restricted database account.'],
['Evidence','Inspect parameterized queries and the isolated teaching lab.','Compare query construction without testing against production data.']
],
admin:[
['Entry point','A regular user attempts to call an administrator-only API.','Do not rely on hiding buttons in React.'],
['Trust boundary','The API receives an authenticated request without administrator privileges.','Check the user role server-side before the operation.'],
['Security decision','The server refuses the action.','Return 403 Forbidden without changing database state.'],
['Evidence','Test with an authorized non-admin test account.','Verify denial and confirm the audit event.']
]};
let activeScenario='account',scenarioStep=0;
function showScenario(){
 const steps=scenarios[activeScenario],item=steps[scenarioStep];
 $('scenario-step').innerHTML=`<span class="tag">${escapeHTML(activeScenario)} / checkpoint ${scenarioStep+1}</span><h3>${escapeHTML(item[0])}</h3><p>${escapeHTML(item[1])}</p><p><b>Defensive checkpoint:</b> ${escapeHTML(item[2])}</p>`;
 $('step-count').textContent=`${scenarioStep+1} of ${steps.length}`;
 $('scenario-prev').disabled=scenarioStep===0;
 $('scenario-next').disabled=scenarioStep===steps.length-1;
 document.querySelectorAll('[data-scenario]').forEach(b=>{b.classList.toggle('active',b.dataset.scenario===activeScenario);b.setAttribute('aria-pressed',String(b.dataset.scenario===activeScenario))});
}
$('scenario-picker').addEventListener('click',e=>{const b=e.target.closest('[data-scenario]');if(b){activeScenario=b.dataset.scenario;scenarioStep=0;showScenario()}});
$('scenario-prev').addEventListener('click',()=>{scenarioStep=Math.max(0,scenarioStep-1);showScenario()});
$('scenario-next').addEventListener('click',()=>{scenarioStep=Math.min(scenarios[activeScenario].length-1,scenarioStep+1);showScenario()});
showScenario();
const checklistItems=[
['Authentication','Test a non-admin account, MFA, invalid password handling and session expiry.'],
['Authorization','Confirm admin-only endpoints reject a regular user with 403.'],
['SQL safety','Inspect all query paths for parameterized statements.'],
['Session handling','Verify HttpOnly, SameSite, expiration and logout invalidation.'],
['XSS protection','Inspect user-controlled content and output encoding.'],
['Secrets','Check that .env, API keys and credentials are not in Git or client bundles.'],
['Availability','Review API limits, error handling and resource controls.'],
['Logging','Check audit events for authentication and privileged operations.']
];
const storageKey='nexus-threat-review-v1';
let checks={};
try{checks=JSON.parse(localStorage.getItem(storageKey)||'{}')||{}}catch{checks={}}
function showChecks(){
 $('checklist').innerHTML=checklistItems.map(([name,desc],i)=>`<label class="checkrow"><input type="checkbox" data-check="${i}" ${checks[i]?'checked':''}><span><strong>${escapeHTML(name)}</strong><small>${escapeHTML(desc)}</small></span></label>`).join('');
 const n=checklistItems.filter((_,i)=>checks[i]).length;
 $('check-progress').style.width=(n/checklistItems.length*100)+'%';
 $('check-count').textContent=`${n} / ${checklistItems.length} reviewed`;
}
$('checklist').addEventListener('change',e=>{if(!e.target.matches('[data-check]'))return;checks[e.target.dataset.check]=e.target.checked;try{localStorage.setItem(storageKey,JSON.stringify(checks))}catch{}showChecks()});
$('reset-checks').addEventListener('click',()=>{checks={};try{localStorage.removeItem(storageKey)}catch{}showChecks()});
$('export-full').addEventListener('click',()=>{
 const data={project:'Nexus Hybrid',kind:'STRIDE threat model / self-assessment',exportedAt:new Date().toISOString(),note:'Risk ratings and checklist are manually assessed, not vulnerability-scan results.',threats:entries.map(t=>({...t,score:t.l*t.i,severity:level(t.l*t.i)})),verification:checklistItems.map(([name,description],i)=>({name,description,reviewed:!!checks[i]}))};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='nexus-threat-model-assessment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
showChecks();render();
