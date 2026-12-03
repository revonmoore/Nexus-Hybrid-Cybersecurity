(()=>{'use strict';
const BASE='/research-data/model-comparison/';
const el=id=>document.getElementById(id);
const pct=(x,d=1)=>typeof x==='number'?(100*x).toFixed(d)+'%':'—';
const f4=x=>typeof x==='number'?x.toFixed(3):'—';
const nf=n=>typeof n==='number'?n.toLocaleString('en-US'):'—';
const secs=s=>typeof s==='number'?(s<10?s.toFixed(1):Math.round(s))+' s':'—';
function td(tr,text,cls){const c=document.createElement('td');if(cls)c.className=cls;c.textContent=text;tr.append(c)}
function p(parent,text){const n=document.createElement('p');n.textContent=text;parent.append(n);return n}
function card(parent,label,value,sub){const d=document.createElement('div');d.className='card';const l=document.createElement('div');l.className='l';l.textContent=label;const v=document.createElement('div');v.className='v';v.textContent=value;d.append(l,v);if(sub){const s=document.createElement('div');s.className='muted';s.style.fontSize='12px';s.textContent=sub;d.append(s)}parent.append(d)}

async function main(){
 let d;
 try{const r=await fetch(BASE+'model_comparison.json',{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);d=await r.json()}
 catch(e){const s=el('status');s.innerHTML='<strong>Not available yet.</strong> The comparison has not been run. In PowerShell, from the project folder:<pre>cd botnet-research\n.\\.venv\\Scripts\\Activate.ps1\npython model_comparison.py</pre>';return}
 el('status').hidden=true;el('body').hidden=false;
 const M=d.models,best=M[0];
 const sup=M.filter(m=>m.family==='supervised classifier'),det=M.filter(m=>m.family!=='supervised classifier');
 const bestSup=sup[0],bestDet=det[0];
 const cards=el('cards');
 card(cards,'Best model (F1)',best.model,'F1 '+pct(best.f1)+', recall '+pct(best.recall));
 card(cards,'Models compared',String(M.length),sup.length+' supervised + '+det.length+' benign-only');
 card(cards,'Test flows',nf(d.test_rows),nf(d.test_bot)+' botnet flows');
 card(cards,'Best benign-only detector',bestDet?bestDet.model:'—',bestDet?'F1 '+pct(bestDet.f1):'');

 const meth=el('method');
 p(meth,`Data: ${d.dataset}. ${nf(d.rows)} flows, ${nf(d.bot_rows)} of them botnet (${pct(d.bot_rows/d.rows,2)}), with ${d.features} flow features.`);
 p(meth,`Split: blocks of ${nf(d.block_size)} consecutive flows go entirely to training (${nf(d.train_rows)} flows, ${nf(d.train_bot)} botnet) or testing (${nf(d.test_rows)} flows, ${nf(d.test_bot)} botnet), so nearly identical neighbouring flows never sit on both sides. The seed is ${d.seed}.`);
 p(meth,'Preprocessing (log scaling and standardisation) is fitted on training flows only. The ten supervised classifiers learn from labeled training flows. Isolation Forest and One-Class SVM learn only from benign training flows and never see a botnet flow. In this comparison they learn from the benign flows inside the Friday training blocks, so their numbers differ from the Botnet Detection module, where they learn from Monday traffic and are tested on Friday. All twelve are scored on the same test flows with their default decision rules.');

 const tb=el('tb');
 M.forEach((m,i)=>{const tr=document.createElement('tr');if(i===0)tr.className='best';if(m.family!=='supervised classifier')tr.classList.add('det');
  td(tr,m.model);td(tr,pct(m.accuracy),'num');td(tr,pct(m.precision),'num');td(tr,pct(m.recall),'num');td(tr,pct(m.f1),'num');
  td(tr,pct(m.f1_ci_low)+' to '+pct(m.f1_ci_high),'num');td(tr,f4(m.roc_auc),'num');td(tr,f4(m.pr_auc),'num');td(tr,pct(m.fpr,2),'num');
  td(tr,typeof m.generalization_gap_f1==='number'?(100*m.generalization_gap_f1).toFixed(1)+' pts':'—','num');td(tr,secs(m.fit_seconds),'num');tb.append(tr)});

 const rd=el('reading');
 p(rd,`Best result: ${best.model} reached an F1-score of ${pct(best.f1)} (95% range ${pct(best.f1_ci_low)} to ${pct(best.f1_ci_high)}), with precision ${pct(best.precision)} and recall ${pct(best.recall)}. It raised a false alarm on ${pct(best.fpr,2)} of benign test flows.`);
 const tie=M.filter(m=>m!==best&&m.f1_ci_high>=best.f1_ci_low&&m.f1>=best.f1-0.02);
 if(tie.length)p(rd,`The ranking at the top is not clear-cut: ${tie.map(m=>m.model).join(', ')} ${tie.length===1?'is':'are'} within the uncertainty of the best result, so the order among them should not be over-interpreted.`);
 if(bestDet&&bestSup){const diff=bestSup.f1-bestDet.f1;p(rd,`Supervised vs benign-only: the best supervised classifier (${bestSup.model}, F1 ${pct(bestSup.f1)}) ${diff>=0?'beats':'trails'} the best benign-only detector (${bestDet.model}, F1 ${pct(bestDet.f1)}) by ${(100*Math.abs(diff)).toFixed(1)} percentage points. This gap is expected, because the supervised models were shown botnet examples while the detectors were not.${bestDet.f1<0.5?' On this split the detectors found few of the botnet flows ('+pct(bestDet.recall)+' recall for the better one), so this test does not show that benign-only detection works for this botnet. Their value would be in settings with no labeled attacks, which this experiment does not demonstrate.':''}`)}
 const strong=M.filter(m=>m.family==='supervised classifier'&&m.f1>0.85);
 const loFp=[...strong].sort((a,b)=>a.fp-b.fp||b.f1-a.f1)[0],loFn=[...strong].sort((a,b)=>a.fn-b.fn||b.f1-a.f1)[0];
 if(loFp&&loFn&&loFp!==loFn)p(rd,`Different kinds of mistakes: among the strong models, ${loFp.model} raised ${nf(loFp.fp)} false alarms but missed ${nf(loFp.fn)} botnet flows, while ${loFn.model} missed only ${nf(loFn.fn)} but raised ${nf(loFn.fp)} false alarms. Which is better depends on whether missed attacks or false alarms cost more.`);
 const noisy=M.filter(m=>m.family==='supervised classifier'&&m.recall>=0.99&&m.precision<0.5);
 if(noisy.length)p(rd,`Catch everything, flag too much: ${noisy.map(m=>m.model+' (precision '+pct(m.precision)+')').join(', ')} found nearly every botnet flow but also flagged many benign flows. Their ROC-AUC values are high (${noisy.map(m=>f4(m.roc_auc)).join(', ')}), which means they rank flows well and a better alert threshold could improve them. No threshold was tuned in this test.`);
 const over=M.filter(m=>typeof m.generalization_gap_f1==='number'&&m.generalization_gap_f1>0.15);
 p(rd,over.length?`Overfitting check: ${over.map(m=>`${m.model} (gap ${(100*m.generalization_gap_f1).toFixed(1)} points)`).join('; ')} scored much higher on training flows than on test flows, which means they partly memorized the training data. The other models show smaller gaps.`:'Overfitting check: no model shows a training-to-test F1 gap above 15 percentage points.');
 const hiAcc=M.filter(m=>m.accuracy>0.95&&m.recall<0.5);
 if(hiAcc.length)p(rd,`Accuracy can mislead on rare attacks: ${hiAcc.map(m=>m.model).join(', ')} ${hiAcc.length===1?'has':'have'} accuracy above 95% but ${hiAcc.length===1?'finds':'find'} fewer than half of the botnet flows.`);
 const fast=[...M].sort((a,b)=>a.fit_seconds-b.fit_seconds)[0];
 p(rd,`Cost: the fastest to train was ${fast.model} (${secs(fast.fit_seconds)}); the slowest was ${[...M].sort((a,b)=>b.fit_seconds-a.fit_seconds)[0].model} (${secs([...M].sort((a,b)=>b.fit_seconds-a.fit_seconds)[0].fit_seconds)}).`);

 [['f1','fig_mc_metrics.png'],['f2','fig_mc_confusion_best.png'],['f3','fig_mc_roc.png'],['f4','fig_mc_pr.png'],['f5','fig_mc_train_test.png'],['f6','fig_mc_time.png']].forEach(([id,f])=>{const i=el(id);i.onerror=()=>{i.removeAttribute('src');i.alt='Figure unavailable'};i.src=BASE+f});

 const L=el('limits');
 ['One split, one dataset day. Results come from a single train/test split of one file (Botnet-Friday). The bootstrap range shows uncertainty in the test sample, not variation across different splits or days.',
  'Lab-generated traffic. The dataset authors produced the attacks in a controlled network, so real botnets may look different.',
  'Each flow is judged on its own. Behavior that only shows up across many flows or over time is outside what these models see.',
  'Default settings. No model was tuned heavily; tuning could change the ranking. Thresholds were not adjusted on the test flows.',
  'Different assumptions. Supervised classifiers need labeled attack examples. The benign-only detectors do not, so the two groups are compared for context, not as a perfectly fair contest.',
  'Cleaned dataset version. Counts differ from the raw files, and published analyses report labeling problems in CIC-IDS2017.'
 ].forEach(t=>{const li=document.createElement('li');li.textContent=t;L.append(li)});
 el('env').textContent=`Run on ${d.created} with Python ${d.versions.python}, scikit-learn ${d.versions['scikit-learn']}, NumPy ${d.versions.numpy} and pandas ${d.versions.pandas}. ${nf(d.bootstrap_resamples)} bootstrap resamples.`;
}
main();
})();
