const W=960,H=720, px=480, py=600;
const CFG = JSON.parse(process.env.CFG || '{}');
const C = Object.assign({
  null_gap:0.115,
  bc_gap:0.16, bc_n:(p)=>3+2*p, bc_sp:24, bc_ang:0.035, bc_dm:1,
  pu_gap:0.085, pu_sp:920, pu_dm:0.75,
  mk_gap:0.15, mk_pr:(p)=>1+p, mk_sp:1000, mk_r:8, mk_dm:2, mk_side:(p)=>p>=2,
  gw_gap:0.16, gw_n:(p)=>1+Math.ceil(p/2), gw_sp:640, gw_turn:5, gw_dm:0.6,
  rt_gap:0.17, rt_an:[0,0.5,-0.5,0.9,-0.9,0.25,-0.25], rt_n:(p)=>Math.min(7,1+2*p), rt_sp:700, rt_bn:3, rt_dm:1,
}, CFG);
function fire(w,p,alt,add){ const dmf=(k)=>Array.isArray(C[k])?C[k][p-1]:C[k];
  let gap=C.null_gap;
  if(w==='BROADCAST'){const n=C.bc_n(p); for(let i=0;i<n;i++){const o=i-(n-1)/2; add(px+o*C.bc_sp,o*C.bc_ang,{dm:dmf('bc_dm')});} gap=C.bc_gap;}
  else if(w==='PULSE'){const sd=alt?10:-10; add(px+sd,0,{sp:C.pu_sp,dm:dmf('pu_dm')}); if(p>=2) add(px-sd,0,{sp:C.pu_sp,dm:dmf('pu_dm')}); if(p>=3) add(px,0,{sp:C.pu_sp,dm:dmf('pu_dm')}); if(p>=4){add(px-22,-0.1,{sp:C.pu_sp,dm:dmf('pu_dm')});add(px+22,0.1,{sp:C.pu_sp,dm:dmf('pu_dm')});} gap=C.pu_gap;}
  else if(w==='MASK'){add(px,0,{sp:C.mk_sp,r:C.mk_r,pr:C.mk_pr(p),dm:dmf('mk_dm')}); if(C.mk_side(p)){add(px-18,0,{sp:C.mk_sp,r:6,pr:p-1,dm:dmf('mk_dm')*0.5});add(px+18,0,{sp:C.mk_sp,r:6,pr:p-1,dm:dmf('mk_dm')*0.5});} gap=C.mk_gap;}
  else if(w==='GATEWAY'){const n=C.gw_n(p); for(let i=0;i<n;i++) add(px,n===1?0:(i/(n-1)-0.5)*0.9,{sp:C.gw_sp,hm:true,dm:dmf('gw_dm')}); gap=C.gw_gap;}
  else if(w==='ROUTER'){for(let i=0;i<C.rt_n(p);i++) add(px,C.rt_an[i],{sp:C.rt_sp,bn:C.rt_bn,dm:dmf('rt_dm')}); gap=C.rt_gap;}
  else { if(p===1) add(px,0); else if(p===2){add(px-9,0);add(px+9,0);} else if(p===3){add(px,0);add(px-12,-0.14);add(px+12,0.14);} else {add(px,0);add(px-12,-0.14);add(px+12,0.14);add(px-24,-0.3);add(px+24,0.3);} }
  return gap;
}
const SCEN={
  single:(t)=>[{x:480,y:250,r:18}],
  offset:(t)=>[{x:620,y:250,r:18}],
  crowd:(t)=>[-3,-2,-1,0,1,2,3].map(o=>({x:480+o*44,y:200+Math.abs(o)*34,r:15})),
  weave:(t)=>[{x:480+220*Math.sin(t*1.6),y:250,r:18}],
  walls:(t)=>[{x:60,y:300,r:18},{x:900,y:300,r:18}],
  boss:(t)=>[{x:480,y:180,r:50}],
};
function run(w,p,sc,T=12){
  const dt=1/60; let t=0,fireT=0,alt=false,dmg=0; let pbs=[];
  while(t<T){
    fireT-=dt; if(fireT<=0){ alt=!alt; const y=py-22; const add=(x,a,o={})=>{const sp=o.sp||760; pbs.push({x,y,vx:Math.sin(a)*sp,vy:-Math.cos(a)*sp,r:o.r||4,pr:o.pr,hm:o.hm,bn:o.bn,dm:o.dm||1,ids:null});}; fireT=fire(w,p,alt,add);}
    const es=SCEN[sc](t).map((e,i)=>({...e,id:i}));
    for(const b of pbs){
      if(b.hm){let tg=null,bd=1e9; for(const e of es){ if(e.y<0||e.y>H) continue; const d=Math.hypot(e.x-b.x,e.y-b.y); if(d<bd){bd=d;tg=e;} } if(tg){const sp=Math.hypot(b.vx,b.vy),ca=Math.atan2(b.vy,b.vx); let d=Math.atan2(tg.y-b.y,tg.x-b.x)-ca; while(d>Math.PI)d-=6.283; while(d<-Math.PI)d+=6.283; const na=ca+Math.max(-C.gw_turn*dt,Math.min(C.gw_turn*dt,d)); b.vx=Math.cos(na)*sp; b.vy=Math.sin(na)*sp;}}
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      if(b.bn&&b.bn>0&&(b.x<8||b.x>W-8)){b.vx*=-1;b.x=Math.max(8,Math.min(W-8,b.x));b.bn--;}
    }
    for(const b of pbs){ if(b.y<-20) continue; let used=false; for(const e of es){ if(Math.hypot(b.x-e.x,b.y-e.y)<e.r+b.r){ if(b.ids&&b.ids.includes(e.id)) continue; dmg+=b.dm; if(b.pr&&b.pr>0){b.pr--; (b.ids=b.ids||[]).push(e.id); continue;} used=true; break; } } if(used) b.y=-999; }
    pbs=pbs.filter(b=>b.y>-30&&b.y<H+40&&b.x>-30&&b.x<W+30);
    t+=dt;
  }
  return dmg/T;
}
const WP=['NULL','BROADCAST','PULSE','MASK','GATEWAY','ROUTER'];
const SC=Object.keys(SCEN);
const MEAN=['single','offset','crowd','weave','boss'];
for(let p=1;p<=4;p++){ const row={}; for(const w of WP){ row[w]={}; for(const sc of SC) row[w][sc]=run(w,p,sc,8);}
  const mean=w=>MEAN.reduce((a,sc)=>a+row[w][sc],0)/MEAN.length;
  console.log('P'+p+' MEAN '+WP.map(w=>w.slice(0,5)+' '+mean(w).toFixed(1)).join('  '));
  for(const sc of SC) console.log('   '+sc.padEnd(7)+WP.map(w=>w.slice(0,5)+' '+row[w][sc].toFixed(1).padStart(5)).join('  ')); }
