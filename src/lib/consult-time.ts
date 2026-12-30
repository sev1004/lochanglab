import { frameRate, motionSeconds } from "../data/cycle-frames.ts";

// The reference sheet uses 60 fps. Prefer supplied seconds over rounded frame counts.
export function secondsOnly(text: string) {
  const fps = Number(text.match(/(\d+(?:\.\d+)?)\s*fps\b/i)?.[1]) || frameRate;
  const duration = (f: string) => motionSeconds((Number(f) * frameRate) / fps);
  return text
    .replace(
      /(초)\s*[（(]\s*(?:약\s*)?\d+(?:\.\d+)?\s*(?:F|프레임)\s*[)）]/gi,
      "$1",
    )
    .replace(
      /\d+(?:\.\d+)?\s*(?:F|프레임)\s*[（(]\s*((?:약\s*)?\d+(?:\.\d+)?초)\s*[)）]/gi,
      "$1",
    )
    .replace(/(?:\(\s*)?\d+(?:\.\d+)?\s*fps(?:\s*기준)?(?:\s*\))?\s*/gi, "")
    .replace(
      /(?<![\w#])(\d+(?:\.\d+)?)\s*([~–-])\s*(\d+(?:\.\d+)?)\s*(?:F(?!\w)|프레임)/gi,
      (_, a, sep, b) => duration(a) + sep + duration(b),
    )
    .replace(/(?<![\w#])(\d+(?:\.\d+)?)\s*(?:F(?!\w)|프레임)/gi, (_, n) =>
      duration(n),
    )
    .replace(/초이에요/g, "초예요");
}
