import type { UnitId } from "./types";

/** The board's hexes: 4 rows of 7, numbered row by row from the top left. */
export const HEX_ROWS = 4;
export const HEX_COLS = 7;
export const HEXES = HEX_ROWS * HEX_COLS;

export const isHex = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < HEXES;

/**
 * Which unit stands on each hex. A unit keeps the hex it was moved to; one without a hex (or whose hex
 * another unit took first) goes on the first free hex, in board order. Positions are display only:
 * the engine never reads them.
 */
export function placeUnits(board: UnitId[], positions: Record<UnitId, number>): (UnitId | null)[] {
  const hexes = Array<UnitId | null>(HEXES).fill(null);
  const unplaced: UnitId[] = [];
  for (const id of board) {
    const at = positions[id];
    if (isHex(at) && hexes[at] === null) hexes[at] = id;
    else unplaced.push(id);
  }
  for (const id of unplaced) {
    const free = hexes.indexOf(null);
    if (free < 0) break;
    hexes[free] = id;
  }
  return hexes;
}

/**
 * Positions after dragging a unit to a hex: onto an empty hex it moves, onto another unit the two swap.
 * Every unit's hex is written out, so adding a unit later never shifts the others. Null if nothing moves.
 */
export function moveUnit(
  board: UnitId[],
  positions: Record<UnitId, number>,
  id: UnitId,
  to: number,
): Record<UnitId, number> | null {
  const hexes = placeUnits(board, positions);
  const from = hexes.indexOf(id);
  if (from < 0 || !isHex(to) || from === to) return null;
  [hexes[from], hexes[to]] = [hexes[to], hexes[from]];
  return Object.fromEntries(hexes.flatMap((u, hex) => (u ? [[u, hex]] : [])));
}

/** Positions of units on the board, on distinct hexes; anything else (removed units, bad values) is dropped. */
export function positionsOn(board: UnitId[], positions: Record<UnitId, number>): Record<UnitId, number> {
  const taken = new Set<number>();
  const out: Record<UnitId, number> = {};
  for (const id of board) {
    const at = positions[id];
    if (isHex(at) && !taken.has(at)) {
      taken.add(at);
      out[id] = at;
    }
  }
  return out;
}
