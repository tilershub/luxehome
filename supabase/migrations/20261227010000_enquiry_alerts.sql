-- Phone alerts for new website enquiries. The push message carries no customer
-- details: it only wakes the admin app, which shows a fixed sentence.
create extension if not exists pg_net with schema extensions;

create table if not exists business_os.push_keys (
  id boolean primary key default true check (id), private_jwk jsonb not null, public_key text not null, created_at timestamptz not null default now());
create table if not exists business_os.push_devices (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null, label text, created_at timestamptz not null default now(), last_sent_at timestamptz);
create table if not exists business_os.enquiry_alerts (
  enquiry_id uuid primary key references public.lx_site_inspections(id) on delete cascade, created_at timestamptz not null default now(), sent_at timestamptz);
create index if not exists enquiry_alerts_waiting on business_os.enquiry_alerts(created_at) where sent_at is null;
alter table business_os.push_keys enable row level security;
alter table business_os.push_devices enable row level security;
alter table business_os.enquiry_alerts enable row level security;
revoke all on business_os.push_keys, business_os.push_devices, business_os.enquiry_alerts from public, anon, authenticated;

create or replace function public.bos_push(p_op text, a jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; begin
  case p_op
    when 'key' then
      if a ? 'private_jwk' then insert into business_os.push_keys(private_jwk,public_key) values (a->'private_jwk',a->>'public_key') on conflict (id) do nothing; end if;
      select jsonb_build_object('private_jwk',private_jwk,'public_key',public_key) into r from business_os.push_keys;
    when 'register' then
      insert into business_os.push_devices(endpoint,user_id,label) values (a->>'endpoint',(a->>'user_id')::uuid,left(a->>'label',80))
        on conflict (endpoint) do update set user_id=excluded.user_id,label=excluded.label;
      r:='{"ok":true}';
    when 'remove' then delete from business_os.push_devices where endpoint=a->>'endpoint'; r:='{"ok":true}';
    when 'claim' then
      -- Each enquiry is claimed once, so calling the sender again sends nothing.
      with c as (update business_os.enquiry_alerts set sent_at=now() where sent_at is null returning 1) select jsonb_build_object('waiting',count(*)) into r from c;
      if (r->>'waiting')::int > 0 then r:=r||jsonb_build_object('devices',(select coalesce(jsonb_agg(endpoint),'[]') from business_os.push_devices)); end if;
    when 'sent' then update business_os.push_devices set last_sent_at=now() where endpoint=a->>'endpoint'; r:='{"ok":true}';
    else raise exception 'unknown op'; end case;
  return r; end $$;
revoke all on function public.bos_push(text,jsonb) from public, anon, authenticated;
grant execute on function public.bos_push(text,jsonb) to service_role;

create or replace function business_os.alert_new_enquiry() returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- An alert problem must never lose the enquiry itself.
  begin
    insert into business_os.enquiry_alerts(enquiry_id) values (new.id) on conflict do nothing;
    perform net.http_post(url:='https://ctxugrhuanygycjgijcf.supabase.co/functions/v1/enquiry-alert', body:='{"op":"alert"}'::jsonb, timeout_milliseconds:=15000);
  exception when others then raise warning 'enquiry alert not queued: %', sqlerrm; end;
  return null; end $$;
revoke all on function business_os.alert_new_enquiry() from public, anon, authenticated;
drop trigger if exists lx_site_inspections_alert on public.lx_site_inspections;
create trigger lx_site_inspections_alert after insert on public.lx_site_inspections for each row execute function business_os.alert_new_enquiry();
