// Only the consultation snapshot receives missing raid speed. Never persist it to the build.
export function raidSpeedPolicy(question:string) {
  const q=question.replace(/\s/g,"");
  const raw=/무버프|노버프|솔플|솔로|버프없이|트리시온|허수아비/.test(q);
  return {
    support:!raw && !/(?:서폿|서포터|폿)(?:버프|공이속)?(?:은|를|이)?(?:없이|없는|빼|제외|미적용)/.test(q),
    meal:!raw && !/노만찬|만찬(?:은|을|이)?(?:없이|없는|빼|제외|미적용|안먹)/.test(q),
  };
}
export type RaidSpeedPolicy=ReturnType<typeof raidSpeedPolicy>;
export function raidSpeedBonus(policy:RaidSpeedPolicy, shared:number, synergy:number, banquet:number) {
  const party=policy.support && !shared && !synergy ? 9 : 0;
  // A manually entered combined 14/15 already includes the corresponding meal.
  const meal=policy.meal && !banquet && !(!shared && (synergy===14 || synergy===15)) ? 5 : 0;
  return {bonus:party+meal, note:[party && "서폿 9%",meal && "기본 만찬 5%"].filter(Boolean).join(" + ")};
}
