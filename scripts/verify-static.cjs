const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const forbidden=/(supabase|figma)/i;const scan=['src','server','lab','database','package.json','vite.config.ts','index.html'];
function visit(p){const stat=fs.statSync(p);if(stat.isDirectory()){for(const item of fs.readdirSync(p))visit(path.join(p,item));return;}if(!/\.(tsx?|jsx?|cjs|json|sql|html|css)$/.test(p))return;const text=fs.readFileSync(p,'utf8');assert(!forbidden.test(text),`Removed provider reference remains in ${p}`);}
scan.forEach(x=>visit(path.join(root,x)));
const app=fs.readFileSync(path.join(root,'src/App.tsx'),'utf8');
for(const key of ['StarfieldBase','CANVAS_PALS','ThemeSelector','NetworkDashboardPage','applyThemeVars'])assert(app.includes(key),`Original visual component missing: ${key}`);
for(const file of ['server/index.cjs','server/db.cjs','server/icmp-collector.cjs','server/promote-admin.cjs','lab/server.cjs']){const r=cp.spawnSync(process.execPath,['--check',path.join(root,file)],{encoding:'utf8'});assert.equal(r.status,0,`${file}: ${r.stderr}`)}
console.log('PASS: no retired service references; original animation components retained; Node syntax valid.');
