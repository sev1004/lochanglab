import {existingProfiles,importMissingProfiles} from "./character-storage.ts";
import {SIMULATOR_PREFIX} from "./simulator-storage.ts";

// Explicit allowlist in both windows. Credentials and visitor identifiers stay on their origin.
export function transferableKey(key:string) {
  return ["latest-character","saved-settings","user-cycle-presets"].some(k=>key===SIMULATOR_PREFIX+k)
    || key.startsWith(SIMULATOR_PREFIX+"attack:") || key.startsWith("glavier-consult:v1:")
    || key.startsWith("glavier:books:v1:") || key==="glavier.references.v1"
    || key==="lochanglab:daily-usage:off";
}

export async function previousSettings(){
  const records=Object.keys(localStorage).filter(transferableKey).map(key=>[key,localStorage.getItem(key)]);
  return {records,profiles:await existingProfiles()};
}

export async function copySettings(data:Awaited<ReturnType<typeof previousSettings>>){
  let count=await importMissingProfiles(data.profiles);
  for(const [key,value] of data.records){
    if(typeof key==="string" && typeof value==="string" && transferableKey(key) && localStorage.getItem(key)===null){
      localStorage.setItem(key,value);
      count++;
    }
  }
  return count;
}
