import {catalog,slots as orderKeys,type Grid,type Core,type TracerStyle} from "../domain/combat/tracer-grid";
import type { CharacterProfile } from "@/domain/character/character-mapper";
import { changeCombatStyle } from "@/domain/combat/part-two-style";
import { arkGridOrderCoreMatchesEngraving } from "@/data/ark-grid-order-core-catalog";
import { mapArkGrid } from "@/domain/character/character-systems-parser";
import {
  gridSlots,
  gridObservation,
  gridGems,
  gridGem,
  gridOptions,
  setGridGem,
  setGridCore,
} from "@/domain/combat/part-two-grid";
import "./grid-editor.css";

const labels = [
  "질서의 해",
  "질서의 달",
  "질서의 별",
  "혼돈의 해",
  "혼돈의 달",
  "혼돈의 별",
];
const levels = Array.from({ length: 121 }, (_, i) => i);
const points = Array.from({ length: 21 }, (_, i) => 20 - i);

export function GridEditor({
  profile,
  change,
  tracer,
}: {
  tracer?: {grid:Grid;style:TracerStyle;update:(v:Grid)=>void;initial:Grid};
  profile: CharacterProfile;
  change: (p: CharacterProfile) => void;
}) {
  const style = profile.arkPassive.title?.includes("절제")
    ? "절제"
    : profile.arkPassive.title?.includes("절정")
      ? "절정"
      : null;
  const slots = gridSlots(profile.arkGrid);
  const rawGrid = mapArkGrid(profile.raw.arkGrid, true);
  const original = profile.simulatedStyle
    ? changeCombatStyle(
        { ...profile, arkGrid: rawGrid },
        profile.simulatedStyle,
      ).arkGrid
    : rawGrid;
  const originals = gridSlots(original);
  const edited = JSON.stringify(profile.arkGrid) !== JSON.stringify(original);
  return (
    <div className="ark-core-editor" data-ui-width-group="아크 그리드">
      <header data-ui-width-row="">
        <h2>코어 · 젬 편집</h2>
        <button
          type="button"
          disabled={!edited && (!tracer||JSON.stringify(tracer.grid)===JSON.stringify(tracer.initial))}
          onClick={() => {tracer?.update(tracer.initial);change({ ...profile, arkGrid: original })}}
        >
          그리드 복원
        </button>
      </header>
      {[0, 1, 2].map((row) => (
        <div key={row} className="core-pair" data-ui-width-row="">
          {[row,row+3].map((i) => {
            const key=orderKeys[row];
            const order=i<3?tracer:undefined;
            const selected=order?.grid[key];
            const core = order?(selected?{...selected,icon:slots[i]?.icon}:undefined):slots[i],
              label = labels[i];
            function patch(v:Partial<Core>){
              if(!order){change(setGridCore(profile,i,v));return}
              const next={name:"",grade:"유물" as const,point:0,...selected,...v};
              order.update({...order.grid,[key]:next.name?next:undefined});
            }
            const options = order?[...catalog[order.style][key]]:[
              ...new Set(
                [...gridOptions[i], originals[i]?.name, core?.name].filter(
                  Boolean,
                ),
              ),
            ];
            return (
              <article
                key={i}
                aria-label={label}
                data-chaos={i >= 3}
                data-grade={core?.grade}
              >
                <div className="core-emblem" title={label}>
                  {core?.icon ? (
                    <img alt={label} src={core.icon} />
                  ) : (
                    <span>{label.at(-1)}</span>
                  )}
                </div>
                <select
                  className="core-points"
                  aria-label={label + " 포인트"}
                  disabled={!core}
                  value={core?.point ?? 0}
                  onChange={(e) =>
                    patch({point:Number(e.target.value)})
                  }
                >
                  {points.map((point) => (
                    <option key={point} value={point}>
                      {point}P
                    </option>
                  ))}
                </select>
                <select
                  aria-label={label + " 코어"}
                  value={core?.name ?? ""}
                  onChange={(e) =>
                    patch({name:e.target.value})
                  }
                >
                  <option value="">{label} · 없음</option>
                  {options.map((name) => (
                    <option
                      key={name}
                      value={name}
                      disabled={
                        !order && i < 3 &&
                        !!name &&
                        !arkGridOrderCoreMatchesEngraving(name, style)
                      }
                    >
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={label + " 등급"}
                  disabled={!core}
                  value={core?.grade ?? ""}
                  onChange={(e) =>
                    patch({grade:e.target.value as Core["grade"]})
                  }
                >
                  {!core?.grade ? <option value="">등급 선택</option> : null}
                  {[
                    ...new Set(["고대", "유물", core?.grade].filter(Boolean)),
                  ].map((grade) => (
                    <option key={grade} value={grade ?? ""}>
                      {grade} 코어
                    </option>
                  ))}
                </select>
              </article>
            );
          })}
        </div>
      ))}
      <div className="grid-gems" data-ui-width-row="">
        {gridGems.map((kind) => {
          const level = gridGem(profile.arkGrid, kind)?.level ?? 0;
          const source = (n: number) =>
            n === 0
              ? "없음"
              : gridGem(original, kind)?.level === n
                ? "조회"
                : gridObservation(kind, n) != null
                  ? "확인"
                  : "추정";
          return (
            <label key={kind} title={kind + " 젬 " + source(level)}>
              {kind}
              <select
                aria-label={kind + " 젬 합산 레벨"}
                value={level}
                onChange={(e) =>
                  change(setGridGem(profile, kind, Number(e.target.value)))
                }
              >
                {levels.map((n) => (
                  <option key={n} value={n} title={source(n)}>
                    {n}
                    {source(n) === "추정" ? "*" : ""}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      {gridGems.some((kind) => {
        const n = gridGem(profile.arkGrid, kind)?.level;
        return (
          n &&
          n !== gridGem(original, kind)?.level &&
          gridObservation(kind, n) == null
        );
      }) && <small>* 직접 확인되지 않은 젬 레벨은 비례 환산합니다.</small>}
    </div>
  );
}
