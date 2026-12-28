import { pet, attackFoods, isAttackFood } from "@/domain/combat/part-two-attack";
import type { CharacterProfile } from "@/domain/character/character-mapper";
import {
  manualFields,
  type ManualStats,
  type calculatePartTwo,
} from "@/domain/combat/part-two";
import "./part-two.css";

type Props = {
  profile: CharacterProfile;
  common: ReturnType<typeof calculatePartTwo>;
  onChange: (next: ManualStats, resetStats?: boolean) => void;
};

export function PartTwoPanel({ profile, common, onChange }: Props) {
  const manual = profile.partTwo ?? {};
  const { settings, detection, estimate, inputs } = common;
  const format = (value: number | null) =>
    value?.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) ?? "미확인";
  return (
    <section className="part-two">
      <div className="part-two-fields" data-ui-width-group="적용 조건">
        {(
          [
            "nonBoss",
            "weakness",
            "noGauge",
            "useEstimate",
            "attackCore20",
          ] as const
        ).map((key, i) => (
          <label key={key} data-ui-width-row="">
            <span>
              {
                [
                  "일반 몬스터",
                  "약점 공략 유지",
                  "듀얼 게이지 부족",
                  "장비 추정 공격력 사용",
                  "실험용 공격 20P로 교체 (+3,600 · 2.68%)",
                ][i]
              }
            </span>
            <input
              type="checkbox"
              checked={manual[key] ?? false}
              onChange={(e) => onChange({ ...manual, [key]: e.target.checked })}
            />
          </label>
        ))}
        {profile.arkPassive.title?.includes("절제") ? (
          <>
            <label data-ui-width-row="">
              <span>연가공법 유지 · 치적 +20%p</span>
              <input
                type="checkbox"
                checked={!manual.noYeongaBuff}
                onChange={(e) =>
                  onChange({ ...manual, noYeongaBuff: !e.target.checked })
                }
              />
            </label>
            <label data-ui-width-row="">
              <span>연가표식 유지 · 피해 +6%</span>
              <input
                type="checkbox"
                checked={!manual.noMark}
                onChange={(e) =>
                  onChange({ ...manual, noMark: !e.target.checked })
                }
              />
            </label>
          </>
        ) : null}
        <label data-ui-width-row="">
          <span>계열 피해</span>
          <select
            value={manual.species === 7.17 ? "beast" : "manual"}
            onChange={(e) =>
              onChange({
                ...manual,
                species: e.target.value === "beast" ? 7.17 : undefined,
              })
            }
          >
            <option value="manual">직접 입력 / 미적용</option>
            <option value="beast">야수 7.17%</option>
          </select>
        </label>
      </div>
      <p>
        최종 공격력 입력 시 코어·젬이 이미 포함된 값으로 계산합니다. 기본
        공격력만 입력하면 공격력 옵션을 한 번 적용합니다.
      </p>
      <h3>
        공격력 {format(common.attack)} · {common.attackSource}
      </h3>
      <p>
        펫 도감 기본 적용 · 주스탯 +{pet.primaryPercent}% · 기본 공격력 +
        {pet.basePercent}%
      </p>
      <div className="part-two-fields" data-ui-width-group="2부 공격력">
        <label data-ui-width-row="">
          <span>동료 기본 공격력 증가율 (%)</span>
          <input
            type="number"
            min="0"
            step="any"
            placeholder="0"
            value={settings.companionPercent ?? ""}
            onChange={(event) => {
              const input = event.currentTarget;
              if (!input.validity.valid) return;
              onChange({
                ...manual,
                companionPercent:
                  input.value === "" ? undefined : input.valueAsNumber,
              });
            }}
          />
        </label>
        <label data-ui-width-row="">
          <span>펫 특성 누락 보정</span>
          <select
            value={manual.missingPet ?? ""}
            onChange={(event) =>
              onChange({
                ...manual,
                missingPet: (event.target.value || undefined) as ManualStats["missingPet"],
              })
            }
          >
            <option value="">조회값 유지</option>
            {["치명", "특화", "신속", "기량"].map((name) => (
              <option key={name} value={name}>{name} +160</option>
            ))}
          </select>
        </label>
      </div>
      <p>
        동료 {settings.companionPercent ?? 0}% (미입력 시 0%, 0.84 입력 시
        0.84%) · 아제나 {common.azena ? "켜짐" : "꺼짐"} · 자동 판정{" "}
        {detection.detected === null
          ? "추정 불가"
          : detection.detected
            ? "켜짐"
            : "꺼짐"}
      </p>
      <p>
        조회 기본 공격력 {format(detection.observed)} · {common.inferred
          ? "일치 후보 · " + (common.inferred.food ? attackFoods[common.inferred.food].name : common.inferred.azena ? "아제나" : "주스탯 요리 없음") + " · 만찬 " + common.inferred.banquetPercent + "%"
          : "조합 미확인"}
      </p>
      <p>만찬 0·4·5% 기준입니다. 같은 수치의 요리는 구분할 수 없습니다. 펫 +160은 누락된 경우에만 선택하세요.</p>
      {common.attackSource === "장비 변경 추정" ? (
        <p>조회한 기본 공격력에 장비·보석 변경 전후의 비율을 적용합니다.</p>
      ) : common.attackSource !== "장비 추정" ? (
        <p>장비 설정은 추정치에만 적용하며 총공격력에 더하지 않습니다.</p>
      ) : null}
      <details>
        <summary>장비 계산과 아제나 판정 근거</summary>
        <p>
          조회 기본 공격력 {format(detection.observed)} · 원본 끔{" "}
          {format(detection.off)} · 원본 켬 {format(detection.on)}. 차이가 1
          미만인 후보가 하나일 때만 자동 판정하며 추정 불가 시 자동은
          꺼짐입니다.
        </p>
        <p>
          기본 힘 477, 아바타 전설 2%·영웅 1% 가정. 미확인 옵션은 0으로
          계산합니다.
        </p>
        {inputs && estimate ? (
          <>
            <p>
              주스탯 {format(estimate.primary)} · 장비{" "}
              {format(inputs.equipmentPrimary - (common.food==="steak"?12000:0))} · 원정대 {inputs.expedition} ·
              카드 {inputs.cards} · 아바타 {inputs.avatarPercent}% · 만찬{" "}
              {inputs.banquetPercent}%
              {isAttackFood(common.food) && " · 요리 "+attackFoods[common.food].effect}
            </p>
            <p>
              무기 공격력 {format(estimate.weapon)} · 기본 공격력{" "}
              {format(estimate.base)} · 고정 {format(inputs.baseFlat)} · 증폭{" "}
              {format(inputs.amplification)} · 증가 {format(estimate.increase)}%
              (보석 {format(inputs.gemPercent)}% · 위상{" "}
              {format(inputs.phasePercent)}% · 펫 {pet.basePercent}% · 동료{" "}
              {inputs.companionPercent}%)
            </p>
            <p>
              코어 +{format(inputs.coreFlat)} / +{format(inputs.corePercent)}% ·
              젬 +{format(inputs.gridGemPercent)}% · 최종 추정{" "}
              {format(estimate.final)} · API 총합 {format(common.apiAttack)}
            </p>
          </>
        ) : (
          <p>장비 힘 또는 무기 공격력을 확인할 수 없습니다.</p>
        )}
      </details>
      <details>
        <summary>
          능력치 직접 설정 · 확인 필요 {common.warnings.length}건
        </summary>
        {common.warnings.length > 0 ? (
          <details>
            <summary>계산에 사용한 가정과 누락 항목</summary>
            <ul>
              {common.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </details>
        ) : null}
        <p>
          보스 방어 적용 후 피해 기본값은 46%입니다. 장비 수치를 직접 지정하면
          장비 추정식을 사용합니다. 만찬 주스탯은 만찬을 켠 경우에만 적용됩니다.
        </p>
        <button
          type="button"
          onClick={() => {
            const next = { ...manual };
            for (const key of Object.keys(
              manualFields,
            ) as (keyof typeof manualFields)[])
              if (key !== "banquetPercent") delete next[key];
            onChange(next, true);
          }}
        >
          직접 입력한 수치 초기화
        </button>
        <p>
          입력한 총합으로 해당 항목을 대체합니다. 빈칸은 자동값을 쓰며, 미확인
          효과는 제외합니다. 적에게 주는 피해는 공통 각인·절정 I·공통 패시브를
          대체합니다. 보스 피해·코어·기량과 스킬 피해는 제외하세요.
        </p>
        <div className="manual-groups">
          {(
            [
              [
                "전투 특성 및 속도",
                [
                  "criticalStat",
                  "specialization",
                  "swiftness",
                  "prowess",
                  "attackSpeed",
                  "moveSpeed",
                  "cooldown",
                  "switchSeconds",
                ],
              ],
              [
                "피해 및 치명타",
                [
                  "crit",
                  "critDamage",
                  "minRoll",
                  "maxChance",
                  "power",
                  "skill",
                  "additional",
                  "outgoing",
                ],
              ],
              [
                "장비 및 공격력",
                [
                  "equipmentPrimary",
                  "weaponFlat",
                  "amplification",
                  "baseFlat",
                  "expedition",
                  "cards",
                  "avatarPercent",
                  "baseAttack",
                  "attack",
                ],
              ],
              [
                "대상 및 전투 효과",
                [
                  "bossScale",
                  "bossDamage",
                  "card",
                  "species",
                  "adrenalineStacks",
                  "keenChance",
                  "secretBonus",
                  "burnDps",
                ],
              ],
            ] as const
          ).map(([group, fields]) => (
            <div
              key={group}
              className="part-two-fields"
              data-ui-width-group={group}
            >
              <h3>{group}</h3>
              {fields.map((key) =>
                key === "burnDps" &&
                !common.burnActive &&
                !manual.burnDps ? null : (
                  <label key={key} data-ui-width-row="">
                    <span>
                      {manualFields[key]}
                      {key === "burnDps" && !common.burnActive && " (미적용)"}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step={key === "adrenalineStacks" ? 1 : "any"}
                      max={
                        key === "adrenalineStacks"
                          ? 6
                          : [
                                "cooldown",
                                "maxChance",
                                "keenChance",
                                "bossScale",
                              ].includes(key)
                            ? 100
                            : undefined
                      }
                      value={manual[key] ?? ""}
                      placeholder={
                        key === "burnDps"
                          ? "미입력 시 제외"
                          : key === "bossScale"
                            ? "46"
                            : key === "adrenalineStacks"
                              ? "6"
                              : key === "keenChance"
                                ? "10"
                                : key === "secretBonus"
                                  ? "200"
                                  : "자동"
                      }
                      onChange={(event) => {
                        const input = event.currentTarget;
                        if (!input.validity.valid) return;
                        onChange({
                          ...manual,
                          [key]:
                            input.value === ""
                              ? undefined
                              : input.valueAsNumber,
                        });
                      }}
                    />
                  </label>
                ),
              )}
              {group === "대상 및 전투 효과" && common.burnActive && (
                <small>
                  보스 전투 전체 시간 기준의 최종 화상 DPS를 숫자로 입력하세요.
                  세팅을 바꿔도 입력값은 고정되며 사이클에만 한 번 더합니다.
                </small>
              )}
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary>툴팁 수치 · 출처별 내역</summary>
        {common.contributions.map((row, i) => (
          <p key={i}>
            {row.source} {row.section} · {row.label} +{row.value}
            {row.percent ? "%" : ""}
          </p>
        ))}
      </details>
    </section>
  );
}
