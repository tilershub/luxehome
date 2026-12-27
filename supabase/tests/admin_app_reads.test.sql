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
  -- Editor: add updates and photos on active projects, and nothing else.
  perform business_os.t_record_daily_update(jsonb_build_object('project_id',pid,'stage','Tiling','private_note','Paid tiler LKR 77777'),'o9@t.lk');
  perform business_os.t_save_task(jsonb_build_object('project_id',pid,'title','Pay 88888','due_date',current_date),'o9@t.lk');
  insert into business_os.obligations(id,kind,counterparty,description,amount,due_date) values ('OB-T9','payable','Secret Supplier','x',99999,current_date);
  perform business_os.t_save_bathroom(jsonb_build_object('project_id',pid,'label','Bathroom 1'),'o9@t.lk');
  perform pg_temp.as_user('site9@t.lk'); r := public.lx_business('calendar'); perform pg_temp.ok(r::text !~ 'Secret Supplier' and r::text ~ '88888','calendar hides bills from site staff, keeps their tasks');
  perform pg_temp.as_user('acc9@t.lk'); perform pg_temp.ok(public.lx_business('calendar')::text ~ 'Secret Supplier','calendar shows bills to accounts');
  perform pg_temp.as_user('ed9@t.lk');
  perform pg_temp.ok(public.lx_business('me')->'modules'='["site_updates"]','editor has the one permission');
  perform pg_temp.ok((select count(*) from jsonb_array_elements(public.lx_business('sites')->'projects') p where p->>'id'=pid)=1,'editor can choose the project');
  r := public.lx_business('site',jsonb_build_object('project_id',pid)); perform pg_temp.ok(r::text !~ '77777|500000|contract|money|task|purchase' and r->'updates'='[]' and jsonb_array_length(r->'bathrooms')=1,'editor sees no money, tasks or notes by others');
  r := public.lx_business('record_daily_update',jsonb_build_object('project_id',pid,'bathroom','Bathroom 1','stage','Tiling','private_note','Wall tiles done','public_summary','x','contract_value',1)); perform pg_temp.ok((r->>'ok')::boolean and r->'update'->>'id' like 'DU-%' and r::text !~ '77777','editor saves an update; the reply shows no other notes');
  perform pg_temp.ok((select public_summary is null and publication_status='private' from business_os.project_daily_updates where id=r->'update'->>'id'),'editor update stays private with no website text');
  perform pg_temp.ok(jsonb_array_length(public.lx_business('site',jsonb_build_object('project_id',pid))->'updates')=1,'editor sees their own update');
  perform pg_temp.ok(public.lx_business('upload_link',jsonb_build_object('project_id',pid))->>'path' like '/upload#%','editor can open a photo link');
  begin perform public.lx_business('record_daily_update',jsonb_build_object('project_id',pid,'bathroom','Invented room','stage','Tiling','private_note','y')); raise exception 'FAILED: bathroom invented'; exception when raise_exception then perform pg_temp.ok(sqlerrm like 'That bathroom%','editor cannot invent a bathroom'); end;
  begin perform public.lx_business('record_daily_update',r->'update'||'{"private_note":"z"}'); raise exception 'FAILED: update changed'; exception when insufficient_privilege then raise notice 'ok - editor cannot change saved updates'; end;
  perform pg_temp.ok(public.lx_business('calendar')->'events'='[]' and public.lx_business('find','{"query":"Role test"}')->'results'='[]','editor calendar and search are empty');
  declare o text[]; begin
    foreach o slice 1 in array array[['home','{}'],['records','{"record_type":"daily_updates"}'],['records','{"record_type":"projects"}'],['records','{"record_type":"media"}'],['cash','{}'],['finance','{}'],['statement','{"statement":"register"}'],['settings','{}'],['save_project','{}'],['save_bathroom','{}'],['update_stage','{}'],['save_inspection','{}'],['prepare_case_study','{}'],['save_task','{}'],['record_transaction','{}'],['files_none','{}']] loop
      begin perform public.lx_business(o[1],o[2]::jsonb); raise exception 'FAILED: editor could use %',o[1]; exception when insufficient_privilege then null; end; end loop;
    raise notice 'ok - editor is refused everything else'; end;
  perform pg_temp.ok(public.lx_business('files','{"ids":["PH-001"]}')->'files'='[]','editor cannot open private photo files');
end $$;
rollback;
