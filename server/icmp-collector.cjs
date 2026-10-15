'use strict';
// Explicit opt-in collector for devices that have monitoring_enabled=1.
// Run only on networks you administer; no scanning or enumeration.
const {execFile}=require('node:child_process');const net=require('node:net');const pool=require('./db.cjs');
function probe(ip){return new Promise(resolve=>{if(!net.isIP(ip))return resolve({up:false,ms:null});const start=Date.now();const win=process.platform==='win32';execFile('ping',win?['-n','1','-w','1500',ip]:['-c','1','-W','2',ip],{timeout:3000,shell:false},(err,stdout)=>{const m=String(stdout).match(/time[=<]\s*(\d+(?:\.\d+)?)/i);resolve({up:!err,ms:!err?(m?Number(m[1]):Date.now()-start):null})});});}
async function poll(){const [rows]=await pool.query('SELECT device_id,ip_address FROM monitored_devices WHERE monitoring_enabled=1 AND source IN ("manual","icmp") LIMIT 100');for(const d of rows){const result=await probe(d.ip_address);await pool.execute('INSERT INTO network_metrics(device_id,availability,latency_ms,source) VALUES(?,?,?,"icmp")',[d.device_id,result.up,result.ms]);await pool.execute('UPDATE monitored_devices SET status=?,source="icmp" WHERE device_id=?',[result.up?'Online':'Offline',d.device_id]);}console.log(new Date().toISOString(),'authorized devices probed:',rows.length);}
async function main(){if(process.env.ENABLE_ICMP_MONITORING!=='true')throw Error('Set ENABLE_ICMP_MONITORING=true in .env after authorizing devices');await poll();setInterval(()=>poll().catch(e=>console.error('Collector:',e.message)),60000);}
main().catch(e=>{console.error(e.message);process.exitCode=1});
