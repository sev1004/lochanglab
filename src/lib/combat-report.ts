export type ReportLine={name:string;uses:string;back:string;cool:string};
export type ReportBuild="222"|"333"|"113"|"122"|"절제"|"기타";
export type ReportData={build?:ReportBuild;seconds:number;rows:ReportLine[]};
export function reportSeconds(time:string){
  const a=time.trim().split(":");
  if(a.length>3||a.some((x,i)=>!/^\d{1,5}$/.test(x)||i>0&&Number(x)>=60))return 0;
  const seconds=a.reduce((s,x)=>60*s+Number(x),0);
  return seconds<=86400?seconds:0;
}
export function cpm(uses:string,seconds:number){
  return seconds>0 && /^\d{1,4}$/.test(uses)? +(60*Number(uses)/seconds).toFixed(2):null;
}
export function validReport(rows:ReportLine[],names:string[]){
  return !!rows.length && rows.length<=30 && new Set(rows.map(r=>r.name)).size===rows.length &&
    rows.every(r=>names.includes(r.name)&&/^\d{1,4}$/.test(r.uses)&&
      [r.cool,r.back].every(n=>!n||(/^\d{1,3}(\.\d{1,2})?$/.test(n)&&+n<=100)));
}
export function reportLines({seconds,rows,build}:ReportData){
  return ["사용자 확인 전투 분석기 · "+(build??"세팅 미확인")+" · 전투 "+seconds+"초 · 실전 CPM은 스킬별 분당 사용 횟수",
    ...rows.map(r=>r.name+" "+r.uses+"회 · "+cpm(r.uses,seconds)+" CPM"+
    (r.cool?" · 쿨타임 비율 "+r.cool+"%":"")+(r.back?" · 백어택 "+r.back+"%":""))];
}

// Preserve one legible reading for review. Never resolve a tie by pass order.
export function reportVote(values:string[]){
  const hits=values.filter(Boolean);
  const majority=hits.find(v=>hits.filter(x=>x===v).length>=2);
  return {value:majority??(hits.length===1?hits[0]:""), review:hits.length>0&&!majority};
}
