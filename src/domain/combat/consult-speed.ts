// A follow-up changes only the buffs the user names. Without a prior comparison,
// the ordinary raid assumption is missing support speed and a basic meal.
export type RaidSpeedPolicy = { support: boolean; meal: boolean };

// Compare the same raid-adjusted values the advisor sees (three decimal places).
// An explicit CPM scenario or a comparison across presets has its own calculation.
export function effectiveAttackSpeedChanged(before: number, after: number) {
  const capped = (speed: number) => Math.min(140, speed).toFixed(3);
  return Number.isFinite(before) && Number.isFinite(after) && before > 0 && after > 0 &&
    capped(before) !== capped(after);
}

export function raidSpeedPolicy(
  question: string,
  prior?: RaidSpeedPolicy,
): RaidSpeedPolicy {
  const q = question.replace(/\s/g, "");
  const both =
    /일반레이드|기본레이드|레이드기준|둘다(?:다시)?(?:포함|적용|켜)|기본조건/.test(
      q,
    );
  const neither =
    /무버프|노버프|솔플|솔로|트리시온|허수아비|둘다(?:없이|빼|제외)|(?<!서폿|서포터|폿|만찬)버프없이/.test(
      q,
    );
  const defaults = neither
    ? { support: false, meal: false }
    : both || !prior
      ? { support: true, meal: true }
      : prior;
  function resolve(name: string, fallback: boolean) {
    const topic =
      "(?:" + name + ")(?:버프|공이속)?(?:은|는|을|를|이|도|만)?(?:다시)?";
    if (
      new RegExp(
        topic +
          "(?:없이|없을|없는|없고|없어|빼|빼줘|제외|미적용|안먹|끄|꺼)|노(?:" +
          name +
          ")",
      ).test(q)
    )
      return false;
    if (
      new RegExp(topic + "(?:포함|적용|받|넣|켜|있|먹|복원|추가|활성)").test(q)
    )
      return true;
    return fallback;
  }
  return {
    support: resolve("서폿|서포터|폿", defaults.support),
    meal: resolve("만찬", defaults.meal),
  };
}
export function raidSpeedBonus(
  policy: RaidSpeedPolicy,
  shared: number,
  synergy: number,
  banquet: number,
) {
  const party = policy.support && !shared && !synergy ? 9 : 0;
  // A manually entered combined 14/15 already includes the corresponding meal.
  const meal =
    policy.meal && !banquet && !(!shared && (synergy === 14 || synergy === 15))
      ? 5
      : 0;
  return {
    bonus: party + meal,
    note: [party && "서폿 9%", meal && "기본 만찬 5%"]
      .filter(Boolean)
      .join(" + "),
  };
}
