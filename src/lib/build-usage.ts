import type {CharacterProfile} from "../domain/character/character-mapper.ts";
import {gridOptions,gridGem,gridGems} from "../domain/combat/part-two-grid.ts";
import {ENGRAVING_NAMES} from "../data/engraving-catalog.ts";
import {GLAVIER_SKILL_TRIPODS} from "../data/generated/glavier-skill-data.ts";
import {hyperTripods} from "../domain/skill/glavier-skill-catalog.ts";

export const phases=["검색","편집","저장"] as const;
export type Phase=typeof phases[number];
export type Build={grid:string; sourceGrid?:string; items:[string,string,number][]};
export type BuildEvent=Build & {phase:Phase; day:string; hash:string};
const categories=new Map<string,Set<string>>();
function allow(kind:string,names:string[]){categories.set(kind,new Set(names))}
allow("코어",gridOptions.flat());
allow("그리드 젬",[...gridGems]);
allow("난무 구성",["기본형","철량추 + 반월섬","철량추 + 맹룡열파","철량추 + 선풍참혼","철량추 + 회선창","철량추 기타","4난무","기타"]);
allow("특성",["치명","특화","신속","기량"]);
allow("각인",ENGRAVING_NAMES);
allow("슬롯 +7",ENGRAVING_NAMES);
const skills=Object.keys(GLAVIER_SKILL_TRIPODS);
allow("스킬",[...skills,...Object.keys(hyperTripods)]);
for(const slot of ["피해","가속"])allow(slot+" 보석",skills);
allow("트포",Object.entries({...GLAVIER_SKILL_TRIPODS,...hyperTripods}).flatMap(([name,tiers])=>tiers.flat().map(t=>name+" · "+t)));
export const comboKinds=["각인 조합","특성 배분","슬롯 조합","코어 전환"];
export const buildKinds=[...categories.keys(),...comboKinds];
export function withCombos(items:Build["items"]){
  const all=items.slice();
  for(const [kind,label,size] of [["각인","각인 조합",5],["특성","특성 배분",4],["슬롯 +7","슬롯 조합",2]] as const){
    const selected=items.filter(([k])=>k===kind);
    if(selected.length!==size)continue;
    const key=selected.map(([,name,value])=>kind==="특성"?name+" "+value:name).sort().join(" / ");
    all.push([label,key,1]);
  }
  return all;
}
function validItem([kind,label,value]:Build["items"][number]){
  return categories.get(kind)?.has(label) && Number.isInteger(value) && value>=0 &&
    value<=({"그리드 젬":120,"난무 구성":1,"특성":16,"스킬":14,"코어":20,"각인":7,"슬롯 +7":7,"트포":1,"피해 보석":12,"가속 보석":12}[kind]??0);
}
export function buildSummary(p:CharacterProfile,style:string|null,grid:string|null,gems=p.gems,skills=p.skills):Build|null{
  if(p.className!=="창술사" || !style || !p.name)return null;
  const items:Build["items"]=[];
  function add(kind:string,label:string,n=1){
    const row:Build["items"][number]=[kind,label,n];
    if(validItem(row)&&!items.some(([k,l])=>k===kind&&l===label))items.push(row);
  }
  for(const c of p.arkGrid.cores)add("코어",c.name,c.point??0);
  for(const key of gridGems){
    const level=gridGem(p.arkGrid,key)?.level;
    if(level!=null)add("그리드 젬",key,level);
  }
  if(style==="절정" && grid==="222"){
    const ready=(name:string,min=10)=>skills.some(s=>s.name===name&&s.level>=min);
    const partner=["반월섬","맹룡열파","선풍참혼","회선창"].find(n=>ready(n));
    const variant=ready("철량추") ? partner?"철량추 + "+partner:"철량추 기타"
      : ready("반월섬")&&ready("청룡진")&&ready("맹룡열파")&&ready("회선창",7)?"4난무"
      : ready("반월섬")&&ready("청룡진")&&ready("질풍참",7)&&ready("선풍참혼",7)?"기본형":"기타";
    add("난무 구성",variant);
  }
  for(const t of p.arkPassive.stats??[])if(t.level!=null)add("특성",t.name,t.level);
  for(const e of p.engravingDetails){
    add("각인",e.name,e.enhanceLevel??0);
    if(e.enhanceLevel===7)add("슬롯 +7",e.name,7);
  }
  for(const g of gems)if(g.skill&&g.slot&&g.level)add(g.slot+" 보석",g.skill,g.level);
  for(const s of skills){
    if(s.level<2&&!Object.hasOwn(hyperTripods,s.name))continue;
    add("스킬",s.name,s.level);
    for(const t of s.tripods)add("트포",s.name+" · "+t.name);
  }
  return {grid:style+" "+(grid&&/^[1-3]{3}$/.test(grid)?grid:"미정"),items:items.sort()};
}
export function validBuild(x:unknown,day:string):x is BuildEvent{
  const b=x as BuildEvent;
  const validGrid=(v:unknown)=>typeof v==="string" && /^(절정|절제) ([1-3]{3}|미정)$/.test(v);
  return !!b && Object.keys(b).every(k=>["grid","items","day","hash","phase","sourceGrid"].includes(k)) &&
    b.day===day && phases.includes(b.phase) &&
    (!("sourceGrid" in b) || (b.phase!=="검색" && validGrid(b.sourceGrid))) &&
    typeof b.hash==="string" && /^[a-f0-9]{64}$/.test(b.hash) &&
    validGrid(b.grid) &&
    Array.isArray(b.items)&&b.items.length>0&&b.items.length<=100&&
    b.items.every(t=>Array.isArray(t)&&t.length===3&&validItem(t)) &&
    new Set(b.items.map(([k,l])=>k+l)).size===b.items.length;
}
export type BuildRow={phase:Phase;grid:string;kind:string;label:string;n:number;total:number};
