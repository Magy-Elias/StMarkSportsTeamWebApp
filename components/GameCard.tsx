import { BoxIcon, DumbbellIcon, UserIcon } from '@/components/icons';

type Game = { name?: string | null; leader?: string | null; description?: string | null; tools?: string | null };

/**
 * One game as a card: "GAME 01" header (with optional actions such as edit /
 * delete), then name, game leader, description and tools. Used by Event
 * Management and the event details page, so games look the same everywhere.
 */
export default function GameCard({ index, game, actions }: { index: number; game: Game; actions?: React.ReactNode }) {
  const description = game.description?.trim();
  return (
    <article className="game-card">
      <header className="game-card-head">
        <span className="game-card-label">
          <DumbbellIcon size={18} /> Game {String(index + 1).padStart(2, '0')}
        </span>
        {actions && <span className="game-card-actions">{actions}</span>}
      </header>
      <div className="game-card-body">
        {game.name && <h3 dir="auto">{game.name}</h3>}
        {game.leader && (
          <p className="game-card-leader"><UserIcon size={18} /> <span dir="auto">{game.leader}</span></p>
        )}
        {/* Always shown, so every card has the same layout; "—" when empty. */}
        <div>
          <p className="game-card-label">Description</p>
          {description ? (
            <p className="game-card-text" dir="auto">{game.description}</p>
          ) : (
            <p className="game-card-text game-card-empty">—</p>
          )}
        </div>
        {game.tools && (
          <div className="game-card-tools">
            <p className="game-card-label"><BoxIcon size={16} /> Tools / Materials</p>
            <p className="game-card-text" dir="auto">{game.tools}</p>
          </div>
        )}
      </div>
    </article>
  );
}
