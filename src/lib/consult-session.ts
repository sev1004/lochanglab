import type { Metrics } from "./glavier-consult.ts";

export const historyLimit=30;
export const secretText=(s:string)=>/sk-[\w-]{12,}|eyJ[\w-]{15,}\.|Bearer\s+\S{10,}/i.test(s);
export type RecordTurn={
  question:string;answer:string;current:Metrics;offline:boolean;calculated?:boolean;
  recap?:string; sourceKeys?:string[];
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
    records.push({question:item.question.slice(0,3000),answer:item.answer.slice(0,15000),
      sourceKeys:Array.isArray(item.sourceKeys) ? item.sourceKeys.slice(0,8).filter((k:unknown)=>typeof k==="string" && k.length<=256) : [],
      current:item.current,offline:!!item.offline,calculated:!!item.calculated,
      recap:typeof item.recap==="string"?item.recap.slice(0,3600):""});
  }
  const clean=(v:unknown,n:number)=>typeof v==="string"&&!secretText(v)?v.slice(0,n):"";
  return {records,memo:clean(data?.memo,1200),summary:clean(data?.summary,6500)};
}
