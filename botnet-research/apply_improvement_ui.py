"""
apply_improvement_ui.py - adds the "Research Improvement" section to the Nexus Hybrid research page
and the /api/improvement endpoint to the Python demo backend.

Run from the PROJECT ROOT (the folder that contains package.json):
    python botnet-research\apply_improvement_ui.py        (any Python 3 works; no packages needed)

Safe by design: it makes .backup copies first, checks every edit point, and writes NOTHING unless
every edit point is found. Running it twice does nothing the second time.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path.cwd()
PAGE = ROOT / "public" / "kaggle-analysis.html"
API = ROOT / "botnet-research" / "demo_api.py"

# ------------------------------------------------------------------ new page section (HTML)
SECTION_HTML = r"""<section id="improve" class="card section"><h2>Research Improvement — Baseline vs. Optimized Botnet Detection</h2>
<p class="muted">Assignment extension: does a proposed improvement produce a measurable benefit? Every number, table and chart in this section was measured by <code>improvement_experiment.py</code> on the real CIC-IDS2017 flows and is loaded from its saved results.</p>
<div id="impStatus"></div>
<div id="impBody" hidden>
<h3>1. The limitation being addressed</h3>
<p>In the first experiment both models detected very little botnet traffic. Two weaknesses can be tested without changing the models: they see many overlapping flow features, and their alarm threshold was fixed in advance (set to flag about 1% of benign training flows) with no feedback about how real botnet flows score.</p>
<h3>2. The proposed improvement</h3>
<div class="note"><strong>Research question:</strong> Can feature selection and anomaly-threshold optimization improve botnet detection compared with the existing Isolation Forest and One-Class SVM baselines?</div>
<ul><li><strong>Feature selection, using training data only.</strong> Remove features that are almost constant, and features whose correlation with an already kept feature is at least <span id="impCorr">—</span>. Outcome: <span id="impFeat">—</span>.</li><li><strong>Threshold optimization, using validation data only.</strong> Choose the anomaly-score cut-off that gives the best F1-score on a separate validation set, instead of the default cut-off.</li></ul>
<h3>3. Why it might help</h3>
<p>Redundant features can dominate how a model measures distance or splits the data, and they add computation. A cut-off tuned on labeled validation flows can move the alarm line to where botnet flows actually score. Neither change alters what the models learn from benign training data.</p>
<h3>4. Experimental methodology</h3>
<ol class="steps">
<li><strong>Same training as the baselines.</strong> The same benign Monday flows, seed and One-Class SVM sample. <span id="impRepro">—</span></li>
<li><strong>Validation and test parts.</strong> The Botnet-Friday flows were split into a <span id="impSplit">—</span>, using blocks of <span id="impBlock">—</span> consecutive flows so neighboring flows never sit on both sides.</li>
<li><strong>No test-set tuning.</strong> Features were selected from training data, thresholds were chosen on the validation part, and the test part was used only for the numbers reported below.</li>
<li><strong>Configurations.</strong> Baseline, feature selection only, validated threshold only, and both together (the proposed improvement). One exploratory variant picks features using validation labels and is reported separately.</li>
<li><strong>Evidence of real change.</strong> A paired bootstrap (<span id="impBoot">—</span> resamples of the test part) gives a 95% interval for each change in F1-score and recall.</li></ol>
<div class="tablewrap"><table><thead><tr><th>Configuration</th><th class="num">Features</th><th class="num">Alarm threshold</th><th class="num">F1 on the validation part</th></tr></thead><tbody id="impConfigBody"></tbody></table></div>
<h3>5. Baseline versus improved</h3>
<div class="controls"><label for="impSet">Test set</label><select class="control" id="impSet"><option value="friday_test">Friday test part (natural class balance)</option><option value="friday_test_balanced">Friday test part (balanced sample)</option></select><label for="impMetric">Compare metric</label><select class="control" id="impMetric"><option value="f1">F1-score</option><option value="recall">Recall</option><option value="precision">Precision</option><option value="pr_auc">PR-AUC</option><option value="roc_auc">ROC-AUC</option><option value="false_positive_rate">False positive rate</option><option value="accuracy">Accuracy</option></select></div>
<div id="impBars" class="grid"></div>
<p id="impMetricNote" class="muted"></p>
<div class="tablewrap"><table><thead><tr><th>Configuration</th><th class="num">Features</th><th class="num">Precision</th><th class="num">Recall</th><th class="num">F1</th><th class="num">PR-AUC</th><th class="num">ROC-AUC</th><th class="num">False positives</th><th class="num">False negatives</th><th class="num">False positive rate</th><th class="num">Held-out Monday benign flagged</th></tr></thead><tbody id="impTable"></tbody></table></div>
<p id="impSetNote" class="muted" style="font-size:13px"></p>
<h3>6. Performance charts</h3>
<div class="figs"><figure><img id="figImpMetrics" alt="Baseline versus improved precision, recall, F1-score and PR-AUC for both models" loading="lazy"><figcaption>Baseline versus improved: precision, recall, F1-score and PR-AUC on the Friday test part.</figcaption></figure><figure><img id="figImpPr" alt="Precision-recall curves for baseline and improved models" loading="lazy"><figcaption>Precision-recall curves. Dots mark the operating points actually used.</figcaption></figure><figure><img id="figImpThreshold" alt="F1-score on the validation part for each candidate threshold" loading="lazy"><figcaption>Threshold search on the validation part only: the red line is the chosen cut-off.</figcaption></figure><figure><img id="figImpCost" alt="Feature count, training time and prediction time for baseline and improved models" loading="lazy"><figcaption>Computational cost: features used, training plus selection time, and prediction time.</figcaption></figure></div>
<h3>7. Is the change real? Computational cost</h3>
<div class="tablewrap"><table><thead><tr><th>Change versus the baseline</th><th class="num">Change in F1-score (95% interval)</th><th class="num">Change in recall (95% interval)</th><th class="num">Reading</th></tr></thead><tbody id="impBootBody"></tbody></table></div>
<p class="muted" style="font-size:13px">An interval that excludes zero means the change is unlikely to be sampling noise in the test part. It says nothing about whether a small change matters in practice.</p>
<div class="tablewrap"><table><thead><tr><th>Configuration</th><th class="num">Features</th><th class="num">Training time</th><th class="num">Selection time</th><th class="num">Threshold search time</th><th class="num">Prediction time (test part)</th></tr></thead><tbody id="impCostBody"></tbody></table></div>
<h3>8. Discussion: was the hypothesis supported?</h3>
<p id="impVerdict" class="note"></p>
<ul id="impDiscussion"></ul>
<h3>9. Remaining limitations</h3>
<ul>
<li><strong>Related validation and test traffic.</strong> Both parts come from the same Friday capture, so the tuned threshold is tested on closely related traffic. It may not carry over to other days or other botnets.</li>
<li><strong>Labels are used for tuning.</strong> The threshold search needs labeled botnet flows from the validation part, so the improved models are no longer purely label-free.</li>
<li><strong>Rare attacks.</strong> Botnet flows are about <span id="impPrev">—</span> of the Friday flows, which keeps precision low for any detector that finds a useful share of them.</li>
<li><strong>Single runs.</strong> Each configuration was trained once with one seed and one One-Class SVM sample. The intervals reflect test-sample variation, not variation between random seeds or training samples, and timings are single measurements.</li>
<li><strong>Exploratory variant.</strong> The label-assisted feature choice uses validation labels, so it is not comparable with the label-free feature selection.</li>
<li><strong>Scope.</strong> Only the two existing models and one botnet family were tested. No deep learning or hybrid method was tried.</li></ul>
</div></section>

