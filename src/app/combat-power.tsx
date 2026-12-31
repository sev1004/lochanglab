import { useMemo } from "react";
import type { CharacterProfile } from "../domain/character/character-mapper";
import type { GemProfile } from "../domain/character/character-systems-parser";
import { combatPowerReference, simulateCombatPower } from "../domain/combat/combat-power";
import { formatCombatPower } from "./format-combat-power";

export function CombatPower({ profile, gems }: {
  profile: CharacterProfile;
  gems: readonly GemProfile[];
}) {
  const reference = useMemo(() => combatPowerReference(profile), [profile.raw, profile.apiCombatPower]);
  const result = useMemo(() => simulateCombatPower(profile, gems, reference), [profile, gems, reference]);
  if (!result) return null;
  const changed = result.projected !== null && result.changes.length > 0;
  const delta = result.projected === null ? 0 : result.delta;
  return (
    <details className="profile-combat-power">
      <summary>
        {changed ? "예상 전투력" : "조회 전투력"}
        <b>{formatCombatPower(result.projected ?? result.score)}</b>
        {result.projected === null ? <em>계산 보류</em> : changed && (
          <em data-direction={delta > 0 ? "up" : delta < 0 ? "down" : "same"}>
            {delta > 0 ? "+" : delta < 0 ? "−" : ""}{formatCombatPower(Math.abs(delta))}
          </em>
        )}
      </summary>
      <div className="power-breakdown">
        {result.projected === null ? result.reason : <>
          <div>조회 원본 <b>{formatCombatPower(result.score)}</b></div>
          {result.changes.map(({ name, ratio }) => (
            <div key={name}>{name} <b>{ratio > 1 ? "+" : ""}{((ratio - 1) * 100).toFixed(3)}%</b></div>
          ))}
          <p>조회 전투력에 공격력과 각 효과의 변화율을 곱한 추정치예요. 동료와 음식 등 조회 시점의 정보에 따라 게임과 차이가 날 수 있어요.</p>
          <p>특성은 합계로, 보석은 레벨로 반영해요. 트포·사이클·서포터·전투 도핑은 제외해요.</p>
        </>}
      </div>
    </details>
  );
}
