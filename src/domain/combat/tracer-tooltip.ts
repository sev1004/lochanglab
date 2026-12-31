import { compact } from "./tracer-grid.ts";

// A tooltip is a level-specific observation, not a pre-buff damage coefficient.
export type TooltipVariant = {label:string; hits:number[]; damage:number; draw?:number};
export type TracerTooltip = {
  variants:TooltipVariant[];
  weakSeconds:number;
};

const plain = (s:string)=>s.replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim();
const variant = (label:string,hits:number[],draw?:number):TooltipVariant=>({
  label,hits,damage:hits.reduce((a,b)=>a+b,0),draw,
});

function variantsFor(name:string,text:string,values:number[]):TooltipVariant[]{
  if(!values.length || !values.every(n=>Number.isSafeInteger(n)&&n>0))return [];
  const key=compact(name);
  const draw=(hits:number[][])=>hits.map((row,i)=>variant("드로우 "+(i+1)+"단계",row,i+1));
  if(/드로우 단계에 따라/.test(text)){
    if(key==="이그니션드로우" && values.length===4 && /3단계에서/.test(text))
      return draw([[values[0]],[values[1]],values.slice(2)]);
    return values.length===3 && /3단계\s*[\d,]+의 피해/.test(text) ? draw(values.map(v=>[v])) : [];
  }
  if(key==="퀘이사레조넌스홀" && values.length===2 && /3\.0m 이내.*기존 피해 대신/.test(text))
    return [variant("외곽",[values[0]]),variant("중심 3m 이내",[values[1]])];
  if(key==="퓨실레이드" || key==="애로우슬램"){
    const unit=key==="퓨실레이드"?"발":"회";
    if(values.length!==1 || !text.includes("최대 3"+unit))return [];
    return [1,2,3].map(n=>variant(n+unit+" 적중",Array(n).fill(values[0])));
  }
  if(values.length===1 && !/대신|발당|타격마다/.test(text))
    return [variant(text.includes("총 ")?"전체 적중":"기본",values)];
  // Only add components whose descriptions establish that the hits coexist.
  const counts:Record<string,number>={"블리츠샷":3,"레조넌스볼트":2,"익시드배러지":2,"아스트라에코":6};
  return counts[key]===values.length ? [variant("전체 적중",values)] : [];
}

export function readTracerTooltip(name:string,tooltip?:string|null,level?:number):TracerTooltip {
  const empty={variants:[],weakSeconds:0};
  if(!tooltip)return empty;
  let blocks:unknown;
  try {blocks=JSON.parse(tooltip)}catch{return empty}
  if(!blocks||typeof blocks!=="object")return empty;
  for(const block of Object.values(blocks)){
    if(block?.type==="BlinkLineStart")break;
    if(typeof block?.value!=="string")continue;
    const text=plain(block.value);
    if(/다음 스킬 레벨|^PvP\b/.test(text.replace(/^\|/,"")))break;
    const observed=text.match(/^스킬 레벨\s*(\d+)/);
    if(observed&&level!=null&&Number(observed[1])!==level)return empty;
    if(block.type!=="SingleTextBox" || !text.includes("피해"))continue;
    const html:string=block.value;
    const values=Array.from(html.matchAll(/<font\b[^>]*color\s*=\s*['"]#ffbb00['"][^>]*>\s*([\d,]+)\s*<\/font>/gi),
      match=>Number(match[1].replaceAll(",","")));
    if(!values.length)continue;
    const weak=text.match(/적중된 적은 ([\d.]+)\s*초 동안[^.]*치명타 공격에 받는 피해가 8(?:\.0)?% 증가/);
    return {variants:variantsFor(name,text,values),weakSeconds:weak?Number(weak[1]):0};
  }
  return empty;
}
