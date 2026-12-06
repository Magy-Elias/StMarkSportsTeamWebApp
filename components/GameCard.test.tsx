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
