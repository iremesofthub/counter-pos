-- Lets the Close day page say whether the emailed sheet arrived.
alter table public.email_log
  add column sheet_date date,   -- the day of the Close day sheet that was sent
  add column provider_id text,  -- Resend's id for the message
  add column delivery text;     -- the final answer: delivered or failed
