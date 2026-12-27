-- Business OS v2, last pieces: supporting documents, allocation exceptions,
-- supplier quotes, manufacturer warranties, 3D renders and handover photos,
-- a validated import, printed documents and private file access for staff.

create or replace function business_os.patch_function(p_fn text,p_marker text,p_from text[],p_to text[]) returns void language plpgsql set search_path='' as $$
declare d text := pg_get_functiondef(p_fn::regprocedure); i int; begin
  if d like '%'||p_marker||'%' then return; end if;
  for i in 1..array_length(p_from,1) loop if position(p_from[i] in d)=0 then raise exception 'Part % of % was not found',i,p_fn; end if; d := replace(d,p_from[i],p_to[i]); end loop; execute d; end $$;
revoke all on function business_os.patch_function(text,text,text[],text[]) from public,anon,authenticated;

alter table business_os.transactions add column if not exists document_id text references business_os.documents(id), add column if not exists import_ref text;
create unique index if not exists transactions_import_ref on business_os.transactions(import_ref) where import_ref is not null;
create index if not exists transactions_document on business_os.transactions(document_id) where document_id is not null;
alter table business_os.purchases add column if not exists document_id text references business_os.documents(id);
create index if not exists purchases_document on business_os.purchases(document_id) where document_id is not null;
alter table business_os.projects add column if not exists manager text;
alter table business_os.warranties add column if not exists provider text not null default 'company';
alter table business_os.warranties drop constraint if exists warranties_provider; alter table business_os.warranties add constraint warranties_provider check (provider in ('company','manufacturer'));
alter table business_os.warranties add column if not exists manufacturer text, add column if not exists document_id text references business_os.documents(id);
create index if not exists warranties_document on business_os.warranties(document_id) where document_id is not null;
alter table business_os.media add column if not exists alt_text text;
do $$ declare c text; begin for c in select conname from pg_constraint where conrelid='business_os.media'::regclass and contype='c' and pg_get_constraintdef(oid) like '%evidence%' loop execute format('alter table business_os.media drop constraint %I',c); end loop; end $$;
alter table business_os.media add constraint media_kind_check check (kind in ('existing','before','progress','finished','layout','evidence','render','handover'));
alter table public.lx_project_gallery add column if not exists alt_text text;

create table if not exists business_os.supplier_quotes (id text primary key, supplier text not null, item text not null, project_id text references business_os.projects(id), quantity numeric, unit text, unit_price numeric(14,2) not null check (unit_price>0), quoted_on date not null, valid_until date, status text not null default 'received' check (status in ('received','chosen','rejected')), document_id text references business_os.documents(id), notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists supplier_quotes_project on business_os.supplier_quotes(project_id); create index if not exists supplier_quotes_document on business_os.supplier_quotes(document_id);
alter table business_os.supplier_quotes enable row level security; revoke all on business_os.supplier_quotes from public,anon,authenticated;
create or replace function business_os.t_save_supplier_quote(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$ declare r jsonb; begin
  if a->>'id' is null then a := jsonb_build_object('quoted_on',(now() at time zone 'Asia/Colombo')::date)||jsonb_strip_nulls(a); end if;
  r := business_os.save('supplier_quotes','SQ',a,array['supplier','item','project_id','quantity','unit','unit_price','quoted_on','valid_until','status','document_id','notes'],actor);
  return jsonb_build_object('supplier_quote',r,'other_prices',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'supplier',supplier,'unit_price',unit_price,'quoted_on',quoted_on) order by unit_price),'[]') from business_os.supplier_quotes q where lower(q.item)=lower(r->>'item') and q.id<>r->>'id')); end $$;

