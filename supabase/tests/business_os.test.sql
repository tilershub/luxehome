-- Run against a scratch database that has the migrations applied. Rolls back.
\set ON_ERROR_STOP 1
begin;
create function pg_temp.c(t text,a jsonb) returns jsonb language sql as $$ select public.bos_call(t,a,'owner@t.lk') $$;
create function pg_temp.fails(t text,a jsonb,pat text) returns void language plpgsql as $$
begin perform public.bos_call(t,a,'owner@t.lk'); raise exception 'EXPECTED FAILURE: % %',t,a;
exception when others then if sqlerrm !~* pat then raise exception 'wrong error for %: %',t,sqlerrm; end if; end $$;
create function pg_temp.ok(b boolean,m text) returns void language plpgsql as $$ begin if b is not true then raise exception 'FAILED: %',m; end if; raise notice 'ok - %',m; end $$;
do $$ declare c text; p text; r jsonb; r2 jsonb; u text; q text; w uuid; ob text; al text; qt text; m text; begin
  r:=pg_temp.c('save_customer','{"name":"Zed Client","phone":"0771234567","location":"Kandy"}'); c:=r->'customer'->>'id';
  r2:=pg_temp.c('save_customer','{"name":"Zed Client","phone":"0771234567","location":"Kandy"}');
  perform pg_temp.ok((r2->>'duplicate_request')::boolean and r2->'customer'->>'id'=c,'identical create is not repeated');
  r2:=pg_temp.c('save_customer','{"name":"Other","phone":"+94 77 123 4567"}'); perform pg_temp.ok((r2->>'ok')='false' and r2 ? 'possible_duplicates','same phone flagged as duplicate');
  r:=pg_temp.c('save_project',jsonb_build_object('name','TEST','customer_id',c,'private_terms',jsonb_build_array('Secret Villa'),'bathrooms',jsonb_build_array('B1','B2'))); p:=r->'project'->>'id';
  perform pg_temp.ok(jsonb_array_length(r->'bathrooms')=2,'bathrooms created');
  r:=pg_temp.c('save_project',jsonb_build_object('id',p,'stage','construction')); perform pg_temp.ok(r->'project'->>'stage'='construction' and r->'project'->>'name'='TEST','partial update keeps other fields');
  perform pg_temp.fails('update_website_project',jsonb_build_object('project_id',p,'title','T','slug','test-page'),'founder_approved');
  perform pg_temp.fails('update_website_project',jsonb_build_object('project_id',p,'title','T','slug','test-page','story','At secret villa','founder_approved',true),'names the client');
  perform pg_temp.c('update_website_project',jsonb_build_object('project_id',p,'title','T','slug','test-page','founder_approved',true,'scope_items',jsonb_build_array('Tiling')));
  select public_project_id into w from business_os.projects where id=p; perform pg_temp.ok((select not published from lx_projects where id=w),'new page starts unpublished');
  r:=pg_temp.c('record_daily_update',jsonb_build_object('project_id',p,'visit_date','2026-12-22','stage','Waterproofing','private_note','paid 5,000 to X','public_summary','Two coats applied.','bathroom','b1')); u:=r->'update'->>'id';
  perform pg_temp.fails('publish_to_website',jsonb_build_object('item','daily_update','id',u),'founder_approved');
  perform pg_temp.fails('publish_to_website',jsonb_build_object('item','daily_update','id',u,'founder_approved',true,'public_summary','Paid Rs 5,000'),'money');
  perform pg_temp.fails('publish_to_website',jsonb_build_object('item','daily_update','id',u,'founder_approved',true,'public_summary','Call 077 123 4567'),'phone');
  perform pg_temp.fails('publish_to_website',jsonb_build_object('item','daily_update','id',u,'founder_approved',true,'public_summary','For Zed Client'),'names the client');
  perform pg_temp.c('publish_to_website',jsonb_build_object('item','daily_update','id',u,'founder_approved',true)); perform pg_temp.c('publish_to_website',jsonb_build_object('item','daily_update','id',u,'founder_approved',true));
  perform pg_temp.ok((select count(*)=1 and max(note)='Two coats applied.' from lx_project_journey where project_id=w),'publishing twice gives one timeline entry, public text only');
  r:=pg_temp.c('save_inspection',jsonb_build_object('project_id',p,'test_type','waterproofing_flood','status','in_progress','started_on','2026-12-24','public_summary','Flood test started; result pending.')); q:=r->'inspection'->>'id';
  perform pg_temp.fails('save_inspection',jsonb_build_object('id',q,'status','passed'),'needs completed_on');
  perform pg_temp.fails('publish_to_website',jsonb_build_object('item','inspection','id',q,'founder_approved',true,'public_summary','Flood test passed'),'no confirmed result');
  perform pg_temp.c('publish_to_website',jsonb_build_object('item','inspection','id',q,'founder_approved',true)); perform pg_temp.ok((select status='in_progress' from lx_project_tests where source_ref=q),'pending test published as in progress');
  r:=pg_temp.c('save_inspection',jsonb_build_object('id',q,'status','passed','completed_on','2026-12-26','result_summary','No drop in level after 48 h','responsible_person','Site lead','measured_values','[{"label":"Drop","value":0,"unit":"mm"}]'::jsonb));
  perform pg_temp.ok(not exists(select 1 from lx_project_tests where source_ref=q),'changed result withdraws old public entry until re-approved');
  perform pg_temp.c('publish_to_website',jsonb_build_object('item','inspection','id',q,'founder_approved',true,'public_summary','No drop in water level.')); perform pg_temp.ok((select status='passed' and measured_label='Drop: 0 mm' from lx_project_tests where source_ref=q),'confirmed result published');
  r:=pg_temp.c('save_inspection',jsonb_build_object('project_id',p,'test_type','plumbing_pressure','status','failed','completed_on','2026-12-23','result_summary','Leak','responsible_person','A'));
  perform pg_temp.fails('save_inspection',jsonb_build_object('id',r->'inspection'->>'id','status','passed'),'retest');
  -- media
  r:=public.bos_media('add_photo',jsonb_build_object('project_id',p,'sha256','aa','original_path','x','kind','progress','update_id',u),'owner@t.lk'); m:=r->>'id';
  begin perform public.bos_media('prepare_publish',jsonb_build_object('id',m,'founder_approved',true),'o'); raise exception 'EXPECTED'; exception when others then perform pg_temp.ok(sqlerrm ~ 'not ready','unprocessed photo cannot publish'); end;
  perform public.bos_media('processed',jsonb_build_object('id',m,'status','ready','derivatives','{"large":"d"}'::jsonb),'o'); perform public.bos_media('prepare_publish',jsonb_build_object('id',m,'founder_approved',true),'o'); perform public.bos_media('commit_publish',jsonb_build_object('id',m,'paths','{"large":"/media/a.webp"}'::jsonb),'o');
  perform pg_temp.ok((select image_urls=array['/media/a.webp'] from lx_project_journey where source_ref=u),'photo attached to its timeline entry');
  perform pg_temp.ok(public.bos_media('find','{"sha256":"aa"}','o')->'photo'->>'id'=m,'hash finds existing photo');
  r:=pg_temp.c('unpublish_from_website',jsonb_build_object('item','photo','id',m)); perform pg_temp.ok(r->'delete_public_files'='["/media/a.webp"]' and (select image_urls='{}' from lx_project_journey where source_ref=u),'photo unpublish clears page and lists files');
  -- finance
  r:=pg_temp.c('record_transaction',jsonb_build_object('kind','client_receipt','amount',150000,'project_id',p,'counterparty','Client','occurred_on','2026-12-24'));
  perform pg_temp.ok((select array_agg(planned_amount order by account)=array[15000,120000,15000]::numeric[] and sum(transferred_amount)=0 from business_os.allocations where transaction_id=r->'transaction'->>'id'),'80/10/10 planned, nothing marked transferred');
  select id into al from business_os.allocations where transaction_id=r->'transaction'->>'id' and account='savings';
  perform pg_temp.fails('record_allocation_transfer',jsonb_build_object('allocation_id',al,'amount',20000),'still to be transferred'); perform pg_temp.c('record_allocation_transfer',jsonb_build_object('allocation_id',al));
  r2:=pg_temp.c('record_transaction',jsonb_build_object('kind','client_receipt','amount',150000,'project_id',p,'counterparty','Client','occurred_on','2026-12-24','notes','again')); perform pg_temp.ok(r2->>'ok'='false','near-duplicate payment stopped');
  r:=pg_temp.c('record_transaction','{"kind":"site_visit_receipt","amount":10000}'); perform pg_temp.ok(jsonb_array_length(r->'planned_allocation')=1 and r->'planned_allocation'->0->>'account'='operational','site visit fee is 100% operational');
  perform pg_temp.fails('record_transaction','{"kind":"payment","amount":5,"occurred_on":"2026-12-01"}','starts on'); perform pg_temp.fails('record_transaction','{"kind":"payment","amount":-5}','greater than zero');
  r:=pg_temp.c('save_purchase',jsonb_build_object('project_id',p,'supplier','S','item','Grout','amount',1000,'status','delivered','on_credit',true)); ob:=r->'payable'->>'id';
  perform pg_temp.fails('record_transaction',jsonb_build_object('kind','payment','amount',2000,'obligation_id',ob),'over-settle');
  r:=pg_temp.c('record_transaction',jsonb_build_object('kind','payment','amount',1000,'obligation_id',ob)); perform pg_temp.ok(r->'obligation'->>'status'='settled','credit purchase settled by payment');
  r:=pg_temp.c('correct_transaction',jsonb_build_object('id',r->'transaction'->>'id','reason','wrong amount','replacement',jsonb_build_object('kind','payment','amount',400,'obligation_id',ob)));
  perform pg_temp.ok((select settled=400 and status='open' from business_os.obligations where id=ob),'correction reverses and replaces settlement');
  perform pg_temp.ok((pg_temp.c('get_finance_report','{}')->>'cash_out')::numeric=400,'voided transaction excluded from totals');
  -- quotations
  r:=pg_temp.c('save_quotation',jsonb_build_object('project_id',p,'title','Q','items','[{"description":"a","quantity":1,"unit_cost":900,"unit_price":1000}]'::jsonb)); qt:=r->'quotation'->>'id';
  perform pg_temp.ok(not (r->>'margin_ok')::boolean and (r->'quotation'->>'net_margin')::numeric=0.07 and jsonb_array_length(r->'quotation'->'payment_schedule')=5,'7% net margin after commission flagged; 5 stages');
  perform pg_temp.fails('decide_quotation',jsonb_build_object('id',qt,'status','sent'),'below'); perform pg_temp.fails('decide_quotation',jsonb_build_object('id',qt,'status','approved'),'cannot move');
  perform pg_temp.c('decide_quotation',jsonb_build_object('id',qt,'status','sent','below_margin_reason','strategic'));
  r:=pg_temp.c('save_quotation',jsonb_build_object('id',qt,'discount_lkr',50)); perform pg_temp.ok(r->'quotation'->>'revision'='2' and r->'quotation'->>'revision_of'=qt and r->'quotation'->>'id'<>qt,'editing a sent quotation makes a revision');
  -- reads + access
  perform pg_temp.c('get_dashboard','{}'); perform pg_temp.c('get_project',jsonb_build_object('project_id',p)); perform pg_temp.c('search_records','{"record_type":"transactions","query":"grout"}'); perform pg_temp.c('search_records','{"record_type":"website_enquiries"}');
  perform pg_temp.fails('search_records','{"record_type":"oauth_grants"}','Unknown record_type'); perform pg_temp.fails('drop_all','{}','Unknown tool');
  perform pg_temp.ok(position('original_path' in pg_temp.c('get_project',jsonb_build_object('project_id',p))::text)=0,'storage paths are not returned');
  begin update business_os.audit_log set action='x'; raise exception 'EXPECTED'; exception when others then perform pg_temp.ok(sqlerrm ~ 'append-only','audit log is append-only'); end;
  perform pg_temp.c('publish_to_website',jsonb_build_object('item','project','id',p,'founder_approved',true)); perform pg_temp.ok((select published from lx_projects where id=w),'project published');
  perform set_config('t.w',w::text,true); perform set_config('t.p',p,true);
