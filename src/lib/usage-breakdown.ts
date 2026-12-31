import { outcomes, type Outcome } from "./consult-health.ts";

// Keep the public vocabulary finite. Neither character names nor exception text are events.
const supports = ["도화가","바드","홀리나이트","발키리"];
const jobs = [
  "창술사","트레이서",...supports,"버서커","디스트로이어","워로드","슬레이어",
  "배틀마스터","인파이터","기공사","스트라이커","브레이커","데빌헌터","블래스터",
  "호크아이","스카우터","건슬링어","아르카나","서머너","소서리스","데모닉",
  "블레이드","리퍼","소울이터","기상술사","환수사","가디언나이트","기타 직업","직업 미상",
];
const reasons = ["캐릭터 없음","요청 제한","API 설정·인증","시간 초과","기타 오류"];
export const pinnacle = {"222":"연격 222","333":"창식이 333","113":"적기 113","122":"적기 122"} as const;
export const control = {"절제222":"절제 222","232":"절제 232","112":"절제 112","절제333":"절제 333"} as const;
export const tracerPresets = ["셀레 111 불굴","셀레 111 동시 탄착","셀레 333","퀘이사 111","퀘이사 222","퀘이사 333"];

export type Breakdown = {day:string; action:string; n:number};
export const detailedActions = new Set([
  ...jobs.map(job=>"search:"+job),
  ...supports.map(job=>"support:"+job),
  ...reasons.flatMap(reason=>["failed:"+reason,"support_failed:"+reason]),
  "support_failed:서포터 아님",
  ...[...Object.values(control),...tracerPresets].map(name=>"preset:"+name),
  ...outcomes.flatMap(action=>["창술사","트레이서"].map(job=>action+":"+job)),
]);
export function searchAction(job:string, support=false){
  if(support)return supports.includes(job)?"support:"+job:"support_failed:서포터 아님";
  return "search:"+(jobs.includes(job)?job:"기타 직업");
}
export function failureAction(error:unknown,support=false){
  const {code,status}=(error??{}) as {code?:string;status?:number};
  const reason=support&&code==="NOT_SUPPORT"?"서포터 아님"
    :code==="CHARACTER_NOT_FOUND"||status===404?"캐릭터 없음"
    :code==="RATE_LIMITED"||status===429?"요청 제한"
    :code==="OPERATOR_TIMEOUT"||status===408||status===504?"시간 초과"
    :code==="OPERATOR_AUTH_UNAVAILABLE"||code==="OPERATOR_DISABLED"||status===401||status===403?"API 설정·인증"
    :"기타 오류";
  return (support?"support_failed:":"failed:")+reason;
}
export function breakdownSummary(data:Breakdown[],searches:number){
  const counts=new Map<string,number>();
  for(const {action,n} of data) counts.set(action,(counts.get(action)??0)+n);
  const group=(prefix:string)=>[...counts].filter(([key])=>key.startsWith(prefix+":"))
    .map(([key,n])=>({label:key.slice(prefix.length+1),n})).sort((a,b)=>b.n-a.n);
  const main=group("search");
  const unknown=searches-main.reduce((sum,r)=>sum+r.n,0);
  if(unknown>0)main.push({label:"직업 미분류",n:unknown});
  const consult=(job:string,action:Outcome)=>counts.get(action+":"+job)??0;
  return { main, support:group("support"), failed:group("failed"), supportFailed:group("support_failed"),
    presets:group("preset"), chats:["창술사","트레이서"].map(job=>({
      job, answered:consult(job,"chat")+consult(job,"chat_recovered"), recovered:consult(job,"chat_recovered"),
      fallback:consult(job,"chat_fallback"), failed:consult(job,"chat_failed")
    })) };
}
