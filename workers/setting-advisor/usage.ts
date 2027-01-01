import {validBuild,withCombos} from "../../src/lib/build-usage.ts";
import {detailedActions} from "../../src/lib/usage-breakdown.ts";
import {validLookupDetail,type LookupDetail} from "../../src/lib/lostark-api/diagnostics.ts";
import type { ConsultCost } from "../../src/lib/consult-cost.ts";
import { isAttempt, outcomes, type Attempt } from "../../src/lib/consult-health.ts";
const actions=["visit","time","search",...outcomes,"222","333","113","122",...detailedActions];
type Event={action:typeof actions[number];day:string;id:string;returning:boolean;seconds:number;diagnostic?:LookupDetail};
const day=(now:number)=>new Date(now+32400000).toISOString().slice(0,10);
export function validEvent(input:unknown,now:number):input is Event{
  if(!input || typeof input!=="object")return false;
  const e=input as Event;
  const extra=Object.hasOwn(e,"diagnostic");
  if(Object.keys(e).length!==(extra?6:5))return false;
  if(extra && (typeof e.action!=="string"||! /^(support_)?failed:/.test(e.action)||!validLookupDetail(e.diagnostic)))return false;
  return e.day===day(now) && typeof e.returning==="boolean" && typeof e.id==="string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(e.id) &&
    actions.includes(e.action) && Number.isInteger(e.seconds) &&
    (e.action==="time" ? e.seconds>0 && e.seconds<=60 : e.seconds===0);
}
type Storage={sql:{exec:(sql:string,...args:(string|number)[])=>Iterable<unknown>};
  getAlarm():Promise<number|null>;setAlarm(time:number):Promise<void>};
const groupedBuilds = `SELECT b.day,b.phase,b.grid,
  json_extract(j.value,'$[0]') kind,json_extract(j.value,'$[1]') label,
  COUNT(*) n,SUM(json_extract(j.value,'$[2]')) total
  FROM builds b,json_each(b.items) j GROUP BY b.day,b.phase,b.grid,kind,label
  UNION ALL SELECT day,phase,grid,'전체','전체',count(*),0 FROM builds GROUP BY day,phase,grid`;
