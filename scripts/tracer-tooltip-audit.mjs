// Usage: node scripts/tracer-tooltip-audit.mjs <directory of saved public armory HTML files>
// No network, character names or profile data in the report.
import fs from "node:fs";
import path from "node:path";
const dir = process.argv[2];
if (!dir) throw Error("전투정보실 HTML 디렉터리가 필요합니다.");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
const read = (f) =>
  fs.readFileSync(path.join(dir, f), "utf8").replaceAll("\r", "");
import { readTracerTooltip } from "../src/domain/combat/tracer-tooltip.ts";
import { tracerCoefficients as coef } from "../src/domain/combat/tracer-coefficients.ts";
const rows = {},
  seen = new Set();
for (const f of files) {
  let t = read(f),
    id = t.match(/description" content="Lv.70 (.*?)님의 전투정보/)?.[1],
    raw = t.match(/"Skill": (\{[\s\S]*?\n  \}),\n  "ArkGrid"/)?.[1],
    base = +t.match(/증가한 기본 공격력은 <font[^>]*>(\d+)/)?.[1];
  if (!raw || !id || !base || seen.has(id) || !t.includes("블리츠 샷"))
    continue;
  let x =
    base /
    (1 +
      [...t.matchAll(/공격 증폭력 \+(\d+)/g)].reduce((a, b) => a + +b[1], 0) /
        14000);
  let obs = [],
    errs = [];
  for (let skill of Object.values(JSON.parse(raw)).slice(0, 14)) {
    let n = skill.Element_000.value,
      z = Object.values(skill),
      lv = +z
        .find((b) => /^스킬 레벨 /.test(b.value))
        ?.value.split(" ")
        .at(-1);
    for (let add of [0, 1]) {
      let l = lv + add,
        i = add ? z.findIndex((b) => b.value === "다음 스킬 레벨 " + l) : -1;
      if (add && (i < 0 || l > 14)) continue;
      for (let v of readTracerTooltip(n, JSON.stringify(z.slice(i + 1)), l)
        .variants) {
        let a = coef(n, l, v.label);
        if (a && !add) errs.push(Math.abs((x * a[0] + a[1]) / v.damage - 1));
        if (!a && l >= 10)
          obs.push([n + "/" + l + "/" + v.label, { x, y: v.damage, add }]);
      }
    }
  }
  if (errs.length < 2 || Math.max(...errs) > 0.0001) continue;
  seen.add(id);
  for (let [k, r] of obs) (rows[k] ??= []).push(r);
}
function fit(v) {
  let mx = v.reduce((a, r) => a + r.x, 0) / v.length,
    my = v.reduce((a, r) => a + r.y, 0) / v.length;
  let a =
    v.reduce((a, r) => a + (r.x - mx) * (r.y - my), 0) /
    v.reduce((a, r) => a + (r.x - mx) ** 2, 0);
  return [a, my - mx * a];
}
let results = [];
for (let [k, v] of Object.entries(rows)) {
  if (v.length < 4) continue;
  let err = Math.max(
    ...v.map((r, i) => {
      let [a, b] = fit(v.filter((_, j) => i !== j));
      return Math.abs((a * r.x + b) / r.y - 1) * 100;
    }),
  );
  if (err <= 0.01)
    results.push({
      condition: k,
      observations: v.length,
      current: v.filter((r) => !r.add).length,
      maximumErrorPercent: err,
      coefficients: fit(v),
    });
}
console.log(
  JSON.stringify(
    {
      characters: seen.size,
      missingSamples: Object.fromEntries(
        Object.entries(rows).map(([k, v]) => [k, v.length]),
      ),
      verified: results,
    },
    null,
    2,
  ),
);