-- A different split for one receipt: only before any of it has moved.
create or replace function business_os.t_change_allocation(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare t business_os.transactions; k text; v numeric; total numeric := 0; b jsonb; begin
  select * into t from business_os.transactions where id=a->>'transaction_id' for update;
  if t.id is null or t.voided_at is not null or t.historical or t.kind is null or t.kind not in ('client_receipt','site_visit_receipt') then perform business_os.fail('Give a client or site visit receipt.'); end if;
  if not coalesce((a->>'founder_approved')::boolean,false) or nullif(trim(a->>'reason'),'') is null then perform business_os.fail('A different split needs founder_approved and a reason.'); end if;
  if exists (select 1 from business_os.allocations where transaction_id=t.id and not voided and transferred_amount>0) then perform business_os.fail('Part of this receipt has already been moved, so its plan cannot change.'); end if;
  select jsonb_agg(to_jsonb(x)) into b from business_os.allocations x where transaction_id=t.id and not voided;
  foreach k in array array['project','operational','savings'] loop v := coalesce((a->>k)::numeric,0); if v<0 then perform business_os.fail('Amounts cannot be negative.'); end if; total := total+v; end loop;
  if total<>t.inflow then perform business_os.fail(format('The parts add up to %s but the receipt is %s.',total,t.inflow)); end if;
  update business_os.allocations set voided=true where transaction_id=t.id and not voided;
  foreach k in array array['project','operational','savings'] loop v := coalesce((a->>k)::numeric,0); if v>0 then insert into business_os.allocations(id,transaction_id,account,percent,planned_amount) values (business_os.next_id('AL'),t.id,k,round(100*v/t.inflow,2),v) on conflict (transaction_id,account) do update set percent=excluded.percent,planned_amount=excluded.planned_amount,voided=false; end if; end loop;
  perform business_os.log(actor,'allocation_exception','transactions',t.id,jsonb_build_object('before',b,'reason',a->>'reason','after',a));
  return jsonb_build_object('transaction_id',t.id,'planned_allocation',(select jsonb_agg(jsonb_build_object('id',id,'account',account,'percent',percent,'planned',planned_amount)) from business_os.allocations where transaction_id=t.id and not voided),'note','This is a plan. Record each move with record_allocation_transfer.'); end $$;

-- Bringing in entries kept elsewhere. Every row goes through the same rules as
-- a new entry; a row is only ever imported once; the check run saves nothing.
create or replace function business_os.t_import_transactions(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare x jsonb; n int := 0; ref text; r jsonb; res jsonb := '[]'; good int := 0; bad int := 0; dry boolean := not coalesce((a->>'save')::boolean,false); src text := nullif(trim(a->>'source'),''); begin
  if src is null then perform business_os.fail('Say where these entries come from, for example the chat name and date.'); end if;
  if jsonb_array_length(coalesce(a->'rows','[]')) not between 1 and 200 then perform business_os.fail('Give between 1 and 200 rows.'); end if;
  if not dry and not coalesce((a->>'founder_approved')::boolean,false) then perform business_os.fail('Show the check result to the founder first, then save with founder_approved.'); end if;
  for x in select * from jsonb_array_elements(a->'rows') loop n := n+1; ref := src||'#'||coalesce(x->>'row_ref',encode(sha256(convert_to((x-'confirm_not_duplicate')::text,'utf8')),'hex')); r := null;
    if exists (select 1 from business_os.transactions where import_ref=ref) then res := res||jsonb_build_array(jsonb_build_object('row',n,'result','already_imported')); continue; end if;
    begin
      if x->>'occurred_on' is null then perform business_os.fail('The date is missing.'); end if;
      r := business_os.t_record_transaction(x-'row_ref'-'confirmed'-'historical',actor);
      if coalesce((r->>'saved')::boolean,true)=false then bad := bad+1; res := res||jsonb_build_array(jsonb_build_object('row',n,'result','possible_duplicate','existing',r->'possible_duplicates')); continue; end if;
      update business_os.transactions set import_ref=ref,source='import',verification=case when coalesce((x->>'confirmed')::boolean,false) and cash_code<>'1090' then 'confirmed' else 'needs_reconciliation' end where id=r->'transaction'->>'id';
      good := good+1; res := res||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('row',n,'result',case when dry then 'ready' else 'saved' end,'id',case when not dry then r->'transaction'->>'id' end)));
      if dry then raise exception 'dry' using errcode='ZZ001'; end if;
    exception when sqlstate 'ZZ001' then null; when others then bad := bad+1; res := res||jsonb_build_array(jsonb_build_object('row',n,'result','rejected','reason',sqlerrm)); end;
  end loop;
  if not dry then perform business_os.log(actor,'import','transactions',null,jsonb_build_object('source',src,'saved',good,'rejected',bad)); end if;
  return jsonb_build_object('saved_to_database',not dry,'accepted',good,'not_accepted',bad,'rows',res,'note',case when dry then 'Check only: nothing was saved.' else 'Imported entries stay marked for checking until confirmed with review_transaction.' end); end $$;

