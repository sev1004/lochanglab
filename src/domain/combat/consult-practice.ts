import type {ReportBuild, ReportData} from "../../lib/combat-report.ts";

// One entry per skill. The slope is the damage difference between 0% and
// 100% back attacks, already weighted by casts, uptime and buff states.
export type Exposure = {
  name: string;
  rate: number;
  total: number;
  uses: number;
  backGain: number;
  blueGain: number;
  blueUses: number;
  forcedUses: number;
  freeBack: number;
};
export type ExposureMap = Map<string,Exposure>;
export function addExposure(rows:ExposureMap, name:string, rate:number, uses:number,
  total:number, backGain:number, blueGain:number, blueUses:number, forcedUses=0, freeBack=total+backGain*(1-rate/100)) {
  if (!(uses>0)) return;
  const row=rows.get(name)??{name,rate,total:0,uses:0,backGain:0,blueGain:0,blueUses:0,forcedUses:0,freeBack:0};
  row.total+=total;
  row.uses+=uses;
  row.backGain+=backGain;
  row.blueGain+=blueGain;
  row.blueUses+=blueUses;
  row.forcedUses+=forcedUses;
  row.freeBack+=freeBack;
  rows.set(name,row);
}

export const practiceQuestion="현재 사이클에서 스킬 한 번을 놓치거나 백어택, 청룡진이 빠지면 얼마나 손해야?";
const shortcuts:Record<string,string>={적필:"적룡필살",적포:"적룡포",굉열:"굉열파",맹룡:"맹룡열파",유성:"유성강천",사두:"사두룡격",반월:"반월섬"};
const compact=(s:string)=>s.replace(/\s/g,"");
const backPattern=/백어택|백한번|백을?놓|백을?잡|백적중|백비율|백률|백을?못|백(?:이|은|을|이랑|으로)?\d|백퍼센트|노백|옆구리/;
const lossPattern=/놓치|놓쳤|못맞|한번빠|한번빗|한발빠|한번날|한번못|삑|빗나|못넣|한번스킵|한번손실|한번안|한번누락|한번끊/;
const skillIn=(q:string,names:string[])=>names.find(n=>q.includes(compact(n))) ??
  Object.entries(shortcuts).find(([short,name])=>names.includes(name)&&q.includes(short))?.[1];

