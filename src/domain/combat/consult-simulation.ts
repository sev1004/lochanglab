import type { CharacterProfile } from "../character/character-mapper.ts";
import type { Scenario } from "../../lib/glavier-consult.ts";
import { compatible, type Change } from "./free-optimizer.ts";

export function simulationCandidate(p:CharacterProfile,available:Change[],scenario:Scenario){
  const changes:Change[]=[];
  const labels:string[]=[];
  for(const index of scenario.indices){
    const change=available[index];
    if(!change||!compatible(changes,change)) return null;
    changes.push(change);
    labels.push(change.text);
  }
  let profile=changes.reduce((q,c)=>c.apply(q),p);
  if(scenario.support==="off"){
    profile={...profile,support:undefined};
    labels.push("서폿 제외");
  } else if(scenario.support==="full"){
    const s=profile.support;
    if(!s || !s.skills.some(skill=>skill.gain))return null;
    profile={...profile,support:{...s,enabled:{...s.enabled,attack:true},uptime:{...s.uptime,attack:100}}};
    labels.push("서폿 공증 100%");
  }
  if(scenario.stacks!==-1){
    if(!profile.engravingDetails.some(e=>e.name==="아드레날린"))return null;
    profile={...profile,partTwo:{...profile.partTwo,adrenalineStacks:scenario.stacks}};
    labels.push("아드 "+scenario.stacks+"중첩");
  }
  const crit=scenario.critSynergy===-1?undefined:scenario.critSynergy;
  if(crit!=null) labels.push("치적 시너지 "+crit+"%");
  const back=scenario.backRate===-1?undefined:scenario.backRate;
  if(back!=null) labels.push("백어택 "+back+"%");
  const previewOnly=back!=null || crit!=null || scenario.support!=="current" || scenario.stacks!==-1 || !changes.length;
  const label=(previewOnly?"비교 전용 · ":"")+(labels.join(" / ")||"현재 세팅");
  if(label.length>320)return null;
  return {changes,profile,crit,back,previewOnly,label};
}
