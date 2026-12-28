// node --experimental-strip-types scripts/audit-glavier-api.mjs <HAR | armory.json> [nickname]
// Offline only. Never log the archive, account, headers, URL or raw tooltip.
import fs from "node:fs";
import assert from "node:assert/strict";
import {GLAVIER_SKILL_BY_NAME as catalog} from "../src/data/generated/glavier-skill-data.ts";
import {resolveGlavierSkillCooldown} from "../src/domain/skill/glavier-skill-catalog.ts";

const [file, nickname] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
let source = data;
if (data.log?.entries) {
  const capture = data.log.entries.find(e => {
    const path = new URL(e.request.url).pathname;
    return e.response.status === 200 && path.endsWith("/armory") &&
      (!nickname || decodeURIComponent(path.split("/").at(-2)) === nickname);
  });
  assert.ok(capture, "캐릭터 armory 응답 없음");
  const body = capture.response.content;
  source = JSON.parse(body.encoding === "base64" ? Buffer.from(body.text,"base64").toString() : body.text);
  console.log(capture.startedDateTime);
}
const skills = (source.armoryData ?? source).ArmorySkills;
const clean = text => text.replace(/<[^>]*>/g,"").replace(/\s+/g," ");
const rates = text => Array.from(clean(text).matchAll(/(\d+(?:\.\d+)?)\s*%/g), x=>Number(x[1]));
const records = [];
let checked = 0;
for (const s of skills) {
  const k = catalog[s.Name];
  if (!k || !k.tripods.length) continue;
  const tooltip = JSON.parse(s.Tooltip);
  const cooldown = names => resolveGlavierSkillCooldown({skillName:s.Name, selectedTripodNames:names, partTwo:true});
  const seconds = Number(clean(tooltip.Element_001.value.leftText).match(/([\d.]+)초/)[1]);
  assert.equal(cooldown([]).baseCooldownSeconds,seconds,s.Name);
  const seen = new Set();
  for (const t of s.Tripods) {
    const match = k.tripods.find(x=>x.name===t.Name && x.tier===t.Tier+1);
    assert.ok(match && !seen.has(match.name),s.Name+" 트포 이름/티어");
    seen.add(match.name);
    assert.deepEqual(rates(match.description),rates(t.Tooltip),s.Name+" "+t.Name);
    if (t.Name === "빠른 준비") {
      const reduction = Number(clean(t.Tooltip).match(/([\d.]+)초/)[1]);
      assert.equal(cooldown([t.Name]).cooldownSeconds,seconds-reduction,s.Name);
    }
    checked++;
  }
  assert.equal(seen.size,new Set(k.tripods.map(t=>t.name)).size,s.Name);
  const description = clean(tooltip.Element_005.value);
  // "8회 찔러 X의 피해" is a sum. "X의 피해를 3회" repeats X.
  const entries = Array.from(description.matchAll(/(\d{1,3}(?:,\d{3})+)(?:의 피해(?:를)?\s*(\d+)회)?/g),
    m=>({value:Number(m[1].replaceAll(",","")), count:Number(m[2]??1)}));
  if(s.Name==="적룡포") entries.shift(); // perfect zone
  assert.equal(entries.length,k.damageCoefficientRows.length,s.Name);
  const total = entries.reduce((n,e)=>n+e.value*e.count,0);
  const constant = entries.reduce((n,e,i)=>n+k.damageCoefficientRows[i].values[s.Level-1]*e.count,0);
  const scale = (total-constant)/k.motionMultiplier[s.Level-1];
  assert.ok(Number.isFinite(scale) && scale>0);
  if (s.Name==="사두룡격") console.log("막타 비중 (%)",100*entries.at(-1).value/total);
  records.push({name:s.Name,level:s.Level,total,constant,scale});
}
const anchor = records.find(r=>r.name==="적룡포");
assert.ok(anchor,"적룡포 기준값 없음");
for (const r of records) {
  const delta = (r.scale/anchor.scale-1)*100;
  console.log(r.name,r.level,r.total,r.constant,delta.toFixed(5)+"%");
}
console.log("검사한 스킬",records.length,"트포",checked);
