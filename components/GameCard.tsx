import { BoxIcon, CheckIcon, DumbbellIcon, FileIcon, PlayIcon, UserIcon } from '@/components/icons';

type Game = {
  name?: string | null;
  leader?: string | null;
  description?: string | null;
  tools?: string | null;
  pdf_url?: string | null;
  pdf_name?: string | null;
  media_url?: string | null;
  /** Marked done by the games reviewer (green card). */
  done?: boolean | null;
};

/** Only web links are opened (anything else saved by mistake is not shown). */
const webLink = (v?: string | null) => (v && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null);

/**
 * One game as a card: "GAME 01" header (with optional actions such as edit /
 * delete), then name, game leader, description, tools, and the attached PDF /
 * image or video link. A done game is green with a "Done" badge; `doneControl`
 * (the games reviewer's checkmark button) goes in the header. Used by Event
 * Management and the event details page, so games look the same everywhere.
 */
export default function GameCard({
  index,
  game,
  actions,
  doneControl,
}: {
  index: number;
  game: Game;
  actions?: React.ReactNode;
  doneControl?: React.ReactNode;
}) {
  const description = game.description?.trim();
  const pdf = webLink(game.pdf_url);
  const media = webLink(game.media_url);
  return (
    <article className={`game-card${game.done ? ' is-done' : ''}`}>
      <header className="game-card-head">
        <span className="game-card-label">
          <DumbbellIcon size={18} /> Game {String(index + 1).padStart(2, '0')}
        </span>
        {(actions || doneControl || game.done) && (
          <span className="game-card-actions">
            {doneControl ??
              (game.done && (
                <span className="game-done-badge">
                  <CheckIcon size={16} /> Done
                </span>
              ))}
            {actions}
          </span>
        )}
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
        {(pdf || media) && (
          <div className="game-card-links">
            {pdf && (
              <a href={pdf} target="_blank" rel="noopener noreferrer" className="game-card-link">
                <FileIcon size={18} /> <span dir="auto">{game.pdf_name?.trim() || 'PDF'}</span>
              </a>
            )}
            {media && (
              <a href={media} target="_blank" rel="noopener noreferrer" className="game-card-link">
                <PlayIcon size={18} /> Image / Video
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
