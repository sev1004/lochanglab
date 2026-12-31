import { parseCombatPower } from "../domain/combat/combat-power.ts";

const combatPowerFormat = new Intl.NumberFormat("ko-KR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCombatPower(value: string | number | null | undefined) {
  const power = parseCombatPower(value);
  return power == null ? null : combatPowerFormat.format(power);
}
