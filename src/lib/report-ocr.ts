import {reportVote,type ReportLine} from "./combat-report.ts";

// Use the attack-info table width as the scale. Only text columns enter OCR.
export async function readCombatTable(file:File,names:string[],signal:AbortSignal){
  if(file.size>15*1024*1024||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error("image");
  const image=await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  canvas.width=1464;
  canvas.height=Math.round(image.height*canvas.width/image.width);
  if(canvas.height>3200 || canvas.height<45){image.close();throw Error("size");}
  const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  image.close();
  const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
  let threshold=143;
  const bright=(x:number,y:number)=>{
    const i=(y*1464+x)*4;
    return Math.min(data[i],data[i+1],data[i+2])>threshold;
  };
  const bands:number[]=[];
  let last=-20;
  for(let y=0;y<canvas.height;y++){
    let n=0;
    for(let x=448;x<1410;x++)if(bright(x,y))n++;
    if(n<16||n>530)continue;
    if(y-last>12)bands.push(y);
    last=y;
  }
  const starts=bands.filter(y=>{
    let left=0;
    for(let j=y;j<y+14;j++)for(let x=62;x<120;x++)if(bright(x,j))left++;
    return left>25;
  }).slice(0,32);
  if(!starts.length)return {rows:[] as ReportLine[],review:[] as number[]};
  const {createWorker,PSM}=await import("tesseract.js");
  signal.throwIfAborted();
  const root=new URL((process.env.__NEXT_ROUTER_BASEPATH||"")+"/ocr/",location.origin).href;
  const worker=await createWorker(["kor","eng"],1,{workerPath:root+"worker.min.js",corePath:root,langPath:root,workerBlobURL:false});
  try{
    signal.throwIfAborted();
    async function column(x:number,w:number,digits=false){
      const strip=document.createElement("canvas");
      strip.width=(w+16)*3;strip.height=starts.length*105;
      const c=strip.getContext("2d")!;
      c.fillStyle="white";c.fillRect(0,0,strip.width,strip.height);
      c.fillStyle="black";
      starts.forEach((y,i)=>{
        for(let j=-5;j<22;j++)for(let k=0;k<w;k++){
          if(bright(x+k,y+j))c.fillRect((k+8)*3,i*105+(j+10)*3,3,3);
        }
      });
      await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK,tessedit_char_whitelist:digits?"0123456789.%":""});
      signal.throwIfAborted();
      const {data}=await worker.recognize(strip,{}, {blocks:true});
      const values=starts.map(()=>"");
      for(const block of data.blocks??[])for(const p of block.paragraphs)for(const line of p.lines){
        const i=Math.floor((line.bbox.y0+line.bbox.y1)/210);
        if(i<values.length)values[i]+=line.text.replace(/\s/g,"");
      }
      return values;
    }
    // Pale anti-aliased strokes disappear at a single cutoff. Match only
    // unambiguous names in the skill dictionary, never pass raw OCR to chat.
    const passes:Array<Record<"labels"|"uses"|"back"|"cool",string[]>>=[];
    for(const n of [110,145,175]){
      threshold=n;
      passes.push({
        labels:await column(62,186),
        uses:await column(1160,92,true),
        back:await column(636,114,true),
        cool:await column(464,116,true),
      });
    }
    function match(s:string){
      const text=s.replaceAll("륭","룡").replaceAll("참식","창식");
      const candidates=names.filter(n=>{
        const a=n.replace(/\s/g,"");
        return a.length===text.length && [...a].filter((c,i)=>c!==text[i]).length<=1;
      });
      return candidates.find(n=>n.replace(/\s/g,"")===text)??(candidates.length===1?candidates[0]:"");
    }
    const review:number[]=[];
    const rows:ReportLine[]=[];
    starts.forEach((_,i)=>{
      let uncertain=false;
      function vote(values:string[]){
        const result=reportVote(values);
        uncertain ||= result.review;
        return result.value;
      }
      const name=vote(passes.map(p=>match(p.labels[i])));
      if(name&&!passes.some(p=>p.labels[i]===name.replace(/\s/g,"")))uncertain=true;
      const counts=passes.map(p=>p.uses[i]).filter(s=>/^\d{1,4}$/.test(s));
      const uses=vote(counts);
      if(!name&&!uses&&!uncertain)return;
      function percent(field:"cool"|"back"){
        return vote(passes.map(p=>p[field][i]).filter(s=>/^\d{1,3}\.\d{2}%?$/.test(s)&&parseFloat(s)<=100).map(s=>s.replace("%","")));
      }
      rows.push({name,uses,back:percent("back"),cool:percent("cool")});
      if(uncertain||!name||!uses)review.push(rows.length-1);
    });
    return {rows,review};
  }finally{await worker.terminate();}
}