"""

# ------------------------------------------------------------------ new page logic (JavaScript)
SECTION_JS = r"""/* ---- research improvement section ---- */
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
"""

# ------------------------------------------------------------------ backend additions
API_FIG_OLD = '"roc_curves": "fig_roc_curves.png"}'
API_FIG_NEW = ('"roc_curves": "fig_roc_curves.png",\n'
               '           "improvement_metrics": "fig_improvement_metrics.png",\n'
               '           "improvement_pr_curves": "fig_improvement_pr_curves.png",\n'
               '           "improvement_threshold": "fig_improvement_threshold.png",\n'
               '           "improvement_cost": "fig_improvement_cost.png"}')
API_FUNC_OLD = 'def eda_json():'
API_FUNC_NEW = ('def improvement_json():\n'
                '    p = bc.OUT_DIR / "improvement_results.json"\n'
                '    if not p.exists():\n'
                '        return None\n'
                '    return json.loads(p.read_text(encoding="utf-8"))\n'
                '\n'
                '\n'
                'def eda_json():')
API_ROUTE_OLD = '        if path == "/api/results":'
API_ROUTE_NEW = ('        if path == "/api/improvement":\n'
                 '            data = improvement_json()\n'
                 '            return (200, data) if data else (404, {"error": "improvement_results.json not found. Run improvement_experiment.py."})\n'
                 '        if path == "/api/results":')


def load(path):
    raw = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in raw
    return raw.replace("\r\n", "\n"), crlf


def save(path, text, crlf):
    if crlf:
        text = text.replace("\n", "\r\n")
    path.write_bytes(text.encode("utf-8"))


def count(text, needle):
    return text.count(needle)


def main():
    for p in (PAGE, API):
        if not p.exists():
            print(f"Cannot find {p}\nRun this from the project root (the folder that contains package.json).")
            return 1
    page, page_crlf = load(PAGE)
    api, api_crlf = load(API)
    plan = []
    problems = []

    if 'id="improve"' in page:
        print("Page: the improvement section is already there. Skipping the page.")
    else:
        edits = [('<a href="#results">Results</a>', '<a href="#results">Results</a><a href="#improve">Improvement</a>'),
                 ('<section id="live" class="card section">', SECTION_HTML + '<section id="live" class="card section">'),
                 ('connect();})();', SECTION_JS + 'connect();loadImprove();})();')]
        for old, _ in edits:
            n = count(page, old)
            if n != 1:
                problems.append(f"Page edit point found {n} times (expected 1): {old[:60]!r}")
        plan.append(("page", edits))

    if "/api/improvement" in api:
        print("Backend: /api/improvement is already there. Skipping the backend.")
    else:
        edits = [(API_FIG_OLD, API_FIG_NEW), (API_FUNC_OLD, API_FUNC_NEW), (API_ROUTE_OLD, API_ROUTE_NEW)]
        for old, _ in edits:
            n = count(api, old)
            if n != 1:
                problems.append(f"demo_api.py edit point found {n} times (expected 1): {old[:60]!r}")
        plan.append(("api", edits))

    if problems:
        print("NOTHING WAS CHANGED. Problems:")
        for p in problems:
            print("  -", p)
        print("Send me this message and I will adapt the patch to your file.")
        return 2
    if not plan:
        print("Nothing to do.")
        return 0

    for kind, edits in plan:
        path, text, crlf = (PAGE, page, page_crlf) if kind == "page" else (API, api, api_crlf)
        backup = path.with_name(path.name + ".backup")
        if not backup.exists():
            shutil.copy2(path, backup)
        for old, new in edits:
            text = text.replace(old, new, 1)
        save(path, text, crlf)
        print(f"Updated {path.relative_to(ROOT)} (backup: {backup.name})")
    print("Done. Restart python demo_api.py, then reload the page with Ctrl+F5.")
    return 0


if __name__ == "__main__":
    sys.exit(main())