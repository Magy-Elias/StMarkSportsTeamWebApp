-- Storage for the PDFs attached to games (Event Management).
-- Files are saved as game-files/<event id>/<random id>.pdf. The bucket is
-- public for reading, so the link on a game card opens the PDF directly; the
-- random file name means a link can't be guessed. Only team members can
-- upload, only PDFs, at most 10 MB each.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('game-files', 'game-files', true, 10485760, array['application/pdf'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Team members can upload game files" on storage.objects;
create policy "Team members can upload game files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'game-files' and public.is_member());

-- Whoever uploaded a file (or the admin) can delete it.
drop policy if exists "Uploader or admin can delete game files" on storage.objects;
create policy "Uploader or admin can delete game files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'game-files' and (owner_id = auth.uid()::text or public.is_admin()));
