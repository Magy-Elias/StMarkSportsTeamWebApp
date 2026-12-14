-- Extra admin addresses that get a copy (cc) of every email sent to the team
-- address (one.99.stmark@gmail.com): new Event Registration requests, and
-- "games changed" emails when they go to the team address.
-- One or more addresses, separated by commas. Set it with:
--   update public.app_settings set value = 'a@example.com, b@example.com' where key = 'admin_email';
insert into public.app_settings (key, value) values ('admin_email', null) on conflict (key) do nothing;
