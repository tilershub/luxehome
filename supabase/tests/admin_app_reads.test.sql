-- What staff see on the admin home. Run on a scratch database; rolls back.
begin;
create function pg_temp.ok(c boolean,m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %',m; end if; raise notice 'ok - %',m; end $$;
create function pg_temp.as_user(e text) returns void language sql as $$ select set_config('request.jwt.claims',jsonb_build_object('sub',(select id from auth.users where email=e),'role','authenticated')::text,true) $$;
insert into auth.users(email,email_confirmed_at) values ('o9@t.lk',now()),('site9@t.lk',now()),('sales9@t.lk',now()),('acc9@t.lk',now()),('ed9@t.lk',now());
insert into private.lx_admin_emails(email,role,active) values ('o9@t.lk','owner',true),('site9@t.lk','site',true),('sales9@t.lk','sales',true),('acc9@t.lk','accounts',true),('ed9@t.lk','editor',true);
do $$ declare r jsonb; pid text; begin
  r := business_os.t_save_project('{"name":"Role test","status":"active","contract_value":500000}','test'); pid := r->'project'->>'id';
  perform pg_temp.as_user('site9@t.lk'); r := public.lx_business('home');
  perform pg_temp.ok(r ? 'operations' and r ? 'projects' and not r ?| array['cash','cash_position','month','liabilities','sales','to_reconcile'],'site role sees work, no money and no sales');
  perform pg_temp.ok(r::text !~ '500000|contract|received|cost|spent|payments','no amounts anywhere for the site role');
  perform pg_temp.ok(public.lx_business('options')->'categories'='[]' ,'expense categories only for finance and procurement');
  perform pg_temp.as_user('sales9@t.lk'); r := public.lx_business('home'); perform pg_temp.ok(r ? 'sales' and not r->'sales' ? 'expected_from_projects' and not r ? 'projects' and not r ? 'cash_position','sales role sees sales counts only');
  perform pg_temp.as_user('acc9@t.lk'); r := public.lx_business('home'); perform pg_temp.ok(r ? 'cash_position' and r ? 'liabilities' and jsonb_array_length(public.lx_business('options')->'categories')>3,'accounts role sees money');
  perform pg_temp.as_user('o9@t.lk'); r := public.lx_business('home'); perform pg_temp.ok(r ? 'cash_position' and r ? 'sales' and r ? 'projects' and (public.lx_business('rates')->>'minimum_margin')::numeric=0.11,'owner sees everything');
  perform pg_temp.as_user('ed9@t.lk'); begin perform public.lx_business('home'); raise exception 'FAILED: editor saw the dashboard'; exception when insufficient_privilege then raise notice 'ok - editor has no business dashboard'; end;
end $$;
rollback;
