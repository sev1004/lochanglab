import type {Build,Phase} from "./build-usage.ts";
import type { Outcome } from "./consult-health.ts";
type Action = "search" | Outcome | "222" | "333" | "113" | "122";
const key="lochanglab:daily-usage";
export const koreanDay=(now:number)=>new Date(now+9*3600000).toISOString().slice(0,10);
let send:(action:Action|"visit"|"time",seconds:number,now:number)=>void=()=>{};
export function trackUsage(action:Action){send(action,0,Date.now());}

let sendBuild:((phase:Phase,id:string,build:Build)=>void)|undefined;
export function trackBuild(phase:Phase,id:string,build:Build|null){
  if(build?.items.length)sendBuild?.(phase,id,build);
}
export function startUsage(){
  const endpoint=process.env.NEXT_PUBLIC_SETTING_ADVISOR_URL;
  if(!endpoint || !["loafit.pages.dev","lochanglab.pages.dev","sev1004.github.io"].includes(location.hostname)
      || navigator.doNotTrack==="1" || (navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl) return;
  const sender = async (phase:Phase,id:string,build:Build)=>{
    try{
      if(usageDisabled())return;
      const day=koreanDay(Date.now());
      const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(day+"|"+id));
      const hash=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
      if(usageDisabled() || sendBuild!==sender)return;
      await fetch(endpoint.replace(/\/$/,"")+"/v1/usage",{
        method:"POST",credentials:"omit",referrerPolicy:"no-referrer",keepalive:true,
        body:JSON.stringify({...build,day,phase,hash})
      });
    }catch{/* Optional, just like visit counts. */}
  };
  sendBuild=sender;
  let last=0;
  send=(action,seconds,now)=>{
    try {
      if(localStorage.getItem(key+":off")) return;
      const day=koreanDay(now);
      let record=JSON.parse(localStorage.getItem(key)??"null");
      if(!record || record.day!==day){
        record={day,id:crypto.randomUUID(),returning:!!record && record.day<day};
        localStorage.setItem(key,JSON.stringify(record));
      }
      void fetch(endpoint.replace(/\/$/,"")+"/v1/usage",{
        method:"POST",keepalive:true,credentials:"omit",referrerPolicy:"no-referrer",
        body:JSON.stringify({day,id:record.id,returning:record.returning,action,seconds})
      }).catch(()=>{});
    } catch { /* Statistics are optional. */ }
  };
  const flush=()=>{
    const now=Date.now();
    if(last){
      const elapsed=Math.min(60,Math.floor((now-last)/1000));
      if(elapsed>0)send("time",elapsed,now);
    }
    last=document.visibilityState==="visible" ? now : 0;
  };
  const visibility=()=>{
    const visible=!last && document.visibilityState==="visible";
    flush();
    if(visible)send("visit",0,last);
  };
  const hide=()=>{flush();last=0;};
  const timer=setInterval(flush,60000);
  visibility();
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide",hide);
  window.addEventListener("pageshow",visibility);
  return ()=>{
    clearInterval(timer);
    document.removeEventListener("visibilitychange",visibility);
    window.removeEventListener("pagehide",hide);
    window.removeEventListener("pageshow",visibility);
    sendBuild=undefined;
    send=()=>{};
  };
}
export function usageDisabled(){try{return !!localStorage.getItem(key+":off");}catch{return true;}}
export function setUsageDisabled(off:boolean){
  try{
    if(off){localStorage.setItem(key+":off","1");localStorage.removeItem(key);}
    else localStorage.removeItem(key+":off");
  }catch{}
  return usageDisabled();
}
