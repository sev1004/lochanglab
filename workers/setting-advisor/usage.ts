const actions=["visit","time","search","chat","222","333","113","122"] as const;
type Event={action:typeof actions[number];day:string;id:string;returning:boolean;seconds:number};
const day=(now:number)=>new Date(now+32400000).toISOString().slice(0,10);
export function validEvent(input:unknown,now:number):input is Event{
  if(!input || typeof input!=="object" || Object.keys(input).length!==5)return false;
  const e=input as Event;
  return e.day===day(now) && typeof e.returning==="boolean" && typeof e.id==="string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(e.id) &&
    actions.includes(e.action) && Number.isInteger(e.seconds) &&
    (e.action==="time" ? e.seconds>0 && e.seconds<=60 : e.seconds===0);
}
type Storage={sql:{exec:(sql:string,...args:(string|number)[])=>Iterable<unknown>};
  getAlarm():Promise<number|null>;setAlarm(time:number):Promise<void>};
export class UsageStats {
  storage:Storage;
  constructor(state:{storage:Storage}){
    this.storage=state.storage;
    const sql=state.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS seen (day TEXT,id TEXT,repeat INTEGER,search INTEGER,chat INTEGER,seconds INTEGER,p222 INTEGER,p333 INTEGER,p113 INTEGER,p122 INTEGER,PRIMARY KEY(day,id))");
    sql.exec("CREATE VIEW IF NOT EXISTS totals AS SELECT day,count(*) visitors,sum(repeat) returningUsers,sum(search) searches,sum(chat) chats,sum(chat>0) chatUsers,sum(seconds) seconds,sum(p222) p222,sum(p333) p333,sum(p113) p113,sum(p122) p122 FROM seen GROUP BY day");
    sql.exec("CREATE TABLE IF NOT EXISTS history AS SELECT * FROM totals WHERE 0");
    sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS historyDay ON history(day)");
  }
  async alarm(){
    const sql=this.storage.sql;
    const today=day(Date.now());
    sql.exec("INSERT OR REPLACE INTO history SELECT * FROM totals WHERE day < ?",today);
    sql.exec("DELETE FROM seen WHERE day < ?",today);
    sql.exec("DELETE FROM history WHERE day < ?",day(Date.now()-90*86400000));
    if([...sql.exec("SELECT 1 FROM seen LIMIT 1")].length)await this.schedule();
  }
  async schedule(){
    await this.storage.setAlarm(Date.parse(day(Date.now())+"T00:00:00+09:00")+86460000);
  }
  async fetch(request:Request){
    const sql=this.storage.sql;
    if(request.method==="GET"){
      const rows=[...sql.exec("SELECT * FROM history UNION ALL SELECT * FROM totals ORDER BY day DESC LIMIT 31")];
      return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
    }
    const e=await request.json() as Event;
    if(await this.storage.getAlarm()===null) await this.schedule();
    const n=(a:string)=>Number(e.action===a);
    sql.exec(`INSERT INTO seen VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET
      search=search+excluded.search,chat=chat+excluded.chat,seconds=seconds+excluded.seconds,
      p222=p222+excluded.p222,p333=p333+excluded.p333,p113=p113+excluded.p113,p122=p122+excluded.p122`,
      e.day,e.id,+e.returning,n("search"),n("chat"),e.seconds,n("222"),n("333"),n("113"),n("122"));
    return new Response(null,{status:204});
  }
}
export type UsageEnv={
  USAGE?:{idFromName(name:string):unknown;get(id:unknown):{fetch(request:Request):Promise<Response>}};
  USAGE_TOKEN?:string;
  USAGE_RATE?:{limit(input:{key:string}):Promise<{success:boolean}>};
};
export async function usageRoute(req:Request,env:UsageEnv,report:boolean){
  const fail=(status:number)=>new Response(null,{status});
  if(!env.USAGE || !env.USAGE_RATE)return fail(503);
  if(!(await env.USAGE_RATE.limit({key:req.headers.get("CF-Connecting-IP")??"unknown"})).success)return fail(429);
  const store=env.USAGE.get(env.USAGE.idFromName("daily"));
  if(report){
    if(req.method!=="GET" || !env.USAGE_TOKEN || req.headers.get("Authorization")!=="Bearer "+env.USAGE_TOKEN)return fail(403);
    return store.fetch(new Request("https://internal/report"));
  }
  if(req.method!=="POST")return fail(405);
  const size=Number(req.headers.get("Content-Length"));
  if(!size || size>256)return fail(413);
  const data=await req.json().catch(()=>null);
  if(!validEvent(data,Date.now()))return fail(400);
  return store.fetch(new Request("https://internal/event",{method:"POST",body:JSON.stringify(data)}));
}
