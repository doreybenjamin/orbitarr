-- Enable RLS on hidden_media (Data API locked; app uses server connection).
alter table public.hidden_media enable row level security;
