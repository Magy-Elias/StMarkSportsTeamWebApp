import { supabase } from '@/lib/supabase/client';

// Files and links attached to a game (Event Management):
//   pdf_url / pdf_name  a PDF uploaded to the public "game-files" bucket
//   media_url           a link to an image or video (YouTube, Google Drive…)
// The bucket only takes PDFs up to 10 MB (20261206000001_game_files_bucket.sql);
// the same limits are checked here first, so the message is clear.

export const GAME_FILES_BUCKET = 'game-files';
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Why this file can't be attached, or null if it's fine. */
export function pdfProblem(file: File): string | null {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return 'Please choose a PDF file.';
  if (file.size > MAX_PDF_BYTES) return 'The PDF must be 10 MB or smaller.';
  return null;
}

/** Whether a link is a web address (http:// or https://, no spaces). */
export const isWebLink = (v: string) => /^https?:\/\/\S+$/i.test(v.trim());

/** Uploads a game's PDF; returns its public link and original name. */
export async function uploadGamePdf(eventId: string, file: File): Promise<{ url: string; name: string } | { error: string }> {
  const problem = pdfProblem(file);
  if (problem) return { error: problem };
  const path = `${eventId}/${crypto.randomUUID()}.pdf`;
  const bucket = supabase.storage.from(GAME_FILES_BUCKET);
  const { error } = await bucket.upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (error) return { error: `Could not upload the PDF: ${error.message}` };
  return { url: bucket.getPublicUrl(path).data.publicUrl, name: file.name };
}