insert into business_os.policies(key,value) values
 ('quotation_template','{"intro":"Thank you for inviting us to quote for your bathroom. This price covers the work and materials listed below.","terms":["Work starts after the first payment is received.","The 3D design is included once the project is confirmed.","Extra work is priced and agreed in writing before it starts.","Material brands and models are confirmed with you before purchase."]}'),
 ('document_numbers','{"quotation":"LX","receipt":"LX","warranty":"LX"}'),
 ('expense_categories','["Tiles","Tile fixing materials","Waterproofing","Plumbing materials","Electrical materials","Bathware","Glass","Vanity and countertop","Sand and cement","Tools","Transport","Fuel","Meals","Contractor payment","Marketing","Office"]'),
 ('auto_case_study_drafts','true') on conflict (key) do nothing;

select business_os.patch_function('business_os.t_record_transaction(jsonb,text)','document_id',array[$q$'person_id','splits'],actor)$q$],array[$q$'person_id','splits','document_id'],actor)$q$]);
select business_os.patch_function('business_os.t_review_transaction(jsonb,text)','document_id',array['person_id=coalesce(a->>''person_id'',person_id),'],array['person_id=coalesce(a->>''person_id'',person_id),document_id=coalesce(a->>''document_id'',document_id),']);
select business_os.patch_function('business_os.t_save_purchase(jsonb,text)','document_id',array[$q$'transaction_id','notes'],actor)$q$],array[$q$'transaction_id','notes','document_id'],actor)$q$]);
select business_os.patch_function('business_os.t_save_project(jsonb,text)','''manager''',array[$q$'target_date','private_terms'$q$],array[$q$'target_date','manager','private_terms'$q$]);
select business_os.patch_function('business_os.t_save_warranty(jsonb,text)','manufacturer',array[$q$'terms','status'],actor)$q$],array[$q$'terms','status','provider','manufacturer','document_id'],actor)$q$]);
select business_os.patch_function('public.bos_media(text,jsonb,text)','alt_text',array[$q$'kind','caption','public_caption'$q$,$q$perform business_os.assert_public_safe(m.project_id,a->>'public_caption')$q$,$q$perform business_os.assert_public_safe(m.project_id,m.public_caption)$q$],
  array[$q$'kind','alt_text','caption','public_caption'$q$,$q$perform business_os.assert_public_safe(m.project_id,a->>'public_caption'); perform business_os.assert_public_safe(m.project_id,a->>'alt_text')$q$,$q$perform business_os.assert_public_safe(m.project_id,m.public_caption); perform business_os.assert_public_safe(m.project_id,m.alt_text)$q$]);
-- On the website a render is always labelled 3D design, never a finished room.
select business_os.patch_function('business_os.publish_media_row(business_os.media,jsonb,text)','render',array['bathroom_label,width,height,variants)','m.public_caption,m.kind,m.stage,','m.width,m.height,p_paths)','variants=excluded.variants'],
  array['bathroom_label,width,height,variants,alt_text)','m.public_caption,case m.kind when ''render'' then ''layout'' when ''handover'' then ''finished'' else m.kind end,case when m.kind=''render'' then ''3D design'' else m.stage end,','m.width,m.height,p_paths,m.alt_text)','variants=excluded.variants,alt_text=excluded.alt_text']);
