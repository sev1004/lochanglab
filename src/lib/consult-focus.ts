import type { Consultation } from "./glavier-consult.ts";
import { allowTripodLabel } from "../domain/combat/consult-tripods.ts";

// Retain full turns locally. Older text is evidence of preferences, never of current DPS.
const topics = /아드|저받|질증|질량|예둔|마효|돌대|원한|기습|각인|슬롯|특성|기량|신속|치명|특화|보석|트포|코어|연격|창식|적기|절제|백어택|만찬|서폿|공속|이속|전분|CPM|적룡포|맹룡|반월|유성|굉열|사두|청룡|[123]{3}/gi;
const durable = /유각|각인서|보유|\d+\s*장|유물\s*\+?\d|제외|고정|선호|안\s*써|안\s*쓸/;
export function consultMemory(question:string, turns:string[], earlier="") {
  const history=turns.slice(-5);
  if(turns.length<=5 && earlier.length<=1000)return {history,earlier};
  const words=new Set(question.replaceAll("공이속","공속 이속").toLowerCase().match(topics)??[]);
  const old=[...earlier.split("\n"),...turns.slice(0,-5)].filter(Boolean);
  const selected=old.map((s,i)=>{
    const [q,...rest]=s.split("\n");
    const prompt=q.split(" → ")[0];
    const overlap=[...words].filter(w=>s.toLowerCase().includes(w)).length;
    const score=overlap*3+(durable.test(prompt)?12:0);
    const summary=q.slice(0,200)+(rest.length && overlap ? " → "+rest.join(" ").slice(0,110) : "");
    return {i,score,summary};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || b.i-a.i);
  const unique=new Map<string,number>();
  for(const x of selected){
    if(!unique.has(x.summary))unique.set(x.summary,x.i);
    if(unique.size===5)break;
  }
  return {history,earlier:[...unique].sort((a,b)=>a[1]-b[1]).map(([s])=>s).join("\n")};
}

export function focusFor(req:Consultation) {
  const q=req.question.replace(/\s/g,"");
  const action=req.analysis?.action;
  const detailed=/상세|자세|심층|전부|전체비교|하나씩|전수|항목별|모든조합/.test(q) || (req.simulated??0)>3;
  const review=detailed || action==="recommend" || /진단|점검|최적|추천|세팅검토|세팅해|셋팅해/.test(q);
  const compare=!!req.options.length || /비교|차이|교체|유리|손익|바꿔|바꾸|vs|어떤게|더쎄/i.test(q)
    || (!!action && action!=="explain");
  const limit=detailed?8192:review?4096:compare?2048:1024;
  const wide=review || /이전|그럼|그러면|아까|저번|그거|그건|그게|앞서|방금|다시/.test(q);
  const timing=wide || /시전|시간|속도|공속|모션|프레임|쿨|초|사이클|회전|가속|질증|질량|cpm|대기|기다/i.test(q)
    || action==="timing" || action==="wait" || action==="tradeoff";
  const practice=wide || /백어택|실전|패턴|레이드|전분|전투분석|보스|감당|쿨|활용|적중|횟수|cpm|손익/i.test(q)
    || action==="practice" || action==="benchmark" || action==="cpm" || !!req.context?.practice.some(s=>/계산 결과 원문|특성 변경안 직접 비교표|특성 비교|손익분기/.test(s));
  const gear=wide || /각인|아드|예둔|저받|마효|돌대|원한|기습|유각|질량|질증|슬롯|단계|유물|골드|가격|비용/.test(q) || action==="slots";
  const skill=wide || timing || practice || /보석|트포|트라이포드|스킬|코어|피해량|딜지분/.test(q);
  return {limit,wide,timing,practice,gear,skill,review};
}

export function modelInput(req:Consultation) {
  const f=focusFor(req);
  const {history,earlier}=consultMemory(req.question,req.history,req.context?.earlier);
  const setup=req.setup.filter(line=>{
    if(f.wide)return true;
    const name=line.split(" ")[0];
    if(req.question.includes(name))return true;
    if(line.includes(" Lv.") || line.includes(" 현재 쿨타임 ") || line.includes(" DPS ") && line.includes(" · 사용 "))return f.skill;
    if(line.startsWith("보석 "))return f.skill;
    if(line.startsWith("미장착 각인서 "))return f.gear;
    return true;
  });
  const context=req.context && {...req.context,earlier,timing:f.timing?req.context.timing:[],
    practice:f.practice ? req.context.practice : req.context.practice.filter(s=>!(/전분|실전 기록|CPM/.test(s)))};
  // Keep original indices even when only some catalogue entries are sent.
  const catalog=req.catalog?.map((change,index)=>({index,change}))
    .filter(c=>allowTripodLabel(c.change,req.question));
  const terms=req.question.match(topics)??[];
  const stats=terms.filter(w=>["특화","신속","기량","치명"].includes(w));
  const relevant=catalog?.filter(c=>stats.some(w=>c.change.includes(w)));
  const narrow=!f.wide && !/트포|트라이포드|스킬|코어|보석|프리셋|조합|각인|슬롯|같이|동시|교체/.test(req.question)
    && stats.length===2 && !f.gear && relevant?.length && catalog && catalog.length>32;
  return {...req,setup,history,context,catalog:narrow?relevant:catalog};
}

export function answerGuide(limit:number) {
  if(limit===1024)return "결론과 꼭 필요한 조건만 1~2문장으로 답한다. 표와 별도 제목은 생략한다.";
  if(limit===2048)return "변경의 손익을 첫 문장에 쓰고 이유와 주의점을 한 문장씩만 덧붙인다. 요청하지 않은 비교표는 생략한다.";
  if(limit===4096)return "결론 한 줄과 선택지별 한 문장씩 최대 3줄로 답한다. 카드의 수치와 표를 반복하지 않는다.";
  return "요청한 조건별 결과를 한 표로 묶고 각 결론을 바꾸는 조건만 설명한다.";
}
