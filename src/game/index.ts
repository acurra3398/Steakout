import { rebuilt } from "./rebuilt";
import type { GameConfig } from "./types";

/** The game the app scouts. After kickoff, write src/game/biocore.ts and point this at it. */
export const game: GameConfig = rebuilt;

/** Keep previous configs here when changing the active season. */
export const games = new Map([rebuilt, game].map(config => [config.year, config]));

export type * from "./types";
export { STATIONS } from "./types";