export class UsageStats {
  storage:Storage;
  constructor(state:{storage:Storage}){
    this.storage=state.storage;
    const sql=state.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS builds (day TEXT,phase TEXT,hash TEXT,grid TEXT,items TEXT,PRIMARY KEY(day,phase,hash))");
    sql.exec("CREATE TABLE IF NOT EXISTS buildHistory(day TEXT,phase TEXT,grid TEXT,kind TEXT,label TEXT,n INTEGER,total INTEGER,PRIMARY KEY(day,phase,grid,kind,label))");
    sql.exec("CREATE TABLE IF NOT EXISTS devices (digest TEXT PRIMARY KEY,code TEXT UNIQUE,expires INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS consultStats(day TEXT,event TEXT,n INTEGER,PRIMARY KEY(day,event))");
    sql.exec("CREATE TABLE IF NOT EXISTS activity(day TEXT,action TEXT,n INTEGER,PRIMARY KEY(day,action))");
    sql.exec(`CREATE TABLE IF NOT EXISTS searchErrors(
      day TEXT,minute TEXT,action TEXT,via TEXT,stage TEXT,http INTEGER,upstream INTEGER,n INTEGER,
      PRIMARY KEY(day,minute,action,via,stage,http,upstream))`);
    sql.exec("CREATE TABLE IF NOT EXISTS consultCosts(day TEXT PRIMARY KEY, requests INTEGER, questions INTEGER, retries INTEGER, missing INTEGER, input INTEGER, cached INTEGER, output INTEGER, costNano INTEGER, retryNano INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS seen (day TEXT,id TEXT,repeat INTEGER,search INTEGER,chat INTEGER,seconds INTEGER,p222 INTEGER,p333 INTEGER,p113 INTEGER,p122 INTEGER,PRIMARY KEY(day,id))");
    sql.exec("CREATE VIEW IF NOT EXISTS totals AS SELECT day,count(*) visitors,sum(repeat) returningUsers,sum(search) searches,sum(chat) chats,sum(chat>0) chatUsers,sum(seconds) seconds,sum(p222) p222,sum(p333) p333,sum(p113) p113,sum(p122) p122 FROM seen GROUP BY day");
    sql.exec("CREATE TABLE IF NOT EXISTS history AS SELECT * FROM totals WHERE 0");
    sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS historyDay ON history(day)");
  }
  async alarm(){
    const sql=this.storage.sql;
    const today=day(Date.now());
    sql.exec("INSERT OR REPLACE INTO buildHistory SELECT * FROM ("+groupedBuilds+") WHERE day < ?",today);
    sql.exec("DELETE FROM builds WHERE day < ?",today);
    sql.exec("DELETE FROM buildHistory WHERE day < ?",day(Date.now()-30*86400000));
    sql.exec("DELETE FROM devices WHERE expires<=?",Date.now());
    sql.exec("DELETE FROM consultStats WHERE day < ?",day(Date.now()-30*86400000));
    sql.exec("DELETE FROM activity WHERE day < ?",day(Date.now()-30*86400000));
    sql.exec("DELETE FROM searchErrors WHERE day < ?",day(Date.now()-30*86400000));
    sql.exec("DELETE FROM consultCosts WHERE day < ?",day(Date.now()-30*86400000));
    sql.exec("INSERT OR REPLACE INTO history SELECT * FROM totals WHERE day < ?",today);
    sql.exec("DELETE FROM seen WHERE day < ?",today);
    sql.exec("DELETE FROM history WHERE day < ?",day(Date.now()-90*86400000));
    if([...sql.exec("SELECT 1 FROM seen UNION ALL SELECT 1 FROM devices UNION ALL SELECT 1 FROM builds UNION ALL SELECT 1 FROM consultStats UNION ALL SELECT 1 FROM consultCosts UNION ALL SELECT 1 FROM activity LIMIT 1")].length)await this.schedule();
  }
  async schedule(){
    await this.storage.setAlarm(Date.parse(day(Date.now())+"T00:00:00+09:00")+86460000);
  }
  count(date:string,event:Attempt | typeof outcomes[number]){
    this.storage.sql.exec("INSERT INTO consultStats VALUES(?,?,1) ON CONFLICT(day,event) DO UPDATE SET n=n+1",date,event);
  }
  async fetch(request:Request){
    const sql=this.storage.sql;
    const path=new URL(request.url).pathname;
    const digest=request.headers.get("digest")??"";
    const now=Date.now();
    if(path==="/cost" && request.method==="POST"){
      const c=await request.json() as ConsultCost;
      if(await this.storage.getAlarm()===null)await this.schedule();
      sql.exec(`INSERT INTO consultCosts VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET
        requests=requests+excluded.requests,questions=questions+excluded.questions,retries=retries+excluded.retries,
        missing=missing+excluded.missing,input=input+excluded.input,cached=cached+excluded.cached,
        output=output+excluded.output,costNano=costNano+excluded.costNano,retryNano=retryNano+excluded.retryNano`,
        day(now),c.requests,c.questions,c.retries,c.missing,c.input,c.cached,c.output,c.costNano,c.retryNano);
      return new Response(null,{status:204});
    }
    if(path==="/attempt" && request.method==="POST"){
      const event=request.headers.get("event");
      if(!isAttempt(event))return new Response(null,{status:400});
      if(await this.storage.getAlarm()===null)await this.schedule();
      this.count(day(now),event);
      return new Response(null,{status:204});
    }
    if(path==="/pair"){
      if(await this.storage.getAlarm()===null)await this.schedule();
      const code=crypto.randomUUID().slice(0,8).toUpperCase();
      const expires=now+600000;
      sql.exec("INSERT INTO devices VALUES(?,?,?)",digest,code,expires);
      return Response.json({code,expires});
    }
    if(path==="/approve"){
      const ok=[...sql.exec("UPDATE devices SET code=NULL, expires=? WHERE code=? AND expires>? RETURNING expires",
        now+30*86400000,request.headers.get("code")??"",now)].length;
      return new Response(null,{status:ok?204:404});
    }
    if(path==="/logout"){
      sql.exec("DELETE FROM devices WHERE digest=?",digest);
      return new Response(null,{status:204});
    }
    if(path==="/revoke"){
      sql.exec("DELETE FROM devices");
      return new Response(null,{status:204});
    }
    if(path==="/device"){
      const [d]=[...sql.exec("SELECT code FROM devices WHERE digest=? AND expires>?",digest,now)] as {code:string|null}[];
      if(!d || d.code!==null)return new Response(null,{status:d?425:403});
    }
    if(request.method==="GET"){
      const date=new URL(request.url).searchParams.get("builds");
      if(date){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return new Response(null,{status:400});
        return Response.json([...sql.exec("SELECT * FROM buildHistory WHERE day=? UNION ALL SELECT * FROM ("+groupedBuilds+") WHERE day=?",date,date)],{headers:{"Cache-Control":"no-store"}});
      }
      const rows=[...sql.exec("SELECT * FROM history UNION ALL SELECT * FROM totals ORDER BY day DESC LIMIT 31")];
      if(new URL(request.url).searchParams.has("dashboard")){
        const consult=[...sql.exec("SELECT day,event,n FROM consultStats WHERE day>=? ORDER BY day DESC",day(now-30*86400000))];
        const costs=[...sql.exec("SELECT * FROM consultCosts WHERE day>=? ORDER BY day DESC",day(now-30*86400000))];
        const activity=[...sql.exec("SELECT day,action,n FROM activity WHERE day>=? ORDER BY day DESC",day(now-30*86400000))];
        const searchErrors=[...sql.exec("SELECT * FROM searchErrors WHERE day>=? ORDER BY day DESC,minute DESC LIMIT 1000",day(now-30*86400000))];
        return Response.json({rows,consult,costs,activity,searchErrors},{headers:{"Cache-Control":"no-store"}});
      }
      return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
    }
    if(path==="/build"){
      const b=await request.json();
      if(!validBuild(b,day(Date.now())))return new Response(null,{status:400});
      if(await this.storage.getAlarm()===null)await this.schedule();
      const items=withCombos(b.items);
      // Pair with the source of this edit, even if somebody else searches later.
      if(b.sourceGrid)items.push(["코어 전환",b.sourceGrid+" → "+b.grid,0]);
      sql.exec("INSERT OR REPLACE INTO builds VALUES(?,?,?,?,?)",b.day,b.phase,b.hash,b.grid,JSON.stringify(items));
      return new Response(null,{status:204});
    }
    const e=await request.json() as Event;
    if(await this.storage.getAlarm()===null) await this.schedule();
    // One event updates both views. Never attach the class or failure detail to a visitor.
    const detailed=detailedActions.has(e.action);
    if(detailed)sql.exec("INSERT INTO activity VALUES(?,?,1) ON CONFLICT(day,action) DO UPDATE SET n=n+1",e.day,e.action);
    if(detailed && e.diagnostic){
      const {via,stage,http,upstream}=e.diagnostic;
      const minute=new Date(now+32400000).toISOString().slice(11,16);
      sql.exec("INSERT INTO searchErrors VALUES(?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET n=n+1",
        day(now),minute,e.action,via,stage,http,upstream);
    }
    const category=detailed?e.action.split(":")[0]:e.action;
    for(const action of outcomes)if(category===action)this.count(e.day,action);
    const n=(a:string)=>Number(category===a);
    sql.exec(`INSERT INTO seen VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET
      search=search+excluded.search,chat=chat+excluded.chat,seconds=seconds+excluded.seconds,
      p222=p222+excluded.p222,p333=p333+excluded.p333,p113=p113+excluded.p113,p122=p122+excluded.p122`,
      e.day,e.id,+e.returning,n("search"),n("chat")+n("chat_recovered"),e.seconds,n("222"),n("333"),n("113"),n("122"));
    return new Response(null,{status:204});
  }
}
export type UsageEnv={
  USAGE?:{idFromName(name:string):unknown;get(id:unknown):{fetch(request:Request):Promise<Response>}};
  USAGE_TOKEN?:string;
  USAGE_RATE?:{limit(input:{key:string}):Promise<{success:boolean}>};
};
// Only provider usage totals and numeric counters go to the daily aggregate.
export async function recordCost(env:UsageEnv,cost:ConsultCost){
  if(!env.USAGE)return;
  const store=env.USAGE.get(env.USAGE.idFromName("daily"));
  const response=await store.fetch(new Request("https://internal/cost",{method:"POST",body:JSON.stringify(cost)}));
  if(!response.ok)throw Error("cost counter unavailable");
}
export async function recordAttempt(env:UsageEnv,event:Attempt){
  if(!env.USAGE)return;
  const store=env.USAGE.get(env.USAGE.idFromName("daily"));
  const response=await store.fetch(new Request("https://internal/attempt",{method:"POST",headers:{event}}));
  if(!response.ok)throw Error("consult counter unavailable");
}

