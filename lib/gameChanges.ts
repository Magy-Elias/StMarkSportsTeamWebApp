// What changed in a sub event's games (Event Management), for the "games
// changed" email. Each game form remembers how it looked when last saved
// (`original`, null for a new game), so saving tells added / edited apart and
// skips games that were opened and saved again without changes.

export type GameChange = { action: 'added' | 'edited' | 'deleted'; name: string };

export type GameFields = {
  leader: string;
  name: string;
  description: string;
  tools: string;
  pdf_url: string;
  pdf_name: string;
  media_url: string;
};

/** The saved form of a game, to compare with `original`. */
export const gameKey = (g: GameFields) =>
  JSON.stringify([g.leader, g.name, g.description, g.tools, g.pdf_url, g.pdf_name, g.media_url].map((v) => v.trim()));

/** "Relay", or "Game 3" (1-based) when it has no name. */
export const gameLabel = (g: Pick<GameFields, 'name'>, index: number) => g.name.trim() || `Game ${index + 1}`;

/** Saving this game: added, edited, or null when nothing changed. */
export function saveChange(g: GameFields & { original: string | null }, index: number): GameChange | null {
  if (g.original === null) return { action: 'added', name: gameLabel(g, index) };
  return gameKey(g) !== g.original ? { action: 'edited', name: gameLabel(g, index) } : null;
}

/** Deleting this game: only counts if it had been saved before. */
export const deleteChange = (g: GameFields & { original: string | null }, index: number): GameChange | null =>
  g.original === null ? null : { action: 'deleted', name: gameLabel(g, index) };
