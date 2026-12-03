(()=>{'use strict';
const API='http://127.0.0.1:5050';
const STATIC_BASE='/research-data/botnet/';
const LOCAL=['localhost','127.0.0.1'].includes(location.hostname);
let liveOk=LOCAL,replay=null,replayMode=false;
async function staticJSON(name){const r=await fetch(STATIC_BASE+name,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
async function loadReplay(){if(!replay)replay=await staticJSON('replay.json');return replay}
async function staticRoute(p){
 if(p==='/api/health')return staticJSON('health.json');
 if(p==='/api/results')return staticJSON('results.json');
 if(p==='/api/eda')return staticJSON('eda.json');
 if(p==='/api/improvement')return staticJSON('improvement.json');
 const u=new URL(p,'http://x');const rp=await loadReplay();
 if(u.pathname==='/api/record'){const kind=u.searchParams.get('kind');const pool=kind==='botnet'?rp.filter(x=>x.record.true_label==='Bot'):kind==='benign'?rp.filter(x=>x.record.true_label!=='Bot'):rp;if(!pool.length)throw new Error('No saved records');return pool[Math.floor(Math.random()*pool.length)].record}
 if(u.pathname==='/api/predict'){const id=u.searchParams.get('record_id');const hit=rp.find(x=>x.record.record_id===id);if(!hit)throw new Error('Record not in saved set');return hit.prediction}
 throw new Error('Unknown route')}
const el=id=>document.getElementById(id);
const MODELS=['Isolation Forest','One-Class SVM'];
const nf=n=>typeof n==='number'?n.toLocaleString('en-US'):'—';
const pct=(x,d=1)=>typeof x==='number'?(100*x).toFixed(d)+'%':'—';
const val=v=>v==null?'—':(Math.abs(v)>=1000?Math.round(v).toLocaleString('en-US'):String(+Number(v).toPrecision(4)));
const secs=s=>typeof s==='number'?s.toFixed(1)+' s':'—';
let results=null,eda=null,connected=false,current=null;
const HELP='<strong>Not available yet.</strong> The Python server is not running, or the experiment has not been run. In PowerShell, from the project folder:<pre>cd botnet-research\n.\\.venv\\Scripts\\Activate.ps1\npython demo_api.py</pre>Then click Reconnect in the live demonstration section, or reload this page.';
async function getJSON(p){
 if(liveOk){try{const r=await fetch(API+p,{cache:'no-store'});let d={};try{d=await r.json()}catch(_){}if(!r.ok)throw new Error(d.error||('HTTP '+r.status));replayMode=false;return d}
  catch(e){if(!(e instanceof TypeError))throw e}}
 replayMode=true;return staticRoute(p)}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild)}
function row(tbody,cells,numFrom=1){const tr=document.createElement('tr');cells.forEach((c,i)=>{const td=document.createElement('td');if(i>=numFrom)td.className='num';td.textContent=c;tr.append(td)});tbody.append(tr)}
function showHelp(statusId,bodyId){const s=el(statusId);s.className='note';s.innerHTML=HELP;if(bodyId)el(bodyId).hidden=true}
function showBody(statusId,bodyId){const s=el(statusId);s.className='';clear(s);el(bodyId).hidden=false}
function setFig(id,name){const img=el(id);const src=(liveOk&&!replayMode)?API+'/api/figure?name='+name:STATIC_BASE+'fig_'+name+'.png';if(img.getAttribute('src')===src)return;img.onerror=()=>{img.removeAttribute('src');img.alt='Figure unavailable'};img.src=src}
const EXPL={f1:'F1-score balances precision and recall. It summarizes how well a model finds botnet-labeled flows while limiting false alarms.',recall:'Recall is the percentage of botnet-labeled flows flagged as anomalous. Higher recall means less missed botnet activity.',precision:'Precision is the percentage of anomaly alerts that were really botnet-labeled flows. Higher precision means fewer false alarms.',accuracy:'Accuracy is the percentage of all flows classified correctly. It can be misleading when botnet flows are rare.',roc_auc:'ROC-AUC measures how well the anomaly score ranks botnet flows above benign flows, independent of the alarm threshold. 0.5 is no better than chance.'};

function renderDataset(){const tb=el('datasetCounts');clear(tb);if(!eda){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=4;td.className='muted';td.textContent='Unavailable until the Python server is running.';tr.append(td);tb.append(tr);return}
for(const r of eda.class_distribution){const tr=document.createElement('tr');[r.file,r.label,nf(r.records),r.percent_of_file.toFixed(3)+'%'].forEach((c,i)=>{const td=document.createElement('td');if(i>=2)td.className='num';td.textContent=c;tr.append(td)});tb.append(tr)}}

function renderEda(){if(!eda){showHelp('edaStatus','edaBody');return}showBody('edaStatus','edaBody');
const q=el('qualityBody');clear(q);for(const r of eda.data_quality)row(q,[r.file,nf(r.rows),nf(r.missing_values),nf(r.infinite_values),nf(r.duplicate_rows_including_label),nf(r.constant_feature_columns)]);
const miss=eda.data_quality.reduce((a,r)=>a+r.missing_values,0),inf=eda.data_quality.reduce((a,r)=>a+r.infinite_values,0);
el('qualityNote').textContent=`Across both files: ${nf(miss)} missing values and ${nf(inf)} infinite values. Duplicates are counted over whole rows including the label. Feature pairs with correlation of 0.95 or higher (Botnet-Friday): ${nf(eda.high_correlation_pair_count)}, so many features carry overlapping information.`;
const f=el('featureBody');clear(f);for(const r of eda.top_features)row(f,[r.feature,val(r.benign_median),val(r.bot_median),r.separation==null?'—':r.separation.toFixed(3)]);
const t=eda.top_features[0];el('edaReading').textContent=t?`The most separating feature is “${t.feature}” (separation ${t.separation.toFixed(3)}). No single feature separates the two classes perfectly, so detection needs several features together.`:'';
setFig('figClass','class_distribution');setFig('figFeatures','feature_distributions');setFig('figCorr','correlation_heatmap')}

function renderPrep(){if(!results){showHelp('prepStatus','prepBody');return}showBody('prepStatus','prepBody');const r=results;
el('pTrain').textContent=nf(r.monday_train_pool);el('pHeld').textContent=nf(r.monday_heldout);
const miss=eda?eda.data_quality.reduce((a,x)=>a+x.missing_values,0):null,inf=eda?eda.data_quality.reduce((a,x)=>a+x.infinite_values,0):null;
el('pMissing').textContent=miss==null?'(see data exploration)':nf(miss);el('pInf').textContent=inf==null?'(see data exploration)':nf(inf);
el('pRaw').textContent=nf(r.features_raw);el('pRemoved').textContent=nf(r.features_removed.length);el('pUsed').textContent=nf(r.features_used);
el('pOverlap').textContent=nf(r.friday_flows_identical_to_training_flows);el('pRemovedList').textContent=r.features_removed.length?r.features_removed.join(', '):'None';}

function renderModels(){if(!results)return;const r=results,a=r.isolation_forest_params,b=r.one_class_svm_params;
el('ifParams').textContent=`${a.n_estimators} trees, max_samples ${a.max_samples}, contamination ${a.contamination}, seed ${a.random_state}`;
el('svmParams').textContent=`${b.kernel} kernel, gamma “${b.gamma}”, nu ${b.nu}`;
el('ifTrain').textContent=nf(r.isolation_forest_train_samples);el('svmTrain').textContent=nf(r.one_class_svm_train_samples);
el('ifTime').textContent=secs(r.fit_seconds['Isolation Forest']);el('svmTime').textContent=secs(r.fit_seconds['One-Class SVM']);el('svmSV').textContent=nf(r.one_class_svm_support_vectors);
el('limSample').textContent=nf(r.one_class_svm_train_samples);el('limShare').textContent=pct(r.friday_bot/r.friday_total,2)+' (about '+nf(r.friday_bot)+' of '+nf(r.friday_total)+' flows)'}

function drawResults(){if(!results){showHelp('resultsStatus','resultsBody');return}showBody('resultsStatus','resultsBody');
const set=el('testSetSelect').value,key=el('metricSelect').value,rs=results.results[set],r=results;setFig('figConfusion','confusion_matrices');setFig('figMetrics','metrics_comparison');setFig('figRoc','roc_curves');
el('metricExplanation').textContent=EXPL[key];
el('trainingCount').textContent=nf(r.isolation_forest_train_samples);el('svmCount').textContent=nf(r.one_class_svm_train_samples);
const any=rs[MODELS[0]];el('benignCount').textContent=nf(any.benign);el('attackCount').textContent=nf(any.bot);
MODELS.forEach((name,i)=>{const m=rs[name],s=String(i+1),v=m[key];el('metricName'+s).textContent=el('metricSelect').selectedOptions[0].textContent;
el('metricValue'+s).textContent=key==='roc_auc'?v.toFixed(3):pct(v);el('metricBar'+s).style.width=Math.max(0,Math.min(100,100*v))+'%';
el('errors'+s).textContent=`Caught ${nf(m.true_positives)} of ${nf(m.bot)} botnet flows · ${nf(m.false_positives)} false alarms · ${nf(m.false_negatives)} missed`});
const tb=el('resultTable');clear(tb);for(const name of MODELS){const m=rs[name];row(tb,[name,nf(m.true_positives),nf(m.false_negatives),nf(m.false_positives),nf(m.true_negatives),pct(m.precision),pct(m.recall),pct(m.f1),pct(m.accuracy),m.roc_auc.toFixed(3)])}
el('baselineNote').textContent=`If a detector simply called every flow “benign”, it would be ${pct(any.benign/any.samples,2)} accurate on this test set. Judge the models by recall, precision and the counts above, not by accuracy alone.`;
const mh=r.results.monday_heldout_benign;el('mondayNote').textContent=`On held-out Monday benign traffic that was never used for training, Isolation Forest flagged ${nf(mh[MODELS[0]].false_positives)} of ${nf(mh[MODELS[0]].samples)} flows (${pct(mh[MODELS[0]].false_positive_rate,2)}) and One-Class SVM flagged ${nf(mh[MODELS[1]].false_positives)} (${pct(mh[MODELS[1]].false_positive_rate,2)}).`;
el('runInfo').textContent=`Run details: random seed ${r.seed}; scikit-learn ${r.versions.sklearn}, Python ${r.versions.python}; prediction time ${r.predict_seconds_all_flows[MODELS[0]].toFixed(1)} s (Isolation Forest) and ${r.predict_seconds_all_flows[MODELS[1]].toFixed(1)} s (One-Class SVM) for ${nf(r.predicted_flows)} flows.`}

function renderInterp(){if(!results)return;const f=results.results.friday_full,box=el('measuredBox'),ul=el('measuredList');clear(ul);
const add=t=>{const li=document.createElement('li');li.textContent=t;ul.append(li)};
for(const n of MODELS){const m=f[n],alerts=m.true_positives+m.false_positives;
add(`${n}: caught ${nf(m.true_positives)} of ${nf(m.bot)} botnet flows (recall ${pct(m.recall)}) and raised ${nf(alerts)} alerts in total. `+(alerts===0?'It raised no alerts.':(m.true_positives===0?'Every alert was a false alarm.':`${pct(m.precision)} of its alerts were genuine botnet flows, about ${(m.false_positives/m.true_positives).toFixed(0)} false alarms for each botnet flow caught.`))+` ${nf(m.false_negatives)} botnet flows went unnoticed.`)}
const a=f[MODELS[0]].roc_auc,b=f[MODELS[1]].roc_auc;
add(`Threshold-free ranking quality (ROC-AUC): Isolation Forest ${a.toFixed(3)}, One-Class SVM ${b.toFixed(3)}. A value of 0.5 is chance`+((a<.5||b<.5)?'; a value below 0.5 means that model, on average, scored botnet flows as more normal than benign ones.':'.'));
box.hidden=false}

function renderConclusion(){if(!results){showHelp('conclusionStatus','conclusionBody');return}showBody('conclusionStatus','conclusionBody');
const f=results.results.friday_full,a=f[MODELS[0]],b=f[MODELS[1]];
el('conclusionLive').textContent=`On the full Botnet-Friday test set (${nf(a.samples)} flows, ${nf(a.bot)} of them botnet), Isolation Forest caught ${nf(a.true_positives)} botnet flows with ${nf(a.false_positives)} false alarms, and One-Class SVM caught ${nf(b.true_positives)} with ${nf(b.false_positives)} false alarms. Both models were trained only on benign Monday traffic.`;
const both=a.true_positives>0&&b.true_positives>0;
el('conclusionHypothesis').textContent=`Hypothesis check: the hypothesis that both methods detect at least some botnet traffic was ${both?'met':'not met'} in this experiment`+(both?'.':` (${a.true_positives===0?'Isolation Forest':'One-Class SVM'} detected none).`)+' These results describe this dataset and split, not guaranteed performance on a live network.';
const better=k=>a[k]===b[k]?'neither (tie)':(a[k]>b[k]?'Isolation Forest':'One-Class SVM');
const weak=a.f1<.5&&b.f1<.5;
el('conclusionCompare').textContent=`Comparison: the higher F1-score (${pct(a.f1)} versus ${pct(b.f1)}) belongs to ${better('f1')}; the higher recall (${pct(a.recall)} versus ${pct(b.recall)}) to ${better('recall')}; the higher ROC-AUC (${a.roc_auc.toFixed(3)} versus ${b.roc_auc.toFixed(3)}) to ${better('roc_auc')}.`+(weak?' Neither model reached an F1-score of 50%, so at this alarm setting neither would be enough on its own as a botnet alarm.':'')}

function renderAll(){renderDataset();renderEda();renderPrep();renderModels();drawResults();renderInterp();renderConclusion()}

/* ---- live demo ---- */
function demoButtons(on){['loadBot','loadBenign','loadRandom'].forEach(id=>el(id).disabled=!on)}
function demoDown(){el('demoStatus').innerHTML=HELP;demoButtons(false);el('runDetection').disabled=true}
async function loadRecord(kind){demoButtons(false);el('runDetection').disabled=true;el('demoResults').hidden=true;el('demoStatus').textContent='Loading a held-out flow…';
try{const d=await getJSON('/api/record?kind='+kind);current=d;renderRecord(d);el('runDetection').disabled=false;el('demoStatus').textContent='Flow loaded. Its known label is shown. Click “Run both models” to see each model’s prediction.'}
catch(e){if(e instanceof TypeError)demoDown();else el('demoStatus').textContent='The server could not load a record. Please try again.'}
finally{if(connected)demoButtons(true)}}
function renderRecord(d){el('recordBox').hidden=false;el('recId').textContent='('+d.record_id+')';const bot=d.true_label==='Bot';
el('actualLabel').textContent=bot?'Botnet (Bot)':'Benign';el('actualLabel').className=bot?'warn':'good';el('recSource').textContent='· '+d.source;
const tb=el('recFeatures');clear(tb);for(const f of d.features)row(tb,[f.name,val(f.value),val(f.reference_benign_median),val(f.reference_bot_median)]);
el('recMore').textContent=`Showing the ${d.features.length} most informative of ${d.feature_count_total} features. Both models receive every feature except the ones that were constant in training (removed during preprocessing).`}
const VERDICT={true_negative:['good','Correct: a benign flow, left alone.'],true_positive:['good','Correct: a botnet flow, caught.'],false_positive:['bad','Wrong: a false alarm. This benign flow was flagged.'],false_negative:['bad','Wrong: a missed botnet flow. It was treated as normal.']};
async function runModels(){if(!current)return;const btn=el('runDetection');btn.disabled=true;el('demoResults').hidden=true;el('demoStatus').textContent='Running both trained models on this flow…';
try{const d=await getJSON('/api/predict?record_id='+encodeURIComponent(current.record_id));
for(const [name,p] of [['Isolation Forest','iso'],['One-Class SVM','svm']]){const m=d.models[name],v=VERDICT[m.outcome];
el(p+'Label').textContent=m.flagged_as_botnet?'Botnet (anomaly)':'Benign (normal)';el(p+'Label').className='value '+(m.flagged_as_botnet?'warn':'good');
const vv=el(p+'Verdict');vv.textContent='';const b=document.createElement('span');b.className='badge '+v[0];b.textContent=m.matches_true_label?'Matches known label':'Does not match known label';vv.append(b,' '+v[1]);
el(p+'Detail').textContent=`Anomaly score ${m.anomaly_score.toFixed(3)} (flagged when above 0) · computed in ${m.predict_milliseconds.toFixed(1)} ms`}
el('demoInterpretation').textContent=(d.models_agree?'Both models gave the same prediction. ':'The two models disagreed on this flow. ')+(d.both_correct?'Both were correct.':(MODELS.some(n=>d.models[n].matches_true_label)?'Only one of them was correct.':'Neither was correct.'))+' To compare more cases, pick another flow above.';
el('demoResults').hidden=false;el('demoStatus').textContent=''+(replayMode?'Done: this is a replay of predictions the saved models made on the held-out flow ':'Done: both predictions were computed by the saved Python models for ')+d.record_id+'.'}
catch(e){if(e instanceof TypeError)demoDown();else el('demoStatus').textContent='The prediction could not be completed. Please try again.'}
finally{btn.disabled=false}}

async function connect(){el('demoStatus').className='note';el('demoStatus').textContent='Connecting to the Python server…';demoButtons(false);el('runDetection').disabled=true;
const [h,r,e]=await Promise.allSettled([getJSON('/api/health'),getJSON('/api/results'),getJSON('/api/eda')]);
connected=h.status==='fulfilled';results=r.status==='fulfilled'?r.value:null;eda=e.status==='fulfilled'?e.value:null;renderAll();
if(connected){const hv=h.value;demoButtons(true);if(current)el('runDetection').disabled=false;el('demoStatus').textContent=`Connected. ${nf(hv.friday_bot_records)} botnet flows and ${nf(hv.friday_records-hv.friday_bot_records)} benign flows from Botnet-Friday are available, plus ${nf(hv.monday_heldout_records)} held-out Monday benign flows. Pick a flow to begin.`}else demoDown()}
el('metricSelect').addEventListener('change',drawResults);el('testSetSelect').addEventListener('change',drawResults);
el('loadBot').addEventListener('click',()=>loadRecord('botnet'));el('loadBenign').addEventListener('click',()=>loadRecord('benign'));el('loadRandom').addEventListener('click',()=>loadRecord('random'));
el('runDetection').addEventListener('click',runModels);el('reconnect').addEventListener('click',connect);
/* ---- research improvement section ---- */
let imp=null;
const IVARS=['baseline','feature_selection_only','threshold_only','improved','label_assisted_exploratory'];
const IVL={baseline:'Baseline',feature_selection_only:'Feature selection only',threshold_only:'Validated threshold only',improved:'Improved: selection + threshold',label_assisted_exploratory:'Exploratory: label-assisted features + threshold'};
const IMETRIC_NOTE=Object.assign({pr_auc:'PR-AUC (average precision) summarizes the precision-recall trade-off over every threshold. When botnet flows are rare, a no-skill detector scores about the share of botnet flows.',false_positive_rate:'False positive rate is the share of benign flows flagged as botnet. Lower is better.'},EXPL);
const sg=(x,d=3)=>(x>=0?'+':'-')+Math.abs(x).toFixed(d);
const ci=(m,k)=>`${sg(m[k+'_mean'])} [${sg(m[k+'_ci95'][0])}, ${sg(m[k+'_ci95'][1])}]`;
const verdict=c=>c.delta_f1_ci95[0]>0?'improved':(c.delta_f1_ci95[1]<0?'worse':'no clear change');
const dur=s=>typeof s==='number'?s.toFixed(2)+' s':'—';
const impFmt=(k,v)=>(k==='roc_auc'||k==='pr_auc')?v.toFixed(3):pct(v,k==='false_positive_rate'?2:1);
const small=c=>Math.abs(c.delta_f1_mean)<0.02?' (a very small effect)':'';
const delta=(a,b)=>{const x=100*(b-a)/a;return (x>=0?'+':'')+x.toFixed(0)+'%'};

function drawImpBars(){if(!imp)return;const set=el('impSet').value,key=el('impMetric').value,box=el('impBars');clear(box);
for(const m of MODELS){const col=document.createElement('div');col.className='stat';const h=document.createElement('h3');h.textContent=m;col.append(h);
for(const v of IVARS){const val=imp.runs[m][v][set][key];const line=document.createElement('div');line.className='barline';
const lab=document.createElement('div');lab.className='barlabel';const s1=document.createElement('span');s1.textContent=IVL[v];const s2=document.createElement('strong');s2.textContent=impFmt(key,val);lab.append(s1,s2);
const tr=document.createElement('div');tr.className='track';const f=document.createElement('div');f.className='fill'+(m===MODELS[1]?' alt':'');f.style.width=Math.max(0,Math.min(100,100*val))+'%';tr.append(f);line.append(lab,tr);col.append(line)}
box.append(col)}
el('impMetricNote').textContent=IMETRIC_NOTE[key]}

function drawImpTable(){if(!imp)return;const set=el('impSet').value,tb=el('impTable');clear(tb);
for(const m of MODELS)for(const v of IVARS){const r=imp.runs[m][v],x=r[set];row(tb,[m+' — '+IVL[v],nf(r.n_features),pct(x.precision),pct(x.recall),pct(x.f1),x.pr_auc.toFixed(3),x.roc_auc.toFixed(3),nf(x.false_positives),nf(x.false_negatives),pct(x.false_positive_rate,2),pct(r.monday_heldout_fpr,2)])}
const b=imp.runs[MODELS[0]].baseline[set];el('impSetNote').textContent=`This test set has ${nf(b.benign)} benign and ${nf(b.bot)} botnet flows.`}

function renderImpDiscussion(){const R=imp.runs,B=imp.bootstrap_vs_baseline,ul=el('impDiscussion');clear(ul);
const add=t=>{const li=document.createElement('li');li.textContent=t;ul.append(li)};const better=[],other=[];
for(const m of MODELS){const rb=R[m].baseline,ri=R[m].improved,b=rb.friday_test,i=ri.friday_test,c=B[m].improved,fs=B[m].feature_selection_only,th=B[m].threshold_only,vd=verdict(c);(vd==='improved'?better:other).push(m);
add(`${m}: F1-score ${pct(b.f1)} to ${pct(i.f1)} (change ${sg(100*c.delta_f1_mean,1)} points, 95% interval ${sg(100*c.delta_f1_ci95[0],1)} to ${sg(100*c.delta_f1_ci95[1],1)}). The combined improvement ${vd==='improved'?'improved F1 beyond sampling noise'+small(c):(vd==='worse'?'made F1 worse beyond sampling noise':'showed no clear F1 change')}. Recall ${pct(b.recall)} to ${pct(i.recall)}, precision ${pct(b.precision)} to ${pct(i.precision)}, false alarms ${nf(b.false_positives)} to ${nf(i.false_positives)} (false positive rate ${pct(b.false_positive_rate,2)} to ${pct(i.false_positive_rate,2)}).`);
add(`${m}, which part helped: feature selection alone changed F1 by ${ci(fs,'delta_f1')} (${verdict(fs)}${verdict(fs)==='improved'?small(fs):''}); the validated threshold alone changed F1 by ${ci(th,'delta_f1')} (${verdict(th)}${verdict(th)==='improved'?small(th):''}).`);
add(`${m}, threshold-free measures: ROC-AUC ${b.roc_auc.toFixed(3)} to ${i.roc_auc.toFixed(3)} and PR-AUC ${b.pr_auc.toFixed(3)} to ${i.pr_auc.toFixed(3)}. These do not depend on the alarm threshold, so any change in them comes from feature selection alone.`);
add(`${m}, analyst workload: the baseline raised ${nf(b.true_positives+b.false_positives)} alerts on the test part, ${nf(b.true_positives)} of them genuine; the improved configuration raised ${nf(i.true_positives+i.false_positives)} alerts, ${nf(i.true_positives)} genuine`+(i.true_positives>0?` (about ${(i.false_positives/i.true_positives).toFixed(1)} false alarms for each botnet flow caught).`:'.'));
const t1=rb.fit_seconds+rb.selection_seconds,t2=ri.fit_seconds+ri.selection_seconds;
add(`${m}, computational cost: ${nf(rb.n_features)} to ${nf(ri.n_features)} features; training plus selection time ${dur(t1)} to ${dur(t2)} (${delta(t1,t2)}); prediction time on the test part ${dur(rb.predict_seconds_test)} to ${dur(ri.predict_seconds_test)} (${delta(rb.predict_seconds_test,ri.predict_seconds_test)}). These are single measurements, so small differences may be noise.`)}
add(`Exploratory label-assisted variant (features chosen with validation labels, so not label-free): F1-score ${MODELS.map(m=>m+' '+pct(R[m].label_assisted_exploratory.friday_test.f1)).join(', ')}. It is reported separately as an indication of what labeled data could add, not as the answer to the research question.`);
let best=MODELS[0];for(const m of MODELS)if(R[m].improved.friday_test.f1>R[best].improved.friday_test.f1)best=m;const bi=R[best].improved.friday_test;
el('impVerdict').textContent=`Hypothesis check: feature selection plus threshold optimization ${better.length===2?'improved F1 beyond sampling noise for both models':(better.length===1?'improved F1 beyond sampling noise for '+better[0]+' only':'did not improve F1 beyond sampling noise for either model')}`+(better.length&&other.length?`; for ${other.join(' and ')} it did not (see the tables above)`:'')+`. Even the best main configuration (${best}, improved) has precision ${pct(bi.precision)}, so about ${(100*(1-bi.precision)).toFixed(0)}% of its alerts are false alarms, and it finds ${pct(bi.recall)} of the botnet flows. These results describe this dataset and split, not guaranteed performance on a live network.`}

function renderImprove(){if(!imp){showHelp('impStatus','impBody');return}showBody('impStatus','impBody');
const P=imp.protocol,F=imp.feature_selection,R=imp.runs,B=imp.bootstrap_vs_baseline;
el('impCorr').textContent=F.corr_threshold;
el('impFeat').textContent=`${nf(P.features_after_constant_removal)} features reduced to ${nf(F.selected_unsupervised.length)}`;
el('impSplit').textContent=`validation part of ${nf(P.friday_validation.flows)} flows (${nf(P.friday_validation.bot)} botnet) and a test part of ${nf(P.friday_test.flows)} flows (${nf(P.friday_test.bot)} botnet)`;
el('impBlock').textContent=nf(P.block_size);el('impBoot').textContent=nf(imp.bootstrap_resamples);
const rm=imp.baseline_reproduction_mismatches||{},mm=MODELS.map(m=>rm[m]);
el('impRepro').textContent=mm.every(x=>typeof x==='number')?(mm.every(x=>x===0)?'The retrained baselines reproduce every earlier Friday prediction exactly (0 differences for both models).':`The retrained baselines differ from the earlier predictions in ${mm.join(' and ')} flows.`):'The baseline reproduction check was not available.';
el('impPrev').textContent=pct(P.friday_test.bot_share,2);
const cb=el('impConfigBody');clear(cb);for(const m of MODELS)for(const v of IVARS){const r=R[m][v];row(cb,[m+' — '+IVL[v],nf(r.n_features),r.threshold_tuned?r.threshold.toFixed(4):'default',pct(r.friday_validation.f1)])}
const bb=el('impBootBody');clear(bb);for(const m of MODELS)for(const v of IVARS.slice(1)){const c=B[m][v];row(bb,[m+' — '+IVL[v],ci(c,'delta_f1'),ci(c,'delta_recall'),verdict(c)])}
const kb=el('impCostBody');clear(kb);for(const m of MODELS)for(const v of IVARS){const r=R[m][v];row(kb,[m+' — '+IVL[v],nf(r.n_features),dur(r.fit_seconds),dur(r.selection_seconds),dur(r.tuning_seconds),dur(r.predict_seconds_test)])}
setFig('figImpMetrics','improvement_metrics');setFig('figImpPr','improvement_pr_curves');setFig('figImpThreshold','improvement_threshold');setFig('figImpCost','improvement_cost');
drawImpBars();drawImpTable();renderImpDiscussion()}
async function loadImprove(){try{imp=await getJSON('/api/improvement')}catch(e){imp=null}renderImprove()}
el('impMetric').addEventListener('change',drawImpBars);el('impSet').addEventListener('change',()=>{drawImpBars();drawImpTable()});
el('reconnect').addEventListener('click',loadImprove);
connect();loadImprove();})();
