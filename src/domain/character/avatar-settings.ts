import type { AvatarProfile } from "./character-systems-parser.ts";
export const avatarSlots = ["무기", "머리", "상의", "하의"] as const;
type Slot = (typeof avatarSlots)[number];
function matches(item: AvatarProfile, slot: Slot) {
  return (
    item.slot.includes(slot) || (slot === "머리" && item.slot.includes("투구"))
  );
}
export function avatarGrade(items: AvatarProfile[], slot: Slot) {
  const grades = items.filter((a) => matches(a, slot)).map((a) => a.grade);
  return grades.includes("전설")
    ? "전설"
    : grades.includes("영웅")
      ? "영웅"
      : "없음";
}
export function avatarBonus(items: AvatarProfile[]) {
  return avatarSlots.reduce(
    (sum, slot) =>
      sum + { 전설: 2, 영웅: 1, 없음: 0 }[avatarGrade(items, slot)],
    0,
  );
}
export function changeAvatar(
  items: AvatarProfile[],
  slot: Slot,
  grade: string,
) {
  if (!["없음", "영웅", "전설"].includes(grade)) return items;
  const next = items.filter((a) => !matches(a, slot));
  if (grade !== "없음")
    next.push({
      slot,
      grade,
      id: "preview-" + slot,
      name: slot + " 아바타",
      icon: null,
    });
  return next;
}
