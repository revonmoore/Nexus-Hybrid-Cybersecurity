import {useEffect,useRef,useState} from 'react';
import {api,getCurrentProfile} from '../services/database';
import type {Profile} from '../types/database';
export default function AuthPanel({onProfileChange}:{onProfileChange:(p:Profile|null)=>void}){
 const [profile,setProfile]=useState<Profile|null>(null),[open,setOpen]=useState(false),[mode,setMode]=useState<'login'|'register'|'mfa'>('login');
 const [email,setEmail]=useState(''),[name,setName]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState(false),[guest,setGuest]=useState(false),[challenge,setChallenge]=useState(''),[secret,setSecret]=useState('');
 useEffect(()=>{getCurrentProfile().then(p=>{setProfile(p);onProfileChange(p);});},[]);
 async function submit(e:React.FormEvent){e.preventDefault();setPending(true);setError('');try{const r=await api(mode==='register'?'/auth/register':mode==='mfa'?'/auth/mfa/verify':'/auth/login',{method:'POST',body:JSON.stringify({email,name,password,code,challenge})});if(r.mfa_required){setChallenge(r.challenge);setSecret(r.setup_secret||'');setMode('mfa');return;}if(mode==='register'){setMode('login');setError(r&&r.message?String(r.message):'Account created. Sign in and complete MFA setup.');return;}const p=await getCurrentProfile();setProfile(p);onProfileChange(p);setOpen(false);setPassword('');}catch(e){setError(String((e as Error).message));}finally{setPending(false);}}
 async function logout(){await api('/auth/logout',{method:'POST'}).catch(()=>{});setProfile(null);onProfileChange(null);setMode('login');setOpen(false);}
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const away=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false);};const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};document.addEventListener('mousedown',away);document.addEventListener('keydown',esc);return()=>{document.removeEventListener('mousedown',away);document.removeEventListener('keydown',esc);};},[open]);
 const title=profile?profile.role:mode==='register'?'Create account':mode==='mfa'?'Two-step check':'Sign in';
 return <div className="auth" ref={box}>
  <button className="auth-btn" aria-expanded={open} aria-haspopup="dialog" onClick={()=>setOpen(!open)}>{profile?`${profile.display_name} · ${profile.role}`:guest?'GUEST':'SIGN IN'}</button>
  {open&&<div className="auth-pop" role="dialog" aria-label="Nexus account">
   <div className="auth-head"><strong>NEXUS ACCOUNT</strong><small>{title}</small></div>
   {profile?<div className="auth-me"><b>{profile.display_name}</b><span className="auth-role">{profile.role}</span><button className="auth-ghost" onClick={logout}>Sign out</button></div>
   :<form className="auth-form" onSubmit={submit}>
     {mode==='register'&&<label><span>Display name</span><input required autoComplete="nickname" placeholder="Your name" value={name} onChange={e=>setName(e.target.value)}/></label>}
     {mode!=='mfa'&&<><label><span>Email</span><input required type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label><span>Password</span><input required type="password" autoComplete={mode==='register'?'new-password':'current-password'} placeholder="12+ characters" value={password} onChange={e=>setPassword(e.target.value)}/></label></>}
     {mode==='mfa'&&secret&&<p className="auth-note">Add this secret to your authenticator app, then enter its current six-digit code:<strong>{secret}</strong></p>}
     {mode==='mfa'&&<label><span>Authenticator code</span><input required inputMode="numeric" autoComplete="one-time-code" placeholder="6 digits" value={code} onChange={e=>setCode(e.target.value)}/></label>}
     <button className="auth-primary" disabled={pending} type="submit">{pending?'Please wait…':mode==='register'?'Create account':mode==='mfa'?'Verify code':'Sign in'}</button>
     {error&&<p className="auth-err" role="alert">{error}</p>}
     <div className="auth-alt"><button type="button" className="auth-link" onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?'Create account':'Back to sign in'}</button></div>
     <div className="auth-or"><span>or</span></div>
     <button type="button" className="auth-ghost" onClick={async()=>{await api('/visits',{method:'POST',body:JSON.stringify({type:'guest'})}).catch(()=>{});setGuest(true);setOpen(false);}}>Continue as guest <small>(read-only)</small></button>
   </form>}
  </div>}
 </div>;
}