select business_os.patch_function('business_os.t_search_records(jsonb,text)','supplier_quotes',array['''stock_items'','],array['''stock_items'',''supplier_quotes'',']);
select business_os.patch_function('public.bos_call(text,jsonb,text)','save_supplier_quote',array['''save_supplier'',','''record_account_balance'','],array['''save_supplier'',''save_supplier_quote'',','''record_account_balance'',''change_allocation'',''import_transactions'',']);
do $$ declare d text := pg_get_functiondef('business_os.t_save_person(jsonb,text)'::regprocedure); begin if d not like '%daily_allowance%' then perform business_os.patch_function('business_os.t_save_person(jsonb,text)','daily_allowance',array['''daily_rate'','],array['''daily_rate'',''daily_allowance'',']); end if;
  d := pg_get_functiondef('business_os.case_study_follow()'::regprocedure); if d not like '%auto_case_study_drafts%' then execute regexp_replace(d,'begin','begin'||chr(10)||'  if business_os.policy(''auto_case_study_drafts'')=''false''::jsonb then return null; end if;'); end if; end $$;

select business_os.patch_function('public.lx_business(text,jsonb)','supplier_quotes',array['"suppliers":"procurement",','"save_supplier":"procurement",','''quotation'',to_jsonb(q)-''rate_snapshot'',','if p_op=''upload_link'' then','''purpose'',''photo''','  if p_op=''cash'' and money'],
 array['"suppliers":"procurement","supplier_quotes":"procurement",','"save_supplier":"procurement","save_supplier_quote":"procurement","change_allocation":"settings","import_transactions":"settings",','''template'',business_os.policy(''quotation_template''),''numbers'',business_os.policy(''document_numbers''),''quotation'',to_jsonb(q)-''rate_snapshot'',','if p_op=''upload_link'' then
    if a->>''purpose''=''document'' then if not ''documents''=any(mods) or nullif(a->>''title'','''') is null then perform business_os.fail(''Give the document a title.''); end if;
      perform public.bos_media(''check'',jsonb_build_object(''project_id'',pid,''customer_id'',a->>''customer_id''),who); tok := translate(encode(extensions.gen_random_bytes(32),''base64''),''+/='',''-_'');
      perform public.bos_media(''new_ticket'',jsonb_build_object(''token_hash'',encode(sha256(convert_to(tok,''utf8'')),''hex''),''defaults'',jsonb_strip_nulls(jsonb_build_object(''project_id'',pid,''customer_id'',a->>''customer_id'',''kind'',coalesce(a->>''kind'',''other''),''title'',a->>''title'')),''purpose'',''document''),who); return jsonb_build_object(''path'',''/upload#''||tok); end if;','''purpose'',''photo''',
 '  if p_op=''files'' then -- paths for the file service, which makes ten-minute links
    return jsonb_build_object(''files'',(select coalesce(jsonb_agg(z),''[]'') from (select m.id,case when (a->>''small'')::boolean then m.derivatives->>''small'' else coalesce(m.derivatives->>''large'',m.original_path) end path,null url from business_os.media m where ''sites''=any(mods) and m.id in (select jsonb_array_elements_text(a->''ids'')) union all select d.id,d.storage_path,d.drive_url from business_os.documents d where ''documents''=any(mods) and d.id in (select jsonb_array_elements_text(a->''ids''))) z)); end if;
  if p_op=''paper'' then
    if a->>''kind''=''receipt'' and money then return (select jsonb_build_object(''today'',today,''company'',business_os.policy(''company''),''numbers'',business_os.policy(''document_numbers''),''transaction'',jsonb_build_object(''id'',t.id,''kind'',t.kind,''occurred_on'',t.occurred_on,''amount'',t.inflow,''counterparty'',t.counterparty,''payment_method'',t.payment_method,''payment_stage'',t.payment_stage),''project'',(select name from business_os.projects where id=t.project_id),''customer'',(select c.name from business_os.projects p join business_os.customers c on c.id=p.customer_id where p.id=t.project_id),''money'',case when t.project_id is not null then business_os.project_money(t.project_id)-''recorded_cost''-''recorded_cost_since'' end) from business_os.transactions t where t.id=a->>''id'' and t.voided_at is null and t.kind in (''client_receipt'',''site_visit_receipt'') and t.inflow>0); end if;
    if a->>''kind''=''warranty'' and ''documents''=any(mods) then return (select jsonb_build_object(''today'',today,''company'',business_os.policy(''company''),''numbers'',business_os.policy(''document_numbers''),''project'',jsonb_build_object(''id'',p.id,''name'',p.name,''location'',p.location,''handover_date'',p.details->>''handover_date''),''customer'',(select name from business_os.customers where id=p.customer_id),''bathrooms'',(select coalesce(jsonb_agg(label order by number,id),''[]'') from business_os.bathrooms where project_id=p.id and status=''active''),''warranties'',(select coalesce(jsonb_agg(jsonb_build_object(''id'',w.id,''cover'',w.cover,''period_label'',w.period_label,''starts_on'',w.starts_on,''ends_on'',w.ends_on,''terms'',w.terms,''provider'',w.provider,''manufacturer'',w.manufacturer) order by w.provider,w.id),''[]'') from business_os.warranties w where w.project_id=p.id and w.status in (''active'',''claimed'')),''tests'',(select coalesce(jsonb_agg(jsonb_build_object(''type'',test_type,''completed_on'',completed_on,''by'',responsible_person) order by completed_on),''[]'') from business_os.inspections where project_id=p.id and status=''passed'')) from business_os.projects p where p.id=a->>''id''); end if; end if;
  if p_op=''cash'' and money']);
revoke all on function public.lx_business(text,jsonb) from public,anon; grant execute on function public.lx_business(text,jsonb) to authenticated;
