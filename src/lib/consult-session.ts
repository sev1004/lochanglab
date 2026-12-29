import {readCpmTopic, type SettingCpmTopic} from "../domain/combat/consult-setting-question.ts";
import {readWaitTopic, type WaitTopic} from "../domain/combat/consult-wait-timing.ts";
import {readTopic, type ComparisonTopic} from "../domain/combat/consult-opportunity.ts";
import type { Metrics } from "./glavier-consult.ts";

export const historyLimit=60;
export const questionLimit=3000;
export const secretText=(s:string)=>/sk-[\w-]{12,}|eyJ[\w-]{15,}\.|Bearer\s+\S{10,}/i.test(s);
export type RecordTurn={
  question:string;answer:string;current:Metrics;offline:boolean;calculated?:boolean;recovered?:boolean;
  recap?:string; sourceKeys?:string[];
  comparison?:ComparisonTopic;
  waitTopic?:WaitTopic;
  cpmQuestion?:string; // older records
  cpmTopic?:SettingCpmTopic;
  practiceBuild?:string; practiceTopic?:string;
};
export function sessionKey(server:string,name:string) {
  return "glavier-consult:v1:"+JSON.stringify([server,name]);
}
export function summarize(summary:string,turn:RecordTurn) {
  const line=turn.question.replace(/\s+/g," ").slice(0,160)+" → "+
    turn.answer.replace(/\s+/g," ").slice(0,150);
  return [...summary.split("\n").filter(Boolean),line].slice(-20).join("\n");
}
export function parseSession(raw:string|null) {
  const data=JSON.parse(raw||"{}");
  const records:RecordTurn[]=[];
  if(Array.isArray(data?.records)) for(const item of data.records.slice(-historyLimit)) {
    if(typeof item?.question!=="string" || typeof item.answer!=="string" ||
      !Number.isFinite(item.current?.dps) || secretText(JSON.stringify(item))) continue;
    records.push({question:item.question.slice(0,questionLimit),answer:item.answer.slice(0,15000),
      sourceKeys:Array.isArray(item.sourceKeys) ? item.sourceKeys.slice(0,8).filter((k:unknown)=>typeof k==="string" && k.length<=256) : [],
      current:item.current,offline:!!item.offline,calculated:!!item.calculated,recovered:!!item.recovered,
      comparison:readTopic(item.comparison),
      waitTopic:readWaitTopic(item.waitTopic),
      cpmTopic:readCpmTopic(item.cpmTopic),
      cpmQuestion:typeof item.cpmQuestion==="string"?item.cpmQuestion.slice(0,questionLimit):undefined,
      practiceBuild:typeof item.practiceBuild==="string"?item.practiceBuild.slice(0,4):undefined,
      practiceTopic:typeof item.practiceTopic==="string"?item.practiceTopic.slice(0,50):undefined,
      recap:typeof item.recap==="string"?item.recap.slice(0,4000):""});
  }
  const clean=(v:unknown,n:number)=>typeof v==="string"&&!secretText(v)?v.slice(0,n):"";
  return {records,memo:clean(data?.memo,1200),summary:clean(data?.summary,6500)};
}

// Keep the previous actionable results near the question, even after reloading
// the page. They describe that turn only and never become validation evidence.
export function describeTurn(turn:Pick<RecordTurn,"question"|"answer"|"recap"> & {
  cards: readonly {label:string; stats:Metrics}[];
  comparisons?:readonly {label:string; ranking:readonly {label:string; dps:number}[]}[];
}) {
  if(turn.recap) return turn.recap;
  const excerpt=(s:string,n:number)=>s.length<=n ? s :
    s.slice(0,Math.ceil(n*0.65)-3)+" … "+s.slice(-Math.floor(n*0.35));
  const lines=[
    excerpt(turn.question,800),
    ...(turn.comparisons??[]).flatMap(c=>c.ranking[0] ?
      [c.label+" "+c.ranking[0].label+" DPS "+Math.round(c.ranking[0].dps)]:[]),
    ...turn.cards.map((c,i)=>(i+1)+"안 "+c.label+" DPS "+c.stats.dps+" 공속 "+c.stats.attackSpeed+" 이속 "+c.stats.moveSpeed)
  ];
  const recap=lines.join("\n").slice(0,3200);
  return recap+"\n"+excerpt(turn.answer,Math.min(3000,3999-recap.length));
}