end $$;
-- OAuth
do $$ declare v jsonb; begin
  perform public.bos_oauth('issue_code','{"client_id":"c","actor":"owner@t.lk","resource":"R","scope":"s","redirect_uri":"u","code_hash":"ch","code_challenge":"x"}');
  perform pg_temp.ok(public.bos_oauth('exchange_code','{"code_hash":"ch","client_id":"c","redirect_uri":"u","challenge":"BAD","access_hash":"a1","refresh_hash":"r1"}') is null,'wrong PKCE verifier rejected');
  perform pg_temp.ok(public.bos_oauth('exchange_code','{"code_hash":"ch","client_id":"c","redirect_uri":"u","challenge":"x","access_hash":"a1","refresh_hash":"r1"}') is not null,'code exchanged');
  perform pg_temp.ok(public.bos_oauth('verify','{"access_hash":"a1","resource":"R"}')->>'actor'='owner@t.lk','token verified'); perform pg_temp.ok(public.bos_oauth('verify','{"access_hash":"a1","resource":"OTHER"}') is null,'token bound to audience');
  perform pg_temp.ok(public.bos_oauth('refresh','{"old_hash":"r1","client_id":"c","access_hash":"a2","refresh_hash":"r2"}') is not null and public.bos_oauth('verify','{"access_hash":"a1","resource":"R"}') is null,'refresh rotates tokens');
  perform pg_temp.ok(not (public.bos_oauth('is_owner','{"email":"ed@t.lk"}')->>'owner')::boolean,'editor cannot connect');
  perform pg_temp.ok(public.bos_oauth('exchange_code','{"code_hash":"ch","client_id":"c","redirect_uri":"u","challenge":"x","access_hash":"a9","refresh_hash":"r9"}') is null and public.bos_oauth('verify','{"access_hash":"a2","resource":"R"}') is null,'replayed code revokes the grant');
end $$;
-- Anonymous visitors
set local role anon;
do $$ declare t text; begin
  foreach t in array array['select 1 from business_os.transactions','select 1 from business_os.customers','select public.bos_call(''get_dashboard'',''{}'',''x'')','select public.bos_oauth(''is_owner'',''{}'')','select public.bos_media(''get'',''{}'',''x'')','insert into public.lx_projects(slug,title) values(''x'',''x'')','delete from public.lx_project_tests'] loop
    begin execute t; raise exception 'ANON ALLOWED: %',t; exception when insufficient_privilege then null; end; end loop; raise notice 'ok - anonymous role blocked from all private data and writes'; end $$;
do $$ begin if (select count(*) from public.lx_project_tests)<>1 then raise exception 'anon should see published test'; end if; end $$;
reset role;
do $$ begin perform public.bos_call('unpublish_from_website',jsonb_build_object('item','project','id',current_setting('t.p')),'owner@t.lk'); end $$;
set local role anon;
do $$ begin if (select count(*) from public.lx_project_tests)<>0 then raise exception 'anon sees unpublished'; end if; raise notice 'ok - unpublishing hides tests from anonymous visitors'; end $$;
reset role;
rollback;
