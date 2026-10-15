'use strict';
const express=require('express'),mysql=require('mysql2/promise'),path=require('node:path');
require('dotenv').config({path:path.resolve(__dirname,'../.env')});
const app=express();const pool=mysql.createPool({host:'127.0.0.1',port:Number(process.env.DB_PORT||3306),user:process.env.LAB_DB_USER||'nexus_lab',password:process.env.LAB_DB_PASSWORD,database:'nexus_training_lab',connectionLimit:2});
app.use(express.json({limit:'4kb'}));
app.use((req,res,next)=>{res.setHeader('Cache-Control','no-store');next()});
app.get('/',(req,res)=>res.sendFile(path.join(__dirname,'index.html')));
app.post('/test',async(req,res)=>{const {username,password,mode}=req.body||{};if(typeof username!=='string'||typeof password!=='string'||username.length>200||password.length>200||!['secure','vulnerable'].includes(mode))return res.status(400).json({error:'Invalid input'});try{let rows;if(mode==='secure'){[rows]=await pool.execute('SELECT id,username FROM demo_accounts WHERE username=? AND demo_password=?',[username,password]);}else{[rows]=await pool.query(`SELECT id,username FROM demo_accounts WHERE username='${username}' AND demo_password='${password}'`);}const accepted=rows.length>0;await pool.execute('INSERT INTO injection_results(mode,username_input,accepted) VALUES(?,?,?)',[mode,username,accepted]);res.json({accepted,message:accepted?'Demo login accepted':'Demo login rejected'});}catch(e){res.status(400).json({error:'SQL syntax error (demonstration input was malformed)'})}});
app.listen(3010,'127.0.0.1',()=>console.log('Isolated training lab at http://127.0.0.1:3010'));