export function practiceRequest(question:string, previous:string, names:string[], build:ReportBuild) {
  let q=compact(question).replaceAll("1회","한번").replaceAll("1번","한번");
  const follow=/^(그럼|그러면|그런데|근데|그렇다면)?(?:백(?:어택)?)?\d{1,3}(?:\.\d+)?(?:%|퍼|프로)?(?:는|은|면|라면|이면|일때|일땐|일경우|는어때)?[?.!]*$/.test(q);
  if(follow && !q.startsWith("백") && backPattern.test(compact(previous))) {
    const scope=previous===practiceQuestion ? "" : (skillIn(compact(previous).replaceAll("청룡진",""),names)??"");
    q=scope+"백어택"+q;
  }
  const isAll=question===practiceQuestion;
  // 청룡진 here names the buff and not necessarily its own hit.
  const targetText=q.replaceAll("청룡진","");
  const skill=skillIn(targetText,names);
  const targets=names.filter(n=>n && (targetText.includes(compact(n)) ||
    Object.entries(shortcuts).some(([k,v])=>v===n&&targetText.includes(k))));
  const position=/백(?:으로|을)?(?:잡|돌|갈|가서|가야)|옆(?:구리)?에서|옆딜|백포지션/.test(q);
  const back=position||backPattern.test(q);
  const blue=/청룡진|청룡버프/.test(q);
  const miss=lossPattern.test(q)&&!back&&!blue;
  if(!isAll && !back && !(miss&&skill) && !(blue&&/손해|손실|빠지|못받|끝나/.test(q)))return;
  // Mixed gear and strategy questions still go through the adviser.
  if(!isAll && (/각인|기습|아드|예둔|마효|질증|돌대|프리셋|특성|트포|보석|시너지|변경|바꿔|적용해|최적화|추천|운명|강제|심공|연가|기다|대기|뒤잡|고민|[xX]|쿨|CPM|초|공속|이속|치적|치명|신속|기량|특화|전환|세팅|셋팅|왜|이유|공략|어떻게|방법|우선순위/i.test(q)
      ||new Set(targets).size>1))return;
  const grids=[...q.matchAll(/222|333|113|122|창식이?|연격|절제|적기/g)].map(m=>m[0]);
  if(grids.some(g=>g==="적기"?!["113","122"].includes(build):
      (g==="연격"?"222":g.startsWith("창식")?"333":g)!==build))return;
  if(!isAll && back && !position && !/\d|전분|손해|손실|차이|비교|몇|딜|피해|손익|노백|옆구리|못|한번|한발|놓치|놓쳤|영향|dps/i.test(q))return;
  const values=back && !isAll ? [...q.replace(/222|333|113|122/g,"").matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0])):[];
  if(values.some(v=>v>100)||values.length>4||/퍼센트포인트|%p|[+−-]\d|회|분당|골드/i.test(q))return;
  const once=back && (position||/한번|한발|놓치|놓쳤/.test(q)) && !values.length;
  return {skill: isAll?undefined:skill,back,blue:isAll||blue,miss:isAll||miss,once:isAll||once,position,
    rates:once&&!isAll?[]:values.length?[...new Set(values)]:/노백|옆구리|백을?못/.test(q)?[0]:[70,80,90,100]};
}
const format=(v:number)=>Math.abs(v)>=1e7 ? (v/1e8).toFixed(3)+"억" : Math.round(v).toLocaleString("ko-KR");
const signed=(v:number)=>(v>0?"+":"")+format(v);
const pct=(v:number)=>(v>0?"+":"")+v.toFixed(2)+"%";
type Base={dps:number;seconds:number;exposure?:Exposure[]};
export function practiceComparison(base:Base, build:ReportBuild, report?:ReportData) {
  const rows=base.exposure;
  if(!rows?.length || !(base.dps>0 && base.seconds>0))return;
  const records=report?.build===build && build!=="기타"?report.rows:[];
  const compared=rows.flatMap(r=>{
    const log=records.find(x=>x.name===r.name);
    if(!log || !Number(log.uses) || !log.back.trim() || !(r.backGain>0))return [];
    const rate=Number(log.back);
    if(!(rate>=0&&rate<=100))return [];
    // A log reports all hits. Only the non-forced fraction is editable.
    const editable=r.uses-r.forcedUses;
    if(editable<=0 || rate*r.uses+1e-8<100*r.forcedUses)return [];
    const from=(100*r.forcedUses+editable*r.rate)/r.uses;
    const target=Math.max(0,Math.min(100,(rate*r.uses-100*r.forcedUses)/editable));
    return [{name:r.name,from:+from.toFixed(2),to:rate,delta:r.backGain*(target-r.rate)/100/base.seconds}];
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  return {compared,delta:compared.reduce((sum,r)=>sum+r.delta,0)};
}
// Waiting for a back attack is worth it only while (1 - risk) * back > side.
export function positionTrade(row:Exposure) {
  const uses=row.uses-row.forcedUses;
  if(uses<=0 || row.freeBack<=0 || row.backGain<=0 || row.backGain>=row.freeBack)return;
  return {back:row.freeBack/uses,side:(row.freeBack-row.backGain)/uses,risk:row.backGain/row.freeBack*100};
}

export function practiceHints(base:Base) {
  if(!base.exposure?.length)return [];
  return [...base.exposure].sort((a,b)=>b.total-a.total).slice(0,10).map(row=>{
    const trade=positionTrade(row);
    const penalty=(v:number)=>(100*v/(base.seconds*base.dps)).toFixed(2)+"%";
    return row.name+" · 현재 구간 총피해 대비 1회 빗나감 "+penalty(row.total/row.uses)+
      (row.blueUses>0?" · 청룡진만 1회 누락 "+penalty(row.blueGain/row.blueUses):"")+
      (trade?" · 일반 백을 옆으로 1회 "+penalty(trade.back-trade.side)+" · 백 이동 실패 손익분기 "+trade.risk.toFixed(2)+"%":"")+
      (row.forcedUses>0?" · 강제 백 "+row.forcedUses.toFixed(2)+"회":"");
  });
}

export function practiceAnswer(base:Base, request:NonNullable<ReturnType<typeof practiceRequest>>,
  build:ReportBuild, report?:ReportData) {
  const rows=base.exposure?.filter(r=>!request.skill||r.name===request.skill);
  if(!rows?.length)return "현재 사이클에 비교할 스킬 사용 기록이 없어요.";
  const lines:string[]=[];
  const ranked=(metric:(r:Exposure)=>number)=>rows.map(row=>({row,value:metric(row)}))
    .filter(r=>r.value>0).sort((a,b)=>b.value-a.value).slice(0,3);
  const list=(title:string, metric:(r:Exposure)=>number)=>{
    const top=ranked(metric);
    if(top.length)lines.push("**"+title+"**",...top.map(({row,value})=>"- "+row.name+" · "+format(value)+" 손실"));
  };
  if(request.miss)list("한 번 빗나갈 때 평균 피해 손실",r=>r.total/r.uses);
  if(request.blue && (build!=="절제" || !request.miss || rows.some(r=>r.blueUses>0))){
    if(rows.some(r=>r.blueUses>0))list("청룡진을 받은 공격에서 버프만 한 번 빠질 때",r=>r.blueUses>0?r.blueGain/r.blueUses:0);
    else lines.push("현재 사이클에서 청룡진을 받은 공격이 없어요.");
    if(rows.some(r=>r.blueUses>0)&&!rows.some(r=>r.blueGain>0))lines.push("청룡진 치적 버프로 늘어나는 피해가 없어요.");
  }
  if(request.back){
    const slope=rows.reduce((v,r)=>v+r.backGain,0);
    const delta=(rate:number)=>rows.reduce((v,r)=>v+r.backGain*(rate-r.rate)/100,0)/base.seconds;
    if(slope>0){
      const target=request.skill?request.skill+"만":"모든 스킬";
      if(request.once)list("백 대신 옆에서 한 번 맞힐 때 평균 피해 손실",r=>r.uses>r.forcedUses?r.backGain/(r.uses-r.forcedUses):0);
      if(request.position){
        const trades=ranked(r=>r.uses>r.forcedUses ? r.backGain/(r.uses-r.forcedUses) : 0)
          .flatMap(({row})=>{
            const t=positionTrade(row);
            return t?["- "+row.name+" · 백 "+format(t.back)+" / 옆 "+format(t.side)+" · 손익분기 "+t.risk.toFixed(2)+"%"]:[];
          });
        if(trades.length)lines.unshift("**백을 잡다가 아예 못 맞힐 확률이 아래 기준보다 높으면 지금 옆에서 치는 편이 유리해요.**",
          ...trades,"옆에서는 확실히 맞고, 이동하면 백 적중 또는 완전 빗나감만 생긴다고 가정했어요. 이동 중 버프 종료와 다음 스킬 지연은 제외했어요.");
      }
      if(request.rates.length){
        const rates=new Set(rows.filter(r=>r.backGain>0).map(r=>r.rate));
        lines.push("**"+target+" 백어택 비율별 예상 DPS**",
          "현재 "+(rates.size===1?[...rates][0]+"%":"스킬별 설정")+" · "+format(base.dps));
        for(const rate of request.rates){
          const diff=delta(rate);
          lines.push("- "+rate+"% → "+format(base.dps+diff)+" ("+signed(diff)+" · "+pct(diff/base.dps*100)+")");
        }
        if(request.rates.length===2){
          const [a,b]=request.rates, diff=delta(b)-delta(a);
          lines.push(a+"% → "+b+"%의 차이는 DPS "+signed(diff)+" ("+pct(diff/(base.dps+delta(a))*100)+")예요.");
        }
      }
    }else lines.push("현재 조건에서는 백어택 비율을 바꿔도 DPS가 같아요.");
    const match=request.rates.length?practiceComparison({...base,exposure:rows},build,report):undefined;
    if(match?.compared.length){
      lines.push("**전분 백어택 비율을 대입한 예상 DPS "+format(base.dps+match.delta)+"**",
        "기록이 있는 "+match.compared.length+"개 스킬만 변경 · 전체 DPS "+signed(match.delta),
        ...match.compared.slice(0,3).map(r=>"- "+r.name+" "+r.from+"% → "+r.to+"% · DPS "+signed(r.delta)));
    }else if(report && request.rates.length)lines.push("같은 세팅에서 비교 가능한 전분 백어택 기록이 없어 현재 설정만 썼어요.");
  }
  if(request.miss && request.back){
    const leading=ranked(r=>r.total/r.uses)[0]?.row;
    if(leading && leading.backGain>0 && leading.uses>leading.forcedUses){
      const trade=positionTrade(leading);
      if(trade)lines.unshift("**"+leading.name+" 기준으로 백을 잡다 통째로 놓칠 위험이 "+trade.risk.toFixed(2)+"%를 넘으면 옆에서 바로 치는 게 유리해요.**",
        "옆에서는 확실히 맞고, 이동하면 백으로 맞히거나 빗나가는 두 경우만 비교했어요.");
    }
  }
  lines.push("사용 횟수와 순서, 운명 발동은 유지했어요.");
  if(request.back && rows.some(r=>r.forcedUses>0))lines.push("입력 비율은 강제 백어택을 제외한 타격에만 적용해요. 전분은 강제 백어택 비중을 뺀 뒤 환산해요.");
  if(request.miss||request.blue)lines.push("한 번의 피해 손실은 각각 따로 계산했어요. 이후 게이지나 쿨 밀림은 제외했어요.");
  return lines.join("\n");
}
