import type {FlurryMode} from "../domain/combat/flurry-cycle.ts";
import type {StarterCode} from "../domain/combat/pinnacle-apply.ts";

export const presetNames={"222":"연격 222","333":"창식이 333","113":"적기 113","122":"적기 122","232":"절제 232"};
export function requestedPreset(question:string){
  const q=question.replace(/\s/g,"").replaceAll("셋팅","세팅");
  if(/비교|추천|최적|어때|어떻|왜|장단점|하지마|말고|제외|얼마|알려|설명|차이|안바|질문|효율|지말|가능|바꾸면|바꾸는|바꾸고싶지|유지|말아/.test(q))return;
  if (/(?:절제)?232(?:절제)?(?:세팅|프리셋|트리|세트)?(?:으로|로|을|를)?(?:세팅)?(?:해|바꿔|전환|변경|적용|맞춰|만들|짜|갈래)/.test(q)) {
    return {code:"232" as const,mode:"auto" as const};
  }
  const match=q.match(/(연격|222|창식이?|333|113|122)(?:적기)?(기본형?|철량추|4난무|사난무)?(?:세팅|프리셋|트리|세트)?(?:으로|로|을|를)?(?:세팅)?(?:해|바꿔|바꾸고싶|전환|변경|적용|맞춰|만들|짜|세팅해|하고싶|갈래)/);
  if(!match)return;
  const code:StarterCode=match[1]==="연격"?"222":match[1].startsWith("창식")?"333":match[1] as StarterCode;
  const mode:FlurryMode=code!=="222"?"auto":/철량추/.test(q)?"iron":/4난무|사난무/.test(q)?"four":q.includes("기본")?"basic":"auto";
  return {code,mode};
}
