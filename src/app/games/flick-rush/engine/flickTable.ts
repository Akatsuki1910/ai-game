/**
 * スマホのフリック入力(テンキー風かな入力)を模した変換表。
 * 各行(gyou)ボタンは「タップ(あ段)」と上/右/下/左へのフリック(い/う/え/お段)を持つ。
 * や行・わ行はフリック入力の慣習に合わせて一部の段を欠番(null)にし、
 * 代わりにわ行のu相当(右フリック)に「ん」を割り当てる。
 */
export type FlickDirection = "tap" | "up" | "right" | "down" | "left";

export interface FlickRow {
  readonly label: string;
  /** [タップ, 上フリック, 右フリック, 下フリック, 左フリック] */
  readonly dan: readonly [string, string | null, string | null, string | null, string | null];
}

export const FLICK_TABLE: readonly FlickRow[] = [
  { label: "あ", dan: ["あ", "い", "う", "え", "お"] },
  { label: "か", dan: ["か", "き", "く", "け", "こ"] },
  { label: "さ", dan: ["さ", "し", "す", "せ", "そ"] },
  { label: "た", dan: ["た", "ち", "つ", "て", "と"] },
  { label: "な", dan: ["な", "に", "ぬ", "ね", "の"] },
  { label: "は", dan: ["は", "ひ", "ふ", "へ", "ほ"] },
  { label: "ま", dan: ["ま", "み", "む", "め", "も"] },
  { label: "や", dan: ["や", null, "ゆ", null, "よ"] },
  { label: "ら", dan: ["ら", "り", "る", "れ", "ろ"] },
  { label: "わ", dan: ["わ", null, "ん", null, "を"] },
];

export interface FlickPosition {
  readonly gyouIndex: number;
  readonly danIndex: number;
}

export function charAt(gyouIndex: number, danIndex: number): string | null {
  const row = FLICK_TABLE[gyouIndex];
  if (!row) return null;
  return row.dan[danIndex] ?? null;
}

const CHAR_POSITIONS: ReadonlyMap<string, FlickPosition> = (() => {
  const positions = new Map<string, FlickPosition>();
  FLICK_TABLE.forEach((row, gyouIndex) => {
    row.dan.forEach((char, danIndex) => {
      if (char !== null) positions.set(char, { gyouIndex, danIndex });
    });
  });
  return positions;
})();

/** 表示されているひらがな1文字から、それを入力するためのフリック位置を逆引きする。 */
export function findFlickPosition(char: string): FlickPosition | null {
  return CHAR_POSITIONS.get(char) ?? null;
}

export function directionToDanIndex(direction: FlickDirection): number {
  switch (direction) {
    case "tap":
      return 0;
    case "up":
      return 1;
    case "right":
      return 2;
    case "down":
      return 3;
    case "left":
      return 4;
  }
}
