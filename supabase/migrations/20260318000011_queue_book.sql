-- Separate website and maintenance daily calling queues.
-- Existing queues stay on the website book.

ALTER TABLE public.daily_call_queues
  ADD COLUMN IF NOT EXISTS book text NOT NULL DEFAULT 'website';

ALTER TABLE public.daily_call_queues
  DROP CONSTRAINT IF EXISTS daily_call_queues_workspace_id_user_id_queue_date_key;

ALTER TABLE public.daily_call_queues
  DROP CONSTRAINT IF EXISTS daily_call_queues_book_check;

ALTER TABLE public.daily_call_queues
  ADD CONSTRAINT daily_call_queues_book_check
  CHECK (book IN ('website', 'maintenance'));

CREATE UNIQUE INDEX IF NOT EXISTS daily_call_queues_user_day_book_uidx
  ON public.daily_call_queues (workspace_id, user_id, queue_date, book);

CREATE INDEX IF NOT EXISTS idx_daily_call_queues_book_day
  ON public.daily_call_queues (workspace_id, queue_date, book);
