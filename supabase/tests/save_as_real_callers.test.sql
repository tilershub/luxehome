-- Money must save for the callers that really save it: ChatGPT (service_role) and
-- a signed-in owner. Checks that wait until the save completes are forced to run
-- here, as that caller. Run on a scratch database; rolls back.
begin;
create function pg_temp.ok(c boolean,m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %',m; end if; raise notice 'ok - %',m; end $$;
grant usage on schema public to service_role,authenticated;
insert into auth.users(email,email_confirmed_at) values ('o8@t.lk',now()); insert into private.lx_admin_emails(email,role,active) values ('o8@t.lk','owner',true);
do $$ begin perform pg_temp.ok(not exists (select 1 from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='business_os' and t.tgdeferrable and not t.tgisinternal and not p.prosecdef),'every check that runs at the end of a save has its own permission'); end $$;
do $$ declare r jsonb; pid text; t text; begin
  r := business_os.t_save_project('{"name":"Contract test","status":"active","contract_value":1000000}','t'); pid := r->'project'->>'id';
  insert into business_os.obligations(id,kind,counterparty,description,amount,settled,project_id,opening,verified) values ('OB-C8','receivable','Client','Contract balance',1000000,0,pid,true,false),('OB-R8','receivable','Neighbour','Borrowed tools deposit',3000,0,null,false,true);
  perform set_config('t.pid',pid,true); perform set_config('t.uid',(select id::text from auth.users where email='o8@t.lk'),true); end $$;
set local role service_role;
do $$ declare r jsonb; begin
  r := public.bos_call('record_transaction','{"kind":"loan_received","amount":1700,"counterparty":"Lender 8","account":"cash"}','chat'); set constraints all immediate; set constraints all deferred;
  perform set_config('t.a',r->>'ok',true);
  r := public.bos_call('record_transaction','{"kind":"payment","amount":6500,"counterparty":"Taxi 8","category":"Transport","account":"cash"}','chat'); set constraints all immediate; set constraints all deferred;
  r := public.bos_call('save_obligation','{"kind":"payable","counterparty":"Lender 9","description":"Old loan","amount":220000,"opening":true}','chat'); set constraints all immediate; set constraints all deferred;
  r := public.bos_call('record_transaction',jsonb_build_object('kind','client_receipt','amount',200000,'counterparty','Client','project_id',current_setting('t.pid'),'account','bank'),'chat'); set constraints all immediate; set constraints all deferred;
end $$;
reset role;
set local role authenticated;
do $$ declare r jsonb; begin perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('t.uid'),'role','authenticated')::text,true);
  r := public.lx_business('record_transaction','{"kind":"payment","amount":450,"counterparty":"Fuel 8","category":"Fuel","account":"cash"}'); set constraints all immediate; set constraints all deferred; end $$;
reset role;
do $$ declare r jsonb; pid text := current_setting('t.pid'); begin
  perform pg_temp.ok((select count(*) from business_os.transactions where counterparty in ('Lender 8','Taxi 8','Client','Fuel 8'))=4 and (select sum(debit-credit) from business_os.journal_lines)=0,'loan, payment, debt and receipt save from ChatGPT; payment saves from the app; ledger balances');
  r := business_os.t_get_statement('{"statement":"receivables"}','t');
  perform pg_temp.ok((select (c->>'outstanding')::numeric from jsonb_array_elements(r->'contracts') c where c->>'project_id'=pid)=800000,'contract still to receive follows the receipts');
  perform pg_temp.ok(not r->'items' @> '[{"id":"OB-C8"}]','contract balance is not listed as a separate amount'); perform pg_temp.ok(r->'items' @> '[{"id":"OB-R8"}]','other money owed to us stays');
  r := public.lx_business('finance'); perform pg_temp.ok(not r->'obligations' @> '[{"id":"OB-C8"}]' and r->'obligations' @> '[{"id":"OB-R8"}]','finance screens do not show a contract balance as a debt');
  perform pg_temp.ok((business_os.overview()->'to_reconcile'->>'debts')::int=(select count(*) from business_os.obligations where status='open' and not verified and kind<>'receivable'),'debts to confirm counts only what we owe');
end $$;
rollback;
