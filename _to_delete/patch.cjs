const fs=require("fs");let t=fs.readFileSync("src/LabsG.tsx","utf8");const art=fs.readFileSync("_to_delete/art.txt","utf8");
const cut=(startM,endM,repl)=>{const i=t.indexOf(startM);if(i<0)throw new Error("start: "+startM.slice(0,40));const j=t.indexOf(endM,i);if(j<0)throw new Error("end: "+endM.slice(0,40));t=t.slice(0,i)+repl+t.slice(j+endM.length);};
const rep=(a,b)=>{if(!t.includes(a))throw new Error("missing "+a.slice(0,40));t=t.replace(a,()=>b)};
rep("const W = 640, H = 800;","const W = 960, H = 720;");
rep("Array.from({ length: 22 }, (_, i) => ({ x: 14 + i * 29,","Array.from({ length: Math.ceil(W / 29) + 1 }, (_, i) => ({ x: 14 + i * 29,");
rep("spawnT = Math.max(1.5, 3.6 - L() * 0.38) * rnd(0.8, 1.2);","spawnT = Math.max(1.2, 3.6 - L() * 0.38) * 0.82 * rnd(0.8, 1.2);");
rep("    const frame = (now: number) => {",art+"    const frame = (now: number) => {");
cut('      // pickups\n      for (const p of pks) { const col','ctx.restore(); }\n','      for (const p of pks) drawPickup(p);\n');
cut('      // enemies\n      const bodies = (e: E) => {','      for (const e of es) if (!e.boss) bodies(e);\n','      for (const e of es) if (!e.boss) drawEnemy(e);\n');
cut('      // boss draw\n','        for (const q of es) if (q.k === "bot") bodies(q);\n      }\n','      if (boss && boss.hp > -9999) { drawBoss(boss, lvl.col); for (const q of es) if (q.k === "bot") drawEnemy(q); }\n');
cut('      // enemy bullets\n      for (const b of bs) { ctx.save();','for (const b of pbs) ctx.fillRect(b.x - 2, b.y - 9, 4, 16); ctx.shadowBlur = 0;\n',
`      for (const b of bs) { ctx.save(); ctx.shadowColor = b.col; ctx.shadowBlur = 12; const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 1.4); g.addColorStop(0, "#fff"); g.addColorStop(0.45, b.col); g.addColorStop(1, rgba(b.col, 0.2)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.3, 0, 7); ctx.fill(); if (b.home) { ctx.strokeStyle = rgba(b.col, 0.8); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.8 + Math.sin(clock * 12) * 1.5, 0, 7); ctx.stroke(); } ctx.restore(); }
      ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 12; for (const b of pbs) { ctx.fillStyle = "#38e8d0"; ctx.fillRect(b.x - 3, b.y - 10, 6, 20); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 1, b.y - 9, 2, 16); } ctx.shadowBlur = 0;
`);
cut('      // player\n      if (mode === "play" || mode === "clear") {','        ctx.restore(); } }\n','      if (mode === "play" || mode === "clear") { if (!(inv > 0 && Math.floor(clock * 14) % 2 === 0 && mode === "play")) drawPlayer(); }\n');
rep('ctx.fillRect(-20, -20, W + 40, H + 40);\n','ctx.fillRect(-20, -20, W + 40, H + 40); drawBackdrop(lvl.col);\n');
fs.writeFileSync("src/LabsG.tsx",t);
let c=fs.readFileSync("src/labs.css","utf8");
c=c.replace(".bf-stage{width:min(100%,540px);margin-inline:auto}",".bf-stage{width:min(100%,1060px);margin-inline:auto}").replace("aspect-ratio:640/800;display:block;touch-action:none","aspect-ratio:960/720;display:block;touch-action:none");
fs.writeFileSync("src/labs.css",c);