export async function usageRoute(req:Request,env:UsageEnv,report:boolean){
  const fail=(status:number)=>new Response(null,{status});
  if(!env.USAGE || !env.USAGE_RATE)return fail(503);
  if(!(await env.USAGE_RATE.limit({key:req.headers.get("CF-Connecting-IP")??"unknown"})).success)return fail(429);
  const store=env.USAGE.get(env.USAGE.idFromName("daily"));
  if(report){
    if(!env.USAGE_TOKEN)return fail(403);
    const auth=req.headers.get("Authorization");
    const admin=auth==="Bearer "+env.USAGE_TOKEN;
    const url=new URL(req.url);
    const query=url.searchParams.has("dashboard") ? "?dashboard=1" :
      "?builds="+encodeURIComponent(url.searchParams.get("builds")??"");
    const action=url.searchParams.get("action");
    const post=req.method==="POST";
    if(admin && post && (action==="approve" || action==="revoke")){
      const code=req.headers.get("X-Pair-Code")??"";
      if(action==="approve" && !/^[A-F0-9]{8}$/.test(code))return fail(400);
      return store.fetch(new Request("https://internal/"+action,{method:"POST",headers:{code}}));
    }
    if(admin && req.method==="GET")return store.fetch(new Request("https://internal/report"+query));
    if(!["https://loafit.pages.dev","https://lochanglab.pages.dev"].includes(req.headers.get("Origin")??""))return fail(403);
    const pair=post && action==="pair";
    const token=pair?"mobile."+crypto.randomUUID()+crypto.randomUUID():auth?.match(/^Bearer (mobile\.[a-f0-9-]{72})$/)?.[1];
    if(!token)return fail(403);
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
    const digest=btoa(String.fromCharCode(...new Uint8Array(bytes)));
    if(pair){
      const res=await store.fetch(new Request("https://internal/pair",{method:"POST",headers:{digest}}));
      if(!res.ok)return fail(503);
      return Response.json({...await res.json() as object,token});
    }
    if(post && action==="logout")return store.fetch(new Request("https://internal/logout",{method:"POST",headers:{digest}}));
    if(req.method!=="GET")return fail(403);
    return store.fetch(new Request("https://internal/device"+query,{headers:{digest}}));
  }
  if(req.method!=="POST")return fail(405);
  const size=Number(req.headers.get("Content-Length"));
  if(!size || size>8192)return fail(413);
  const data=await req.json().catch(()=>null);
  if(validBuild(data,day(Date.now()))){
    return store.fetch(new Request("https://internal/build",{method:"POST",body:JSON.stringify(data)}));
  }
  if(size>384)return fail(413);
  if(!validEvent(data,Date.now()))return fail(400);
  return store.fetch(new Request("https://internal/event",{method:"POST",body:JSON.stringify(data)}));
}
