import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import MembersList, { type Member } from './MembersList';

const members: Member[] = Array.from({ length: 45 }, (_, i) => ({
  id: String(i),
  full_name: `Person ${i}`,
  email: `p${i}@example.com`,
  role: i === 44 ? 'admin' : 'user',
}));

beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});

test('shows 20 members per page, admins first', () => {
  render(<MembersList members={members} myId="" />);
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  expect(screen.getByText('Person 44')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
});

test('searching looks through every page and goes back to page 1', () => {
  render(<MembersList members={members} myId="" />);
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'p43@' } });
  expect(screen.getByText('Person 43')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /next/i })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
});
