// Standard API pricing in billionths of a dollar per token (2026-12-30).
// https://developers.openai.com/api/docs/pricing/
export type ConsultCost = {
  requests:number; questions:number; retries:number; missing:number;
  input:number; cached:number; output:number; costNano:number; retryNano:number;
};
export type CostDay = ConsultCost & {day:string};

export function measureCost(model:string, usage:unknown, step:string|null):ConsultCost {
  const u=usage as {input_tokens?:number;output_tokens?:number;input_tokens_details?:{cached_tokens?:number}} | undefined;
  const input=u?.input_tokens, output=u?.output_tokens, cached=u?.input_tokens_details?.cached_tokens??0;
  const known=model==="gpt-6-luna" && typeof input==="number" && typeof output==="number" &&
    [input,output,cached].every(n=>Number.isSafeInteger(n) && n>=0) && cached<=input;
  const [read,hit,write]=known && input>272000 ? [200,20,750] : [100,10,500];
  const costNano=known ? (input-cached)*read+cached*hit+output*write : 0;
  return {requests:1,questions:Number(step!=="retry" && step!=="continue"),retries:Number(step==="retry"),
    missing:Number(!known),input:known?input:0,cached:known?cached:0,output:known?output:0,
    costNano,retryNano:step==="retry"?costNano:0};
}

export function monthlyCost(days:CostDay[], today:string) {
  const month=today.slice(0,7);
  const tracked=days.filter(d=>d.day.startsWith(month) && d.day<=today).sort((a,b)=>a.day.localeCompare(b.day));
  const total=tracked.reduce((sum,d)=>sum+d.costNano,0);
  const [year,m,date]=today.split("-").map(Number);
  const last=new Date(Date.UTC(year,m,0)).getUTCDate();
  // Exclude the first (possibly partial) and the current KST day. Include idle days.
  const completed=tracked.filter(d=>d.day<today);
  const first=completed[0];
  const elapsed=first ? date-Number(first.day.slice(-2))-1 : 0;
  const full=completed.slice(1);
  const projection=elapsed>0 && !tracked.some(d=>d.missing)
    ? completed.reduce((s,d)=>s+d.costNano,0) + full.reduce((s,d)=>s+d.costNano,0)/elapsed*(last-date+1)
    : null;
  return {total,projection:projection===null?null:Math.max(total,projection),start:tracked[0]?.day};
}
