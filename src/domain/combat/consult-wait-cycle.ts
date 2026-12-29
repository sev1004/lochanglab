// Advice only. Every sample starts from the same opener and fresh rotation.
type Entry = {
  skillName: string;
  section?: string;
  useCount: number;
  azureDragon: boolean;
  yeongaSimGong: boolean;
};
export type Order = "now" | "wait";
export type BlueHits = 0 | 1 | 2;

export function reorderOpener<T extends Entry>(
  entries: readonly T[],
  order: Order,
  blue: BlueHits,
): T[] | null {
  const opener = entries.filter((e) => e.section === "encounter");
  const dragon = opener.findIndex((e) => e.skillName === "적룡포");
  const finisher = opener.findIndex((e) => e.skillName === "적룡필살");
  const i = Math.min(dragon, finisher);
  if (
    i < 2 ||
    Math.abs(dragon - finisher) !== 1 ||
    opener[i - 1].skillName !== "유성강천" ||
    opener[i - 1].yeongaSimGong ||
    !opener.slice(0, i - 1).some((e) => e.skillName === "청룡진") ||
    opener.filter((e) => e.skillName === "적룡포" || e.skillName === "적룡필살")
      .length !== 2 ||
    opener[dragon].useCount !== 1 ||
    opener[finisher].useCount !== 1
  )
    return null;
  const first = order === "wait" ? finisher : dragon;
  const second = order === "wait" ? dragon : finisher;
  // buildSequence shares encounter entries with the editor. Neither order owns them.
  return entries.map((e) => {
    if (e === opener[i])
      return { ...opener[first], azureDragon: blue >= 1, yeongaSimGong: true };
    if (e === opener[i + 1])
      return {
        ...opener[second],
        azureDragon: blue === 2,
        yeongaSimGong: false,
      };
    return { ...e };
  });
}

export type WaitSample = { dps: number; seconds: number; count: number };
type CompareInput = {
  target: number;
  afterCpm?: number;
  fractional: boolean;
  signal: AbortSignal;
  simulate: (rate: number, order: Order, blue: BlueHits) => WaitSample | null;
};

export type WaitBand = {
  blue: BlueHits;
  sameRate: WaitSample;
  lowest?: number;
  minCount?: number;
  after?: WaitSample;
};
export type WaitWindow = {
  target: number;
  fractional: boolean;
  now: WaitSample;
  bands: WaitBand[];
};

export async function compareWaitWindow(
  input: CompareInput,
): Promise<WaitWindow | null> {
  const { target, afterCpm, fractional, signal, simulate } = input;
  const validRate = (rate: number) =>
    Number.isFinite(rate) && rate >= 1 && rate <= 10;
  const valid = (v: WaitSample | null): v is WaitSample =>
    !!v &&
    [v.dps, v.seconds, v.count].every((n) => Number.isFinite(n) && n > 0);
  signal.throwIfAborted();
  if (!validRate(target) || (afterCpm != null && !validRate(afterCpm)))
    return null;
  const now = simulate(target, "now", 1);
  if (!valid(now)) return null;
  const bands: WaitBand[] = [];
  let start = performance.now();
  for (const blue of [1, 0] as const) {
    const sameRate = simulate(target, "wait", blue);
    if (
      !valid(sameRate) ||
      sameRate.seconds !== now.seconds ||
      sameRate.count !== now.count
    )
      return null;
    const band: WaitBand = { blue, sameRate };
    if (afterCpm != null) {
      const after = simulate(afterCpm, "wait", blue);
      if (!valid(after) || after.seconds !== now.seconds) return null;
      band.after = after;
    }
    bands.push(band);
    if (sameRate.dps <= now.dps) continue;
    band.lowest = target;
    band.minCount = sameRate.count;
    // Only report the winning band connected to this target. Alternating turns
    // can introduce discontinuities. Never extrapolate or scale DPS by CPM.
    for (let n = Math.ceil(target * 100 - 1e-8) - 1; n >= 100; n--) {
      if (performance.now() - start > 16) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        start = performance.now();
      }
      signal.throwIfAborted();
      const sample = simulate(n / 100, "wait", blue);
      if (!valid(sample) || sample.seconds !== now.seconds) return null;
      if (sample.dps <= now.dps) break;
      band.lowest = n / 100;
      band.minCount = sample.count;
      if (!fractional && sample.count === 1) break;
    }
  }
  return { target, fractional, now, bands };
}
