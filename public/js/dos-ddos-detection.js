(()=>{'use strict';
const DATA='/research-data/ddos/ddos_results.json',FIGS='/research-data/ddos/';
const MOVIE='/media/security-operations-film.mp4',CAPTIONS='/media/security-operations-film.vtt';
/* COLAB_URL comes from /js/colab-link.js */
const el=id=>document.getElementById(id);
const nf=n=>typeof n==='number'?n.toLocaleString('en-US'):'—';
const pct=(x,d=1)=>typeof x==='number'?(100*x).toFixed(d)+'%':'—';
const val=v=>v==null?'—':(Math.abs(v)>=1000?Math.round(v).toLocaleString('en-US'):String(+Number(v).toPrecision(4)));
const DETS=['Statistical rule','Isolation Forest','One-Class SVM'];
let D=null;
const HELP='<div class="note"><strong>Not available yet.</strong> The analysis results have not been added to the site. In PowerShell, from <code>botnet-research</code>, run <code>python ddos_analysis.py</code>, then copy <code>outputs\\ddos_results.json</code> and <code>outputs\\fig_ddos_*.png</code> into <code>public\\research-data\\ddos</code> and reload this page.</div>';
function clear(n){while(n.firstChild)n.removeChild(n.firstChild)}
function row(tb,cells,cls){const tr=document.createElement('tr');cells.forEach((c,i)=>{const td=document.createElement('td');if(i>0&&cls!==false)td.className='num';td.textContent=c;tr.append(td)});tb.append(tr);return tr}
function head(tr,labels){clear(tr);const r=document.createElement('tr');labels.forEach((l,i)=>{const th=document.createElement('th');if(i>0)th.className='num';th.textContent=l;r.append(th)});tr.append(r)}
function fig(id,name){const i=el(id);i.onerror=()=>{i.removeAttribute('src');i.alt='Figure unavailable'};i.src=FIGS+name}
function show(statusId,bodyId,ok){el(statusId).innerHTML=ok?'':HELP;el(bodyId).hidden=!ok}
const IMETRIC={f1:'F1-score',recall:'Recall',precision:'Precision',accuracy:'Accuracy',roc_auc:'ROC-AUC',pr_auc:'PR-AUC',false_positive_rate:'False positive rate'};
const IEXPL={f1:'F1-score balances precision and recall.',recall:'Recall is the share of attack flows that were flagged. Higher means fewer missed attacks.',precision:'Precision is the share of flagged flows that really were attacks.',accuracy:'Accuracy is the share of all flows classified correctly.',roc_auc:'ROC-AUC measures how well the score ranks attack flows above benign flows at every threshold. 0.5 is chance.',pr_auc:'PR-AUC summarizes the precision-recall trade-off over every threshold.',false_positive_rate:'False positive rate is the share of benign flows wrongly flagged. Lower is better.'};
const keys=()=>Object.keys(D.results);
const title=k=>D.results[k].title;
const level=f=>f>=0.9?'strong':(f>=0.7?'moderate':(f>=0.4?'partial':'weak'));

function renderDataset(){const b=el('dsBody');clear(b);if(!D){el('dsStatus').textContent='Unavailable until the analysis results are added.';el('dsWrap').hidden=true;return}
el('dsStatus').textContent='';el('dsWrap').hidden=false;
for(const k of keys()){const c=D.class_counts[k],tot=Object.values(c).reduce((a,x)=>a+x,0);for(const [lab,n] of Object.entries(c)){const tr=row(b,[title(k),lab,nf(n),pct(n/tot,2)],true);tr.children[0].className='';tr.children[1].className=''}}}

function renderMethod(){if(!D)return;const t=D.training;
el('mTrain').textContent=`Training used ${nf(t.isolation_forest_flows)} benign flows (${nf(t.one_class_svm_flows)} for the One-Class SVM), with ${nf(t.heldout_flows)} more held out.`;
el('mRule').textContent=`flag a flow whose ${D.rule.feature} exceeds ${val(D.rule.threshold)}, the 99th percentile of normal training flows`;
el('mModels').textContent=`Models: ${D.model_source}. Random seed ${D.seed}; scikit-learn ${D.versions.sklearn}, Python ${D.versions.python}.`}

function charRows(k){return D.characteristics.filter(r=>r.dataset==='Monday (training)'||r.dataset===title(k))}
function renderTraffic(){show('trStatus','trBody',!!D);if(!D)return;const k=el('trSet').value,stat=el('trStat').value;
const feats=['Flow Packets/s','Flow Bytes/s','Flow Duration','Total Fwd Packets','Total Backward Packets','Packet Length Mean','Flow IAT Mean','Init Fwd Win Bytes'].filter(f=>f in D.descriptive_features_used);
head(el('trHead'),['Class','Flows',...feats]);const tb=el('trRows');clear(tb);
for(const r of charRows(k)){const label=r.dataset==='Monday (training)'?'Benign (Monday, training)':(r.label==='Benign'?'Benign (this day)':r.label);const tr=row(tb,[label,nf(r.flows),...feats.map(f=>val(r[f+' | '+stat]))]);tr.children[0].className=''}
const rf=D.rule.feature,rows=charRows(k),ben=rows.find(r=>r.dataset===title(k)&&r.label==='Benign'),ul=el('trReading');clear(ul);
const add=t=>{const li=document.createElement('li');li.textContent=t;ul.append(li)};
if(ben){add(`Normal traffic on this day: a typical flow (median) has ${val(ben['Flow Duration | median'])} µs duration, ${val(ben['Total Fwd Packets | median'])} forward packets, and a ${rf} of ${val(ben[rf+' | median'])}.`);
for(const r of rows.filter(x=>x.dataset===title(k)&&x.label!=='Benign')){const a=r[rf+' | median'],b=ben[rf+' | median'];add(`${r.label} (${nf(r.flows)} flows): median ${rf} ${val(a)} against ${val(b)} for benign flows`+((b>0&&a>0)?` (${(a/b).toFixed(a/b>=10?0:1)} times as high).`:'.'))}}
const sp=D.top_separating_features[k];if(sp&&sp.length)add(`Features that separate attack from benign flows best: ${sp.slice(0,4).map(x=>`${x.feature} (${x.separation.toFixed(2)})`).join(', ')}.`)}
function renderVolume(){if(!D)return;const k=el('trSet').value,t=title(k),b=el('volRows');clear(b);const rows=D.volume.filter(r=>r.dataset===t);
for(const r of rows)row(b,[r.label,nf(r.flows),pct(r.share_of_flows,2),r.packets==null?'—':nf(Math.round(r.packets)),r.share_of_packets==null?'—':pct(r.share_of_packets,2)]);
const atk=rows.filter(r=>r.label!=='Benign'),fl=atk.reduce((a,r)=>a+r.share_of_flows,0),pk=atk.every(r=>r.share_of_packets!=null)?atk.reduce((a,r)=>a+r.share_of_packets,0):null;
el('volReading').textContent=`In this file attack classes make up ${pct(fl,1)} of flows`+(pk==null?'.':` and ${pct(pk,1)} of packets, so attack flows carry ${pk/fl>1.05?'more':(pk/fl<0.95?'fewer':'about as many')} packets per flow as benign flows on average.`)}

function bars(){if(!D)return;const k=el('reSet').value,m=el('reMetric').value,box=el('reBars');clear(box);
const f=v=>(m==='roc_auc'||m==='pr_auc')?v.toFixed(3):pct(v,m==='false_positive_rate'?2:1);
const wrap=document.createElement('div');wrap.className='stat';const h=document.createElement('h3');h.style.marginTop='0';h.textContent=`${title(k)}: ${IMETRIC[m]}`;wrap.append(h);
DETS.forEach((d,i)=>{const v=D.results[k].detectors[d][m];const lab=document.createElement('div');lab.className='barlabel';const a=document.createElement('span');a.textContent=d;const b=document.createElement('strong');b.textContent=f(v);lab.append(a,b);const bar=document.createElement('div');bar.className='bar'+(i===0?' rule':(i===2?' alt':''));const fill=document.createElement('div');fill.style.width=Math.max(0,Math.min(100,100*v))+'%';bar.append(fill);wrap.append(lab,bar)});
const w2=document.createElement('div');w2.className='stat';const h2=document.createElement('h3');h2.style.marginTop='0';h2.textContent='Flows in this test file';const p=document.createElement('p');const r0=D.results[k];p.textContent=`${nf(r0.flows)} flows: ${nf(r0.flows-r0.attack_flows)} benign and ${nf(r0.attack_flows)} attacks (${pct(r0.attack_flows/r0.flows,1)}).`;w2.append(h2,p);box.append(wrap,w2);el('reMetricNote').textContent=IEXPL[m]}
function renderResults(){show('reStatus','reBody',!!D);if(!D)return;const k=el('reSet').value;bars();
const tb=el('reTable');clear(tb);for(const d of DETS){const r=D.results[k].detectors[d];row(tb,[d,nf(r.true_positives),nf(r.false_negatives),nf(r.false_positives),nf(r.true_negatives),pct(r.precision),pct(r.recall),pct(r.f1),pct(r.accuracy),r.pr_auc.toFixed(3),r.roc_auc.toFixed(3),pct(r.false_positive_rate,2)])}
const mh=D.monday_heldout_false_alarm_rate;el('reHeld').textContent='False alarm rate on held-out Monday benign traffic (never used for training): '+DETS.map(d=>`${d} ${pct(mh[d],2)}`).join(', ')+'.';
const pt=D.per_attack_recall.filter(r=>r.dataset===title(k)),types=[...new Set(pt.map(r=>r.attack_type))];head(el('ptHead'),['Attack type','Flows',...DETS]);const pb=el('ptRows');clear(pb);
for(const t of types){const one=pt.filter(r=>r.attack_type===t);row(pb,[t,nf(one[0].flows),...DETS.map(d=>{const x=one.find(r=>r.detector===d);return `${pct(x.recall)} (${nf(x.detected)})`})])}
const ul=el('reReading');clear(ul);const add=t=>{const li=document.createElement('li');li.textContent=t;ul.append(li)};const R=D.results[k].detectors;
let best=DETS[0];for(const d of DETS)if(R[d].f1>R[best].f1)best=d;
add(`Highest F1-score on ${title(k)}: ${best} at ${pct(R[best].f1)} (precision ${pct(R[best].precision)}, recall ${pct(R[best].recall)}), which is a ${level(R[best].f1)} result.`);
for(const d of DETS){const missed=types.filter(t=>pt.find(r=>r.attack_type===t&&r.detector===d).recall<0.5);add(`${d}: ${pct(R[d].recall)} of attack flows caught with ${nf(R[d].false_positives)} false alarms`+(missed.length?`; it caught fewer than half of: ${missed.join(', ')}.`:'; it caught at least half of every attack type.'))}
const aucLow=DETS.filter(d=>R[d].roc_auc<0.5);if(aucLow.length)add(`ROC-AUC below 0.5 for ${aucLow.join(' and ')}: its score ranked attack flows as more normal than benign ones, so no threshold would fix it.`);
el('reRun').textContent=`Results written ${D.created} by ddos_analysis.py (${D.model_source}).`}

function renderAvail(){show('avStatus','avWrap',!!D);if(!D)return;const b=el('avRows');clear(b);
for(const k of keys())for(const d of DETS){const r=D.results[k].detectors[d];const tr=row(b,[title(k),d,pct(r.recall)+` (${nf(r.true_positives)})`,pct(r.false_positive_rate,2)+` (${nf(r.false_positives)})`,nf(r.false_negatives)]);tr.children[0].className='';tr.children[1].className=''}}

function renderConclusion(){show('coStatus','coBody',!!D);if(!D)return;const ul=el('coList');clear(ul);const add=t=>{const li=document.createElement('li');li.textContent=t;ul.append(li)};
for(const k of keys()){const R=D.results[k].detectors;let best=DETS[0];for(const d of DETS)if(R[d].f1>R[best].f1)best=d;add(`${title(k)}: the best detector was the ${best} (F1-score ${pct(R[best].f1)}, ${level(R[best].f1)}), flagging ${pct(R[best].recall)} of attack flows and ${pct(R[best].false_positive_rate,2)} of benign flows.`)}
const bestOf=k=>{const R=D.results[k].detectors;let b=DETS[0];for(const d of DETS)if(R[d].f1>R[b].f1)b=d;return R[b]};
const ok=keys().every(k=>{const r=bestOf(k);return r.f1>=0.7&&r.recall>=0.5&&r.false_positive_rate<=0.05});
add(ok?'Answer to the research question: yes, for these attacks. In both files at least one detector that never saw an attack flagged most attack flows (recall above 50%) with an F1-score of at least 70% and a false positive rate of 5% or less. That supports using such methods as an early warning for availability problems.':'Answer to the research question: partly. In at least one file no detector combined an F1-score of at least 70%, a recall above 50% and a false positive rate of 5% or less, so learning from normal traffic alone is useful as one signal and not as a complete defense.');
const mh=D.monday_heldout_false_alarm_rate;
add('Benign traffic from other days is flagged at different rates than held-out Monday traffic: '+DETS.map(d=>`${d} ${pct(mh[d],2)} on Monday against ${keys().map(k=>pct(D.results[k].detectors[d].false_positive_rate,2)).join(' and ')} on ${keys().map(k=>title(k)).join(' and ')}`).join('; ')+'. False alarms matter for availability because they block real users.');
const m=D.monday_heldout_false_alarm_rate;el('liBenign').textContent=`held-out Monday benign flows were flagged at ${DETS.map(d=>`${pct(m[d],2)} (${d})`).join(', ')}`}

function initSelects(){for(const id of ['trSet','reSet']){const s=el(id);clear(s);for(const k of keys()){const o=document.createElement('option');o.value=k;o.textContent=title(k);s.append(o)}}}
async function boot(){try{const r=await fetch(DATA,{cache:'no-store'});if(!r.ok)throw new Error('no data');D=await r.json()}catch(_){D=null}
if(D)initSelects();renderDataset();renderMethod();renderTraffic();renderVolume();renderResults();renderAvail();renderConclusion();
if(D){fig('fClass','fig_ddos_class_distribution.png');fig('fBox','fig_ddos_volume_boxplots.png');fig('fSep','fig_ddos_feature_separation.png');fig('fShare','fig_ddos_attack_share_by_row.png');fig('fType','fig_ddos_per_type_recall.png');fig('fConf','fig_ddos_confusion_matrices.png');fig('fRoc','fig_ddos_roc_curves.png')}
/* film: shown only when the video file really exists on this site */
try{const h=await fetch(MOVIE,{method:'HEAD',cache:'no-store'});if(h.ok&&(h.headers.get('content-type')||'').startsWith('video/')){const v=el('filmVideo');const s=document.createElement('source');s.src=MOVIE;s.type='video/mp4';v.append(s);try{const c=await fetch(CAPTIONS,{method:'HEAD',cache:'no-store'});if(c.ok&&(c.headers.get('content-type')||'').includes('text/vtt')){const t=document.createElement('track');t.kind='captions';t.src=CAPTIONS;t.srclang='en';t.label='English';t.default=true;v.append(t)}}catch(_){}el('film').hidden=false;el('navFilm').hidden=false}}catch(_){}
if(window.COLAB_URL){el('colabLink').href=window.COLAB_URL;el('colab').hidden=false;el('navColab').hidden=false}}
el('trSet').addEventListener('change',()=>{renderTraffic();renderVolume()});el('trStat').addEventListener('change',renderTraffic);
el('reSet').addEventListener('change',renderResults);el('reMetric').addEventListener('change',bars);
boot();})();
