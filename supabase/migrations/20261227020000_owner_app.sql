-- The owner's phone app: the same private records ChatGPT uses, through one
-- function that only answers a signed-in, confirmed account with role 'owner'.
create or replace function private.lx_owner_email() returns text language sql stable security definer set search_path='' as $$
  select lower(u.email) from auth.users u join private.lx_admin_emails e on lower(e.email)=lower(u.email)
  where u.id=(select auth.uid()) and u.email_confirmed_at is not null and e.active and e.role='owner' $$;
revoke all on function private.lx_owner_email() from public, anon, authenticated;

create or replace function public.lx_business(p_op text, p_args jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := private.lx_owner_email(); a jsonb := coalesce(p_args,'{}'); r jsonb; tok text; pid text := a->>'project_id';
  today date := (now() at time zone 'Asia/Colombo')::date;
  writes text[] := array['record_transaction','correct_transaction','record_allocation_transfer','save_obligation','save_purchase','save_task','record_daily_update','save_inspection']; begin
  if p_op='me' then return jsonb_build_object('owner',who is not null); end if;
  if who is null then raise exception 'Only the owner account can open this.' using errcode='42501'; end if;
  if length(a::text)>20000 then perform business_os.fail('That is too long to save.'); end if;
  case p_op
    when 'home' then return business_os.t_get_dashboard('{}',who);
    when 'finance' then
      return jsonb_build_object('today',today,'start_date',business_os.policy('start_date'),
        'report',business_os.t_get_finance_report(jsonb_strip_nulls(jsonb_build_object('from',a->>'from','to',a->>'to')),who),
        'transactions',(select coalesce(jsonb_agg(z order by z.occurred_on desc nulls last,z.created_at desc),'[]') from (select id,occurred_on,kind,counterparty,category,inflow,outflow,project_id,notes,created_at from business_os.transactions
            where voided_at is null and not historical and (inflow>0 or outflow>0) and (a->>'from' is null or occurred_on>=(a->>'from')::date) order by occurred_on desc nulls last,created_at desc limit 200) z),
        'obligations',(select coalesce(jsonb_agg(z),'[]') from (select id,kind,counterparty,description,amount-settled outstanding,due_date,verified,project_id from business_os.obligations where status='open' order by due_date nulls last,amount-settled desc) z),
        'allocations',(select coalesce(jsonb_agg(z),'[]') from (select l.id,l.account,l.planned_amount-l.transferred_amount remaining,t.occurred_on,t.counterparty from business_os.allocations l join business_os.transactions t on t.id=l.transaction_id where not l.voided and l.planned_amount>l.transferred_amount order by t.occurred_on,l.id) z),
        'projects',(select coalesce(jsonb_agg(z),'[]') from (select id,name,status from business_os.projects where status<>'archived' order by status<>'active',id) z));
    when 'sites' then
      return jsonb_build_object('today',today,'projects',(select coalesce(jsonb_agg(z),'[]') from (select id,name,status,stage from business_os.projects where status<>'archived' order by status<>'active',id) z));
    when 'site' then
      r := business_os.t_get_project(a,who);
      return jsonb_build_object('today',today,'project',(r->'project')-'private_terms'-'details','website',r->'website','money',r->'money','bathrooms',r->'bathrooms','updates',r->'project_daily_updates','tests',r->'inspections','tasks',r->'work_items','purchases',r->'purchases','photos',jsonb_array_length(r->'media'));
    when 'upload_link' then
      perform public.bos_media('check',jsonb_build_object('project_id',pid),who);
      tok := translate(encode(extensions.gen_random_bytes(32),'base64'),'+/=','-_');
      perform public.bos_media('new_ticket',jsonb_build_object('token_hash',encode(sha256(convert_to(tok,'utf8')),'hex'),'defaults',jsonb_strip_nulls(jsonb_build_object('project_id',pid,'stage',a->>'stage')),'purpose','photo'),who);
      return jsonb_build_object('path','/upload#'||tok);
    else
      if not (p_op=any(writes)) then perform business_os.fail('Unknown request.'); end if;
      r := public.bos_call(p_op,a,who);
      if p_op='record_transaction' and r->'transaction'->>'id' is not null then update business_os.transactions set source='admin_app' where id=r->'transaction'->>'id' and source='chatgpt' and created_at>now()-interval '1 minute'; end if;
      return r;
  end case; end $$;
revoke all on function public.lx_business(text,jsonb) from public, anon;
grant execute on function public.lx_business(text,jsonb) to authenticated;
