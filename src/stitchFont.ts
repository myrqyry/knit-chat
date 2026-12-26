/** Grid-native 5x7 stitch bitmap font for crisp ASCII uppercase usernames.
 * Each glyph is 7 rows x 5 columns using '#' for an accent stitch and '.' for bg. */
export const STITCH_FONT_HEIGHT = 7;
export const STITCH_FONT_WIDTH = 5;
export const STITCH_FONT_GAP = 1;

export const STITCH_FONT_5X7: Record<string, readonly string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#'],
  '5': ['#####', '#....', '#....', '####.', '....#', '....#', '####.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '..#..', '..#..'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  ':': ['.....', '..#..', '..#..', '.....', '..#..', '..#..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

/** Returns true when every character in the uppercased string exists in STITCH_FONT_5X7. */
export function isStitchFontSupported(text: string): boolean {
  if (!text.length) return false;
  const upper = text.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    if (!(upper[i] in STITCH_FONT_5X7)) return false;
  }
  return true;
}

/** Width in stitch columns needed to render `text` in the 5x7 stitch font. */
export function measureStitchTextCols(text: string): number {
  if (!text.length) return 0;
  return text.length * (STITCH_FONT_WIDTH + STITCH_FONT_GAP) - STITCH_FONT_GAP;
}

/**
 * Stamps `text` onto a stitch grid using the 5x7 bitmap font.
 * Returns true if stamped; false if unsupported or out of bounds.
 */
export function stampStitchText(
  text: string,
  startCol: number,
  startRow: number,
  cols: number,
  rows: number,
  setCell: (row: number, col: number) => void,
): boolean {
  if (!isStitchFontSupported(text)) return false;
  if (startRow < 0 || startRow + STITCH_FONT_HEIGHT > rows) return false;
  const neededCols = measureStitchTextCols(text);
  if (startCol < 0 || startCol + neededCols > cols) return false;

  const upper = text.toUpperCase();
  for (let ci = 0; ci < upper.length; ci++) {
    const glyph = STITCH_FONT_5X7[upper[ci]];
    const glyphCol = startCol + ci * (STITCH_FONT_WIDTH + STITCH_FONT_GAP);
    for (let r = 0; r < STITCH_FONT_HEIGHT; r++) {
      const line = glyph[r];
      for (let c = 0; c < STITCH_FONT_WIDTH; c++) {
        if (line[c] === '#') {
          setCell(startRow + r, glyphCol + c);
        }
      }
    }
  }
  return true;
}
