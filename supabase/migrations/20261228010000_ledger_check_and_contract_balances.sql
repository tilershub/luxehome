-- 1. The "does this entry balance" check runs when a save completes, after
--    bos_call has returned, so it ran as the caller (ChatGPT's service role or a
--    signed-in user) and was refused. Every save that posts to the ledger failed.
alter function business_os.journal_balanced() security definer;
revoke all on function business_os.journal_balanced() from public,anon,authenticated;

-- 2. What a client still owes on a contract is worked out from the contract less
--    the receipts. The old hand-entered "Contract balance" line is neither a debt
--    of ours nor a second amount to collect, so it no longer appears as one.
create or replace function business_os.is_contract_balance(o business_os.obligations) returns boolean language sql stable set search_path='' as $$
  select o.kind='receivable' and o.description ilike 'contract balance%' and exists (select 1 from business_os.projects p where p.id=o.project_id and p.contract_value is not null) $$;
revoke all on function business_os.is_contract_balance(business_os.obligations) from public,anon,authenticated;

select business_os.patch_function('business_os.overview()','kind<>''receivable''',array[$a$from business_os.obligations where status='open' and not verified)$a$],array[$a$from business_os.obligations where status='open' and not verified and kind<>'receivable')$a$]);
select business_os.patch_function('business_os.dashboard_base(jsonb,text)','is_contract_balance',array[$a$from business_os.obligations where status='open' group by kind$a$],array[$a$from business_os.obligations o where status='open' and not business_os.is_contract_balance(o) group by kind$a$]);
select business_os.patch_function('public.lx_business(text,jsonb)','is_contract_balance',array[$a$from business_os.obligations where status='open' order by due_date nulls last,amount-settled desc) z),$a$],array[$a$from business_os.obligations o where status='open' and not business_os.is_contract_balance(o) order by due_date nulls last,amount-settled desc) z),$a$]);
select business_os.patch_function('business_os.t_get_statement(jsonb,text)','is_contract_balance',array[
  $a$into r from business_os.obligations where status='open' and kind=case k$a$,
  $a$else r := r||jsonb_build_object('payment_stages',$a$],array[
  $a$into r from business_os.obligations o where status='open' and not business_os.is_contract_balance(o) and kind=case k$a$,
  $a$else
      r := r||jsonb_build_object('contracts',(select coalesce(jsonb_agg(jsonb_build_object('project_id',id,'project',name,'contract',m->'revised_contract','received',m->'received','outstanding',m->'still_to_receive','receipts_to_check',coalesce((details->>'receipt_overlap_unverified')::boolean,false)) order by id),'[]') from (select p.id,p.name,p.details,business_os.project_money(p.id) m from business_os.projects p where p.status='active') q where (m->>'still_to_receive')::numeric>0));
      r := r||jsonb_build_object('total',(r->>'total')::numeric+(select coalesce(sum((c->>'outstanding')::numeric),0) from jsonb_array_elements(r->'contracts') c));
      r := r||jsonb_build_object('payment_stages',$a$]);
