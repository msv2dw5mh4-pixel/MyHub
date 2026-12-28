import {getDb} from "./db.js";
export const DEFAULT_BACKUP_DAYS=3;
export const BACKUP_POLICY_KEY="backup.policy.v362";
const paris=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"});
export function backupDay(date){const d=new Date(date);return Number.isFinite(d.getTime())?paris.format(d):null;}
export function backupDays(value){const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=365?n:DEFAULT_BACKUP_DAYS;}
export function backupAge(value,now=new Date()){const last=value?backupDay(value):null,today=backupDay(now);return last&&today?Math.max(0,Math.round((Date.parse(today)-Date.parse(last))/86400000)):null;}
export async function ensureBackupPolicy(){
 const db=await getDb();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("settings","readwrite"),s=tx.objectStore("settings"),r=s.get(BACKUP_POLICY_KEY);
  r.onsuccess=()=>{if(r.result?.value)return;const c=s.get("notifications.center.v1");c.onsuccess=()=>{const cfg=c.result?.value||{};s.put({key:"notifications.center.v1",value:{...cfg,backup:{...cfg.backup,enabled:true}}});s.put({key:"backup.reminderDays",value:DEFAULT_BACKUP_DAYS});s.put({key:BACKUP_POLICY_KEY,value:true});};};
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("Initialisation annulée."));tx.onerror=()=>reject(tx.error);
 });
}
