import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import GameCard from '@/components/GameCard';

describe('GameCard: PDF and image / video link', () => {
  it('links to the PDF (by its file name) and the image / video, in a new tab', () => {
    render(
      <GameCard
        index={0}
        game={{ name: 'Relay', pdf_url: 'https://cdn.test/a.pdf', pdf_name: 'Relay rules.pdf', media_url: 'https://youtu.be/x' }}
      />,
    );
    const pdf = screen.getByRole('link', { name: /Relay rules\.pdf/ });
    expect(pdf).toHaveAttribute('href', 'https://cdn.test/a.pdf');
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(pdf).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: /Image \/ Video/ })).toHaveAttribute('href', 'https://youtu.be/x');
  });

  it('shows nothing extra when there are no attachments', () => {
    render(<GameCard index={0} game={{ name: 'Relay' }} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('never links to something that is not a web address', () => {
    render(<GameCard index={0} game={{ name: 'Relay', media_url: 'javascript:alert(1)', pdf_url: 'not a link' }} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('GameCard: done', () => {
  it('a done game is green with a Done badge for everyone', () => {
    const { container } = render(<GameCard index={0} game={{ name: 'Relay', done: true }} />);
    expect(container.querySelector('.game-card')).toHaveClass('is-done');
    expect(screen.getByText('Done')).toBeInTheDocument();
  });

  it('a game that is not done has no badge', () => {
    const { container } = render(<GameCard index={0} game={{ name: 'Relay' }} />);
    expect(container.querySelector('.game-card')).not.toHaveClass('is-done');
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
  });

  it('the reviewer’s button replaces the badge', () => {
    render(<GameCard index={0} game={{ name: 'Relay', done: true }} doneControl={<button type="button">Toggle</button>} />);
    expect(screen.getByRole('button', { name: 'Toggle' })).toBeInTheDocument();
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
  });
});
