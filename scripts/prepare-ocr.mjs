import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {mkdirSync,copyFileSync} from "node:fs";
const require=createRequire(import.meta.url);
const root=dirname(require.resolve("tesseract.js/package.json"));
const core=dirname(createRequire(join(root,"package.json")).resolve("tesseract.js-core/package.json"));
const dest="public/ocr";
mkdirSync(dest,{recursive:true});
copyFileSync(join(root,"dist/worker.min.js"),join(dest,"worker.min.js"));
for(const suffix of ["","-simd","-relaxedsimd"]){
  const file="tesseract-core"+suffix+"-lstm.wasm.js";
  copyFileSync(join(core,file),join(dest,file));
}
for(const lang of ["kor","eng"]){
  const dir=dirname(require.resolve("@tesseract.js-data/"+lang+"/package.json"));
  const file=lang+".traineddata.gz";
  copyFileSync(join(dir,"4.0.0_best_int",file),join(dest,file));
}
