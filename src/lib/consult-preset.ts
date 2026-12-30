import type {FlurryMode} from "../domain/combat/flurry-cycle.ts";
import type {StarterCode} from "../domain/combat/pinnacle-apply.ts";
import {controlPresets} from "../domain/combat/part-two-grid.ts";
import {controlCores,pinnacleSuggestions} from "../data/pinnacle-suggestions.ts";

export const presetNames={"222":"연격 222","333":"창식이 333","113":"적기 113","122":"적기 122","232":"절제 232","112":"절제 112","절제222":"절제 222","절제333":"절제 333"} satisfies Record<StarterCode,string>;
export function controlPresetContext(question:string, style:string|null, grid?:string|null) {
  if (!question.includes("절제") && style!=="절제") return [];
  if (!question.includes("절제") && /절정|연격(?!\s*난무)|창식|적기/.test(question)) return [];
  const named=controlPresets.filter(p=>question.includes(p.grid));
  const refs=named.length ? named : controlPresets.filter(p=>p.grid===grid && style==="절제");
  return refs.map(({code})=>{
    const spec=pinnacleSuggestions[code];
    return "절제 공유본 참고용 · 현재 세팅과 다를 수 있음 · "+presetNames[code]+" · "+controlCores[code]+
      " · "+spec.tripods+" · "+spec.gems+" · "+spec.stats+" · "+spec.engravings+
      " · 123초 횟수 방식. 실전 기록이나 최적값으로 간주하지 않음.";
  });
}

export function requestedPreset(question:string,style?:string|null){
  const q=question.replace(/\s/g,"").replaceAll("셋팅","세팅");
  if(/비교|추천|최적|어때|어떻|왜|장단점|하지마|말고|제외|얼마|알려|설명|차이|안바|질문|효율|지말|가능|바꾸면|바꾸는|바꾸고싶지|유지|말아/.test(q))return;
  const control=q.match(/(112|232|222|333)(?:맹난최판)?(?:출수작열)?(?:절제)?(?:세팅|프리셋|트리|세트)?(?:으로|로|을|를)?(?:세팅)?(?:해|바꿔|바꾸고싶|전환|변경|적용|맞춰|만들|짜|하고싶|갈래)/);
  if (control) {
    const grid=control[1];
    const target=/절제(?:세팅|프리셋)?(?:222|333)|(?:222|333)(?:맹난최판)?(?:출수작열)?절제|맹난최판|출수작열/.test(q);
    if(grid==="112" || grid==="232" || target || (style==="절제" && !/절정|연격(?!난무)|창식/.test(q))){
      const preset=controlPresets.find(p=>p.grid===grid);
      if(preset)return {code:preset.code,mode:"auto"} as const;
    }
  }
  const match=q.match(/(연격|222|창식이?|333|113|122)(?:적기)?(기본형?|철량추|4난무|사난무)?(?:세팅|프리셋|트리|세트)?(?:으로|로|을|를)?(?:세팅)?(?:해|바꿔|바꾸고싶|전환|변경|적용|맞춰|만들|짜|세팅해|하고싶|갈래)/);
  if(!match)return;
  const code:StarterCode=match[1]==="연격"?"222":match[1].startsWith("창식")?"333":match[1] as StarterCode;
  const mode:FlurryMode=code!=="222"?"auto":/철량추/.test(q)?"iron":/4난무|사난무/.test(q)?"four":q.includes("기본")?"basic":"auto";
  return {code,mode};
}
