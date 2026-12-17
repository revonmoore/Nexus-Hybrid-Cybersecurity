import type { Profile,SecurityEventRow,NetworkEventRow,SystemActivityRow,VisitorSession,NexusSessionRow,AuditLogRow,EmployeeProfile,UserRole } from '../types/database';
const request=async(path:string,opts:RequestInit={})=>{const r=await fetch('/api'+path,{credentials:'include',headers:{'Content-Type':'application/json'},...opts}).catch(()=>{throw Error('Cannot reach the Nexus server. Check your connection and that the backend is running.');});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||(r.status>=500||r.status===404?'The sign-in server is not responding (HTTP '+r.status+'). The backend may be offline or not available on this address.':'Request failed (HTTP '+r.status+')'));return d;};
export const api=request;
export async function signUp(email:string,displayName:string,password:string){return request('/auth/register',{method:'POST',body:JSON.stringify({email,name:displayName,password})});}
export async function signIn(email:string,password:string){return request('/auth/login',{method:'POST',body:JSON.stringify({email,password})});}
export async function signOut(){return request('/auth/logout',{method:'POST'});}
export async function resetPassword(_email:string){throw Error('Password reset requires configured email delivery; contact your administrator.');}
export async function getCurrentProfile():Promise<Profile|null>{try{return (await request('/auth/me')).profile;}catch{return null;}}
export async function updateLastSeen(_userId:string){return;}
export async function createSecurityEvent(opts:{event_type:string;severity:string;source:string;description:string;action_taken:string;is_simulated:boolean}):Promise<SecurityEventRow|null>{try{return (await request('/events/security',{method:'POST',body:JSON.stringify(opts)})).event;}catch{return null;}}
export async function getRecentSecurityEvents(limit=20):Promise<SecurityEventRow[]>{return (await request('/events/security?limit='+limit)).rows;}
export async function createNetworkEvent(opts:{event_type:string;source?:string;destination?:string;protocol?:string;severity:string;status:string;is_simulated:boolean}):Promise<NetworkEventRow|null>{try{return (await request('/events/network',{method:'POST',body:JSON.stringify(opts)})).event;}catch{return null;}}
export async function getRecentNetworkEvents(limit=20):Promise<NetworkEventRow[]>{return (await request('/events/network?limit='+limit)).rows;}
export async function createSystemActivity(opts:{activity_type:string;component:string;status:string;description:string}):Promise<SystemActivityRow|null>{try{return (await request('/events/activity',{method:'POST',body:JSON.stringify(opts)})).event;}catch{return null;}}
export async function getRecentSystemActivity(limit=20):Promise<SystemActivityRow[]>{return (await request('/events/activity?limit='+limit)).rows;}
export async function getRecentSupportTickets(limit=50):Promise<SystemActivityRow[]>{return (await request('/events/activity?limit='+limit)).rows.filter((x:SystemActivityRow)=>x.component==='SUPPORT');}
export async function upsertVisitorSession(id:string,userId:string|null,type:string){await request('/visits',{method:'POST',body:JSON.stringify({id,userId,type})});}
export async function markVisitorSessionInactive(_id:string){return;}
export async function getActiveSessions():Promise<VisitorSession[]>{return [];} // deliberately not exposing session identifiers
export async function createAuditEvent(opts:{action_type:string;target_type:string;target_id?:string|null;safe_description:string}){await request('/audit',{method:'POST',body:JSON.stringify(opts)});}
export async function getUsers():Promise<Profile[]>{return (await request('/admin/users')).rows;}
export async function getEmployees():Promise<EmployeeProfile[]>{return [];}
export async function updateAccountStatus(id:string,status:string){await request('/admin/users/'+id,{method:'PATCH',body:JSON.stringify({status})});}
export async function updateUserRole(id:string,role:UserRole){await request('/admin/users/'+id,{method:'PATCH',body:JSON.stringify({role})});}
export async function getAuditLog():Promise<AuditLogRow[]>{return (await request('/audit')).rows;}
export async function getNetworkEventsAdmin():Promise<NetworkEventRow[]>{return getRecentNetworkEvents(100);}
export async function getSupportTickets():Promise<SystemActivityRow[]>{return getRecentSupportTickets(100);}
export async function resolveTicket(id:string,_resolution:string){await request('/tickets/'+id,{method:'PATCH',body:JSON.stringify({status:'Resolved'})});}
export async function getSecurityEventsAdmin():Promise<SecurityEventRow[]>{return getRecentSecurityEvents(100);}
export async function getSessionsAdmin():Promise<VisitorSession[]>{return [];}
export async function getSystemActivityAdmin():Promise<SystemActivityRow[]>{return getRecentSystemActivity(100);}
export async function getRecentNexusSessions(_limit=50):Promise<NexusSessionRow[]>{return [];}
export async function getOwnEmployeeProfiles():Promise<EmployeeProfile[]>{return [];}
export async function getTableCount(table:string):Promise<number|null>{try{return (await request('/database/count?table='+encodeURIComponent(table))).count;}catch{return null;}}
export async function checkDatabaseConnection():Promise<'connected'|'offline'|'not_configured'>{try{await request('/health');return 'connected';}catch{return 'offline';}}
