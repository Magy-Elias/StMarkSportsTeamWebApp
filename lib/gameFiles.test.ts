import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isWebLink, MAX_PDF_BYTES, pdfProblem, uploadGamePdf } from '@/lib/gameFiles';

const storage = vi.hoisted(() => ({
  upload: vi.fn(),
  getPublicUrl: vi.fn((path: string) => ({ data: { publicUrl: `https://cdn.test/game-files/${path}` } })),
  from: vi.fn(),
}));
vi.mock('@/lib/supabase/client', () => ({ supabase: { storage: { from: storage.from } } }));

const pdf = (name = 'rules.pdf', size = 1000, type = 'application/pdf') => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  storage.from.mockReturnValue({ upload: storage.upload, getPublicUrl: storage.getPublicUrl });
  storage.upload.mockResolvedValue({ error: null });
});

describe('pdfProblem', () => {
  it('accepts PDFs up to 10 MB', () => {
    expect(pdfProblem(pdf())).toBeNull();
    expect(pdfProblem(pdf('RULES.PDF', MAX_PDF_BYTES, ''))).toBeNull();
  });
  it('rejects other files and big PDFs', () => {
    expect(pdfProblem(pdf('photo.png', 10, 'image/png'))).toMatch(/PDF file/);
    expect(pdfProblem(pdf('big.pdf', MAX_PDF_BYTES + 1))).toMatch(/10 MB/);
  });
});

describe('isWebLink', () => {
  it.each(['https://youtu.be/abc', 'http://example.com/a.jpg', '  https://drive.google.com/x  '])('accepts %s', (v) => {
    expect(isWebLink(v)).toBe(true);
  });
  it.each(['', 'youtube.com/watch', 'javascript:alert(1)', 'https://a b.com', 'ftp://x'])('rejects %s', (v) => {
    expect(isWebLink(v)).toBe(false);
  });
});

describe('uploadGamePdf', () => {
  it('uploads under the event folder with a random name and returns the public link', async () => {
    const result = await uploadGamePdf('ev1', pdf('Game rules.pdf'));
    expect(storage.from).toHaveBeenCalledWith('game-files');
    const [path, , options] = storage.upload.mock.calls[0];
    expect(path).toMatch(/^ev1\/[0-9a-f-]{36}\.pdf$/);
    expect(options).toEqual({ contentType: 'application/pdf', upsert: false });
    expect(result).toEqual({ url: `https://cdn.test/game-files/${path}`, name: 'Game rules.pdf' });
  });

  it('does not upload a file that is not allowed', async () => {
    expect(await uploadGamePdf('ev1', pdf('a.png', 10, 'image/png'))).toEqual({ error: 'Please choose a PDF file.' });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('explains a failed upload', async () => {
    storage.upload.mockResolvedValue({ error: { message: 'new row violates row-level security policy' } });
    expect(await uploadGamePdf('ev1', pdf())).toEqual({ error: 'Could not upload the PDF: new row violates row-level security policy' });
  });
});
