-- Operations behind the ChatGPT integration. The integration can only reach
-- public.bos_call / public.bos_oauth / public.bos_media, all service_role-only.

create or replace function business_os.next_id(p_prefix text) returns text language plpgsql set search_path='' as $$
declare v bigint; begin
  insert into business_os.counters(prefix,n) values (p_prefix,1) on conflict (prefix) do update set n=business_os.counters.n+1 returning n into v;
  return p_prefix||'-'||lpad(v::text, case when p_prefix='TX' then 4 else 3 end, '0');
end $$;

create or replace function business_os.fail(p text) returns void language plpgsql set search_path='' as $$ begin raise exception '%', p using errcode='P0001'; end $$;

create or replace function business_os.log(p_actor text,p_action text,p_entity text,p_id text,p_details jsonb) returns void language sql set search_path='' as $$
  insert into business_os.audit_log(actor,action,entity,entity_id,details) values (p_actor,p_action,p_entity,p_id,coalesce(p_details,'{}')) $$;

create or replace function business_os.policy(p_key text) returns jsonb language sql stable set search_path='' as $$ select value from business_os.policies where key=p_key $$;

-- Create (no id) or partially update (id given) one row. Only whitelisted
-- columns are written; '' clears a value; the before/after pair is audited.
create or replace function business_os.save(p_table text,p_prefix text,a jsonb,p_cols text[],p_actor text) returns jsonb language plpgsql set search_path='' as $$
declare v_id text := nullif(a->>'id',''); c jsonb := '{}'; k text; before jsonb; after jsonb; cols text;
begin
  foreach k in array p_cols loop
    if a ? k and a->k <> 'null'::jsonb then c := c || jsonb_build_object(k, case when a->k = '""'::jsonb then 'null'::jsonb else a->k end); end if;
  end loop;
  if v_id is null then
    v_id := business_os.next_id(p_prefix);
    c := c || jsonb_build_object('id',v_id);
    select string_agg(format('%I',key),',') into cols from jsonb_object_keys(c) key;
    execute format('insert into business_os.%I (%s) select %s from jsonb_populate_record(null::business_os.%I,$1) returning to_jsonb(%I.*)',p_table,cols,cols,p_table,p_table) into after using c;
    perform business_os.log(p_actor,'create',p_table,v_id,jsonb_build_object('after',after));
  else
    execute format('select to_jsonb(t) from business_os.%I t where id=$1 for update',p_table) into before using v_id;
    if before is null then perform business_os.fail(format('No %s record with id %s.',p_table,v_id)); end if;
    if c ? 'details' then c := c || jsonb_build_object('details',coalesce(before->'details','{}')||(c->'details')); end if;
    if c <> '{}'::jsonb then
      select string_agg(format('%I=r.%I',key,key),',') into cols from jsonb_object_keys(c) key;
      execute format('update business_os.%I t set %s, updated_at=now() from jsonb_populate_record(null::business_os.%I,$1) r where t.id=$2 returning to_jsonb(t.*)',p_table,cols,p_table) into after using c,v_id;
      perform business_os.log(p_actor,'update',p_table,v_id,jsonb_build_object('before',before,'after',after));
    else after := before; end if;
  end if;
  return after;
end $$;

create or replace function business_os.project_or_fail(p_id text) returns business_os.projects language plpgsql stable set search_path='' as $$
declare r business_os.projects; begin
  select * into r from business_os.projects where id=p_id;
  if r.id is null then perform business_os.fail(format('No project with id %s. Use search_records to find the project id.',coalesce(p_id,'(missing)'))); end if;
  return r; end $$;

create or replace function business_os.bathroom_for(p_project text,p_label text,p_actor text) returns text language plpgsql set search_path='' as $$
declare v text; begin
  if nullif(trim(p_label),'') is null then return null; end if;
  select id into v from business_os.bathrooms where project_id=p_project and lower(label)=lower(trim(p_label));
  if v is null then v := business_os.save('bathrooms','BTH',jsonb_build_object('project_id',p_project,'label',trim(p_label)),array['project_id','label'],p_actor)->>'id'; end if;
  return v; end $$;

-- Publication guard: contact details, client names and (for site records) money.
create or replace function business_os.assert_public_safe(p_project text,p_text text,p_allow_money boolean default false) returns void language plpgsql stable set search_path='' as $$
declare t text; terms text[]; begin
  if coalesce(p_text,'')='' then return; end if;
  if p_text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then perform business_os.fail('Not published: the public text contains an email address.'); end if;
  if p_text ~ '(\+94|\m0)[\s-]?[1-9]\d[\s-]?\d{3}[\s-]?\d{4}' then perform business_os.fail('Not published: the public text contains a phone number.'); end if;
  if not p_allow_money and p_text ~* '\m(lkr|rs\.?|rupees)\s*[\d,]+|[\d,]+\s*(lkr|rupees)\M' then perform business_os.fail('Not published: the public text contains a money amount.'); end if;
  select p.private_terms || case when length(coalesce(c.name,''))>3 then array[c.name] else '{}'::text[] end into terms
    from business_os.projects p left join business_os.customers c on c.id=p.customer_id where p.id=p_project;
  foreach t in array coalesce(terms,'{}') loop
    if length(t)>2 and position(lower(t) in lower(p_text))>0 then perform business_os.fail('Not published: the public text names the client or a private property detail. Reword it and try again.'); end if;
  end loop;
end $$;

create or replace function business_os.require_approval(a jsonb) returns void language plpgsql set search_path='' as $$ begin
  if coalesce((a->>'founder_approved')::boolean,false) is not true then perform business_os.fail('This changes the public website. Show the founder exactly what will be published, then call again with founder_approved=true once they agree.'); end if; end $$;

create or replace function business_os.public_id(p_project text) returns uuid language plpgsql stable set search_path='' as $$
declare v uuid; begin select public_project_id into v from business_os.projects where id=p_project;
  if v is null then perform business_os.fail('This project has no website page yet. Create one with update_website_project first.'); end if; return v; end $$;

create or replace function business_os.site_url(p_public uuid) returns text language sql stable set search_path='' as $$ select 'https://luxehome.lk/projects/'||slug from public.lx_projects where id=p_public $$;

-- ── CRM ───────────────────────────────────────────────────────────────────
create or replace function business_os.t_save_customer(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; dup jsonb; begin
  if a->>'id' is null then
    if nullif(trim(a->>'name'),'') is null then perform business_os.fail('A customer name is required.'); end if;
    if not coalesce((a->>'confirm_not_duplicate')::boolean,false) then
      select jsonb_agg(jsonb_build_object('id',id,'name',name,'location',location)) into dup from business_os.customers
        where lower(name)=lower(trim(a->>'name')) or (nullif(a->>'phone','') is not null and right(regexp_replace(phone,'\D','','g'),9)=right(regexp_replace(a->>'phone','\D','','g'),9));
      if dup is not null then return jsonb_build_object('saved',false,'possible_duplicates',dup,'message','A similar customer exists. Update it by id, or repeat with confirm_not_duplicate=true.'); end if;
    end if;
    a := jsonb_build_object('stage','inquiry')||jsonb_strip_nulls(a);
  end if;
  r := business_os.save('customers','C',a,array['name','location','phone','email','source','stage','next_action','followup_date','details'],actor);
  return jsonb_build_object('customer',r); end $$;

create or replace function business_os.t_record_interaction(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; begin
  a := jsonb_build_object('occurred_on',(now() at time zone 'Asia/Colombo')::date)||jsonb_strip_nulls(a);
  r := business_os.save('interactions','INT',a,array['customer_id','project_id','kind','occurred_on','summary','website_enquiry_id','details'],actor);
  if a->>'kind'='site_visit' and a->>'customer_id' is not null and a->>'id' is null then
    update business_os.customers set stage='site_visit_completed',updated_at=now() where id=a->>'customer_id' and stage in ('inquiry','qualified','site_visit'); end if;
  return jsonb_build_object('interaction',r); end $$;

create or replace function business_os.t_record_measurement(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; begin
  a := jsonb_strip_nulls(a);
  if a->>'project_id' is not null and a ? 'bathroom' then perform business_os.project_or_fail(a->>'project_id'); a := a||jsonb_build_object('bathroom_id',business_os.bathroom_for(a->>'project_id',a->>'bathroom',actor)); end if;
  if a->>'id' is null then a := jsonb_build_object('measured_on',(now() at time zone 'Asia/Colombo')::date)||a; end if;
  r := business_os.save('measurements','M',a,array['project_id','customer_id','bathroom_id','measured_on','item','length','width','height','unit','confirmed','notes'],actor);
  return jsonb_build_object('measurement',r); end $$;

-- ── Projects ──────────────────────────────────────────────────────────────
create or replace function business_os.t_save_project(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; dup jsonb; b text; begin
  a := jsonb_strip_nulls(a);
  if a->>'id' is null then
    if nullif(trim(a->>'name'),'') is null then perform business_os.fail('A project name is required.'); end if;
    if not coalesce((a->>'confirm_not_duplicate')::boolean,false) then
      select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',status)) into dup from business_os.projects where lower(name)=lower(trim(a->>'name'));
      if dup is not null then return jsonb_build_object('saved',false,'possible_duplicates',dup,'message','A project with this name exists. Update it by id, or repeat with confirm_not_duplicate=true.'); end if;
    end if;
    a := jsonb_build_object('status','active')||a;
  end if;
  r := business_os.save('projects','P',a,array['customer_id','name','location','scope','status','stage','contract_value','start_date','target_date','private_terms','details'],actor);
  for b in select jsonb_array_elements_text(coalesce(a->'bathrooms','[]')) loop perform business_os.bathroom_for(r->>'id',b,actor); end loop;
  return jsonb_build_object('project',r,'bathrooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label) order by label),'[]') from business_os.bathrooms where project_id=r->>'id')); end $$;

create or replace function business_os.t_record_daily_update(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; p business_os.projects; same jsonb; begin
  a := jsonb_strip_nulls(a);
  if a->>'id' is null then
    p := business_os.project_or_fail(a->>'project_id');
    a := jsonb_build_object('visit_date',(now() at time zone 'Asia/Colombo')::date,'qa_status','not_reported','stage','Construction')||a;
    if (a->>'visit_date')::date > (now() at time zone 'Asia/Colombo')::date then perform business_os.fail('A daily update cannot be dated in the future.'); end if;
    if a ? 'bathroom' then a := a||jsonb_build_object('bathroom_id',business_os.bathroom_for(p.id,a->>'bathroom',actor)); end if;
    select jsonb_agg(jsonb_build_object('id',id,'stage',stage,'note',private_note)) into same from business_os.project_daily_updates where project_id=p.id and visit_date=(a->>'visit_date')::date;
  end if;
  r := business_os.save('project_daily_updates','DU',a,array['project_id','bathroom_id','visit_date','stage','private_note','public_summary','personnel','challenge','solution','next_step'],actor);
  if a->>'id' is not null and r->>'publication_status'='published' and a ? 'public_summary' then update business_os.project_daily_updates set publication_status='ready' where id=r->>'id'; end if;
  return jsonb_build_object('update',r,'other_updates_same_day',coalesce(same,'[]'),'website','Not published. Use publish_to_website after the founder approves the public_summary.'); end $$;

create or replace function business_os.t_save_inspection(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; was business_os.inspections; begin
  a := jsonb_strip_nulls(a);
  if a->>'id' is null then
    perform business_os.project_or_fail(a->>'project_id');
    if a ? 'bathroom' then a := a||jsonb_build_object('bathroom_id',business_os.bathroom_for(a->>'project_id',a->>'bathroom',actor)); end if;
  else select * into was from business_os.inspections where id=a->>'id'; end if;
  if a->>'status' in ('passed','failed') and (coalesce(a->>'result_summary',was.result_summary) is null or coalesce(a->>'completed_on',was.completed_on::text) is null or coalesce(a->>'responsible_person',was.responsible_person) is null) then
    perform business_os.fail('A passed or failed result needs completed_on, result_summary and responsible_person. If the test has only started, use status in_progress.'); end if;
  if a->>'status'='passed' and was.status in ('failed','corrective_action_required') then perform business_os.fail('A failed test cannot be edited to passed. Record the retest as a new inspection with retest_of set to this id.'); end if;
  r := business_os.save('inspections','QA',a,array['project_id','bathroom_id','test_type','status','started_on','completed_on','method','measured_values','duration_label','acceptance_criteria','result_summary','responsible_person','defects','corrective_action','retest_of','approved_by','approved_on','public_summary','notes'],actor);
  -- Never leave a contradicted result on the website.
  if was.publication_status='published' then
    if r->>'status' is distinct from was.status then delete from public.lx_project_tests where source_ref=r->>'id'; end if;
    update business_os.inspections set publication_status='outdated' where id=r->>'id'; r := r||'{"publication_status":"outdated"}';
  end if;
  return jsonb_build_object('inspection',r)||case when was.publication_status='published' then jsonb_build_object('website', case when r->>'status' is distinct from was.status then 'The old public entry was withdrawn because the status changed. Publish again after approval.' else 'The website still shows the earlier wording. Publish again after approval.' end) else '{}'::jsonb end; end $$;

create or replace function business_os.t_save_warranty(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$ begin
  if a->>'id' is null then perform business_os.project_or_fail(a->>'project_id'); end if;
  if (a->>'status')='active' and coalesce(a->>'starts_on',(select starts_on::text from business_os.warranties where id=a->>'id')) is null then perform business_os.fail('An active warranty needs starts_on (the documented handover date).'); end if;
  return jsonb_build_object('warranty',business_os.save('warranties','W',a,array['project_id','cover','period_label','starts_on','ends_on','terms','status'],actor)); end $$;

create or replace function business_os.t_save_task(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$ begin
  if a->>'id' is null and nullif(a->>'title','') is null then perform business_os.fail('A task title is required.'); end if;
  if a->>'id' is null then a := jsonb_build_object('status','open','department','administration','details','{}'::jsonb)||jsonb_strip_nulls(a); end if;
  return jsonb_build_object('task',business_os.save('work_items','T',a,array['title','department','customer_id','project_id','status','priority','owner','due_date','details'],actor)); end $$;

create or replace function business_os.t_save_person(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; asg jsonb; begin
  r := business_os.save('people','PER',a,array['name','relationship','role','phone','daily_rate','monthly_salary','active','notes'],actor);
  if a->>'assign_project_id' is not null then
    perform business_os.project_or_fail(a->>'assign_project_id');
    asg := business_os.save('assignments','ASG',jsonb_strip_nulls(jsonb_build_object('id',(select id from business_os.assignments where person_id=r->>'id' and project_id=a->>'assign_project_id' and status='active' limit 1),'person_id',r->>'id','project_id',a->>'assign_project_id','role',coalesce(a->>'role',r->>'role'),'contract_value',a->'contract_value')),array['person_id','project_id','role','contract_value'],actor); end if;
  return jsonb_build_object('person',r,'assignment',asg); end $$;

-- ── Finance ───────────────────────────────────────────────────────────────
create or replace function business_os.t_record_transaction(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare v_amt numeric; v_kind text := a->>'kind'; v_date date; v_start date := (business_os.policy('start_date')#>>'{}')::date; v_hist boolean := coalesce((a->>'historical')::boolean,false);
  p business_os.projects; r jsonb; dup jsonb; v_in boolean; o business_os.obligations; split jsonb; i int; names text[] := array['project','operational','savings']; left_amt numeric; part numeric; begin
  a := jsonb_strip_nulls(a); v_amt := (a->>'amount')::numeric; v_date := coalesce((a->>'occurred_on')::date,(now() at time zone 'Asia/Colombo')::date);
  if v_amt is null or v_amt<=0 then perform business_os.fail('amount must be greater than zero.'); end if;
  if v_kind is null or v_kind not in ('client_receipt','site_visit_receipt','other_receipt','payment','advance','wage','salary','refund_received','refund_paid','loan_received','loan_repayment','owner_withdrawal','transfer') then perform business_os.fail('Unknown transaction kind.'); end if;
  if v_date > (now() at time zone 'Asia/Colombo')::date then perform business_os.fail('Only money that has actually moved can be recorded. Use save_obligation for amounts due later.'); end if;
  if v_date < v_start and not v_hist then perform business_os.fail(format('Transaction tracking starts on %s. Set historical=true to keep this as opening context; it is excluded from cash totals.',v_start)); end if;
  if v_kind='client_receipt' and a->>'project_id' is null then perform business_os.fail('A client receipt needs a project_id so the 80/10/10 plan can be applied. Use site_visit_receipt for a site visit fee.'); end if;
  if v_kind='transfer' and (a->>'from_account' is null or a->>'to_account' is null) then perform business_os.fail('A transfer needs from_account and to_account.'); end if;
  if a->>'project_id' is not null then p := business_os.project_or_fail(a->>'project_id'); end if;
  v_in := v_kind in ('client_receipt','site_visit_receipt','other_receipt','refund_received','loan_received');
  if not coalesce((a->>'confirm_not_duplicate')::boolean,false) then
    select jsonb_agg(jsonb_build_object('id',id,'date',date_label,'counterparty',counterparty,'category',category,'inflow',inflow,'outflow',outflow)) into dup from business_os.transactions
      where voided_at is null and occurred_on=v_date and (inflow=v_amt or outflow=v_amt or (v_kind='transfer' and amount=v_amt)) and lower(coalesce(counterparty,''))=lower(coalesce(a->>'counterparty',''));
    if dup is not null then return jsonb_build_object('saved',false,'possible_duplicates',dup,'message','The same amount, date and counterparty is already recorded. Repeat with confirm_not_duplicate=true only if this is a separate payment.'); end if;
  end if;
  if a->>'obligation_id' is not null then
    select * into o from business_os.obligations where id=a->>'obligation_id' for update;
    if o.id is null then perform business_os.fail('No such payable or receivable.'); end if;
    if (o.kind='receivable')<>v_in then perform business_os.fail('Direction mismatch: a receivable is settled by a receipt, a payable by a payment.'); end if;
    if o.settled+v_amt>o.amount then perform business_os.fail(format('This would over-settle %s: only %s is outstanding.',o.id,o.amount-o.settled)); end if;
  end if;
  r := business_os.save('transactions','TX',(a-'id')||jsonb_build_object('date_label',v_date,'occurred_on',v_date,'kind',v_kind,'project',p.name,'amount',v_amt,
      'inflow',case when v_kind<>'transfer' and v_in then v_amt else 0 end,'outflow',case when v_kind<>'transfer' and not v_in then v_amt else 0 end,'historical',v_hist,'source','chatgpt','created_by',actor),
    array['date_label','occurred_on','kind','project','project_id','counterparty','category','account','inflow','outflow','amount','payment_method','payment_stage','from_account','to_account','obligation_id','corrects_id','notes','historical','source','created_by'],actor);
  if o.id is not null then update business_os.obligations set settled=settled+v_amt,status=case when settled+v_amt=amount then 'settled' else status end,updated_at=now() where id=o.id; end if;
  if not v_hist and v_kind in ('client_receipt','site_visit_receipt') then
    split := case when v_kind='client_receipt' then business_os.policy('allocation') else jsonb_build_array(0,business_os.policy('site_visit_allocation')->'operational',0) end;
    left_amt := v_amt;
    for i in 0..2 loop
      part := case when i=2 then left_amt else round(v_amt*(split->>i)::numeric/100,2) end; left_amt := left_amt-part;
      if (split->>i)::numeric>0 then insert into business_os.allocations(id,transaction_id,account,percent,planned_amount) values (business_os.next_id('AL'),r->>'id',names[i+1],(split->>i)::numeric,part); end if;
    end loop;
  end if;
  return jsonb_build_object('transaction',r,'planned_allocation',(select jsonb_agg(jsonb_build_object('id',id,'account',account,'percent',percent,'planned',planned_amount,'transferred',transferred_amount)) from business_os.allocations where transaction_id=r->>'id'),
    'obligation',(select to_jsonb(x) from business_os.obligations x where id=o.id)); end $$;

create or replace function business_os.t_correct_transaction(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare t business_os.transactions; n jsonb; begin
  select * into t from business_os.transactions where id=a->>'id' for update;
  if t.id is null then perform business_os.fail('No transaction with that id.'); end if;
  if t.voided_at is not null then perform business_os.fail('This transaction was already corrected.'); end if;
  if nullif(a->>'reason','') is null then perform business_os.fail('A reason is required for a correction.'); end if;
  if exists (select 1 from business_os.allocations where transaction_id=t.id and transferred_amount>0) then perform business_os.fail('Part of this receipt was already transferred between accounts. Record a compensating transfer first.'); end if;
  update business_os.transactions set voided_at=now(),void_reason=a->>'reason' where id=t.id;
  update business_os.allocations set voided=true,updated_at=now() where transaction_id=t.id;
  if t.obligation_id is not null then update business_os.obligations set settled=greatest(0,settled-greatest(t.inflow,t.outflow)),status='open',updated_at=now() where id=t.obligation_id; end if;
  perform business_os.log(actor,'void','transactions',t.id,jsonb_build_object('reason',a->>'reason','before',to_jsonb(t)));
  if a->'replacement' is not null and a->'replacement'<>'null'::jsonb then n := business_os.t_record_transaction((a->'replacement')||jsonb_build_object('corrects_id',t.id,'confirm_not_duplicate',true),actor); end if;
  return jsonb_build_object('voided',t.id,'original_retained',true,'replacement',n); end $$;

create or replace function business_os.t_record_allocation_transfer(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare al business_os.allocations; amt numeric := (a->>'amount')::numeric; begin
  select * into al from business_os.allocations where id=a->>'allocation_id' and not voided for update;
  if al.id is null then perform business_os.fail('No open allocation with that id.'); end if;
  amt := coalesce(amt,al.planned_amount-al.transferred_amount);
  if amt<=0 or al.transferred_amount+amt>al.planned_amount then perform business_os.fail(format('Only %s of this allocation is still to be transferred.',al.planned_amount-al.transferred_amount)); end if;
  update business_os.allocations set transferred_amount=transferred_amount+amt,transferred_on=coalesce((a->>'transferred_on')::date,(now() at time zone 'Asia/Colombo')::date),notes=coalesce(a->>'notes',notes),updated_at=now() where id=al.id returning * into al;
  perform business_os.log(actor,'transfer','allocations',al.id,to_jsonb(al)||jsonb_build_object('moved',amt));
  return jsonb_build_object('allocation',to_jsonb(al)); end $$;

create or replace function business_os.t_save_obligation(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$ begin
  if a ? 'settled' then perform business_os.fail('Settle an obligation by recording the payment with record_transaction and obligation_id.'); end if;
  return jsonb_build_object('obligation',business_os.save('obligations','OB',a,array['kind','counterparty','project_id','description','amount','due_date','opening','verified','notes','status'],actor)); end $$;

create or replace function business_os.t_save_purchase(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb; o jsonb; begin
  a := jsonb_strip_nulls(a);
  r := business_os.save('purchases','PUR',a,array['project_id','supplier','item','quantity','unit','amount','status','on_credit','needed_by','ordered_on','delivered_on','transaction_id','notes'],actor);
  if (r->>'on_credit')::boolean and r->>'obligation_id' is null and r->>'status' in ('ordered','delivered') then
    if r->>'amount' is null or r->>'supplier' is null then perform business_os.fail('A credit purchase needs a supplier and an amount.'); end if;
    o := business_os.save('obligations','OB',jsonb_build_object('kind','payable','counterparty',r->>'supplier','project_id',r->'project_id','description','Credit purchase: '||(r->>'item'),'amount',r->'amount'),array['kind','counterparty','project_id','description','amount'],actor);
    update business_os.purchases set obligation_id=o->>'id' where id=r->>'id'; r := r||jsonb_build_object('obligation_id',o->>'id');
  end if;
  return jsonb_build_object('purchase',r,'payable',o); end $$;

create or replace function business_os.t_save_quotation(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare q business_os.quotations; c numeric; pr numeric; d numeric; net numeric; com numeric; m numeric; rate numeric := (business_os.policy('commission')#>>'{}')::numeric; floor_m numeric := (business_os.policy('minimum_margin')#>>'{}')::numeric; st jsonb; sched jsonb; r jsonb; items jsonb; v_id text := a->>'id'; begin
  a := jsonb_strip_nulls(a);
  if v_id is not null then
    select * into q from business_os.quotations where id=v_id for update;
    if q.id is null then perform business_os.fail('No quotation with that id.'); end if;
    if q.status<>'draft' then -- issued quotations are immutable: revise instead
      update business_os.quotations set status='superseded',updated_at=now() where id=q.id;
      a := (to_jsonb(q)-'id'-'created_at'-'updated_at'-'sent_on'-'decided_on'-'decision_note')||(a-'id')||jsonb_build_object('revision',q.revision+1,'revision_of',q.id,'status','draft'); v_id := null;
    end if;
  end if;
  items := coalesce(a->'items',to_jsonb(q.items)); d := coalesce((a->>'discount_lkr')::numeric,q.discount_lkr,0);
  if items is null or jsonb_array_length(items)=0 then perform business_os.fail('Add at least one item with quantity, unit_cost and unit_price.'); end if;
  if exists (select 1 from jsonb_array_elements(items) i where coalesce((i->>'quantity')::numeric,0)<=0 or coalesce((i->>'unit_cost')::numeric,-1)<0 or coalesce((i->>'unit_price')::numeric,-1)<0) then perform business_os.fail('Every item needs quantity > 0, unit_cost and unit_price.'); end if;
  select sum((i->>'quantity')::numeric*(i->>'unit_cost')::numeric),sum((i->>'quantity')::numeric*(i->>'unit_price')::numeric) into c,pr from jsonb_array_elements(items) i;
  net := pr-d; if net<=0 then perform business_os.fail('The discount is larger than the price.'); end if;
  com := round(net*rate,2); m := round((net-com-c)/net,4);
  if coalesce(a->>'work_type',q.work_type,'bathroom')='bathroom' then
    st := business_os.policy('bathroom_payment_stages');
    select jsonb_agg(jsonb_build_object('stage',n,'percent',st->(o-1)::int,'amount',round(net*(st->>(o-1)::int)::numeric/100,2)) order by o) into sched from unnest(array['Initial payment','Waterproofing','Tiling','Bathware','Final payment']) with ordinality x(n,o);
  else sched := jsonb_build_array(jsonb_build_object('stage','Initial payment','percent',(business_os.policy('standalone_initial')#>>'{}')::numeric*100,'amount',round(net*(business_os.policy('standalone_initial')#>>'{}')::numeric,2)),jsonb_build_object('stage','Balance','amount',net-round(net*(business_os.policy('standalone_initial')#>>'{}')::numeric,2))); end if;
  r := business_os.save('quotations','Q',(a-'id')||jsonb_build_object('items',items,'discount_lkr',d,'cost_total',c,'price_total',pr,'net_price',net,'commission_lkr',com,'net_margin',m,'payment_schedule',sched)||case when v_id is null then '{}'::jsonb else jsonb_build_object('id',v_id) end,
    array['customer_id','project_id','revision','revision_of','work_type','title','items','exclusions','cost_total','price_total','discount_lkr','net_price','commission_lkr','net_margin','payment_schedule','status','valid_until','notes']::text[],actor);
  return jsonb_build_object('quotation',r,'margin_ok',m>=floor_m,'minimum_margin',floor_m); end $$;

create or replace function business_os.t_decide_quotation(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare q business_os.quotations; s text := a->>'status'; floor_m numeric := (business_os.policy('minimum_margin')#>>'{}')::numeric; begin
  select * into q from business_os.quotations where id=a->>'id' for update;
  if q.id is null then perform business_os.fail('No quotation with that id.'); end if;
  if not ((q.status='draft' and s='sent') or (q.status='sent' and s in ('approved','rejected'))) then perform business_os.fail(format('A %s quotation cannot move to %s.',q.status,s)); end if;
  if s='sent' and q.net_margin<floor_m and nullif(a->>'below_margin_reason','') is null then perform business_os.fail(format('Net margin is %s%%, below the %s%% policy. The founder must give below_margin_reason to send it.',round(q.net_margin*100,2),floor_m*100)); end if;
  update business_os.quotations set status=s,sent_on=case when s='sent' then coalesce((a->>'date')::date,(now() at time zone 'Asia/Colombo')::date) else sent_on end,decided_on=case when s<>'sent' then coalesce((a->>'date')::date,(now() at time zone 'Asia/Colombo')::date) end,
    decision_note=coalesce(a->>'note',a->>'below_margin_reason',decision_note),updated_at=now() where id=q.id returning * into q;
  if s in ('sent','approved') and q.customer_id is not null then update business_os.customers set stage=case s when 'sent' then 'quotation_sent' else 'won' end,updated_at=now() where id=q.customer_id; end if;
  perform business_os.log(actor,'quotation_'||s,'quotations',q.id,a);
  return jsonb_build_object('quotation',to_jsonb(q)); end $$;

-- ── Website ───────────────────────────────────────────────────────────────
create or replace function business_os.t_update_website_project(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare p business_os.projects := business_os.project_or_fail(a->>'project_id'); w public.lx_projects; before jsonb; c jsonb := '{}'; k text; cols text; begin
  a := jsonb_strip_nulls(a);
  select * into w from public.lx_projects where id=p.public_project_id for update;
  if w.id is null or w.published then perform business_os.require_approval(a); end if;
  foreach k in array array['title','location','story','client_requirements','area_label','dimensions_label','duration_label','completed_label','estimate_label','project_status','scope_items','exclusions','challenges','warranty_items','layout','seo_description'] loop
    if a ? k then c := c||jsonb_build_object(k,case when a->k='""'::jsonb then 'null'::jsonb else a->k end); end if; end loop;
  perform business_os.assert_public_safe(p.id,(c-'estimate_label')::text,true);
  if w.id is null then
    if nullif(a->>'slug','') is null or a->>'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or not c ? 'title' then perform business_os.fail('A new page needs a title and a lowercase-hyphenated slug.'); end if;
    c := c||jsonb_build_object('slug',a->>'slug','published',false,'project_status',coalesce(c->>'project_status','in_progress'));
    select string_agg(format('%I',key),',') into cols from jsonb_object_keys(c) key;
    execute format('insert into public.lx_projects (%s) select %s from jsonb_populate_record(null::public.lx_projects,$1) returning *',cols,cols) into w using c;
    update business_os.projects set public_project_id=w.id,updated_at=now() where id=p.id;
  elsif c<>'{}'::jsonb then
    before := to_jsonb(w);
    select string_agg(format('%I=r.%I',key,key),',') into cols from jsonb_object_keys(c) key;
    execute format('update public.lx_projects t set %s from jsonb_populate_record(null::public.lx_projects,$1) r where t.id=$2 returning t.*',cols) into w using c,w.id;
  end if;
  perform business_os.log(actor,'website_update','projects',p.id,jsonb_build_object('before',before,'changes',c));
  return jsonb_build_object('project_id',p.id,'url',business_os.site_url(w.id),'published',w.published,'slug',w.slug); end $$;

create or replace function business_os.publish_media_row(m business_os.media,p_paths jsonb,actor text) returns uuid language plpgsql set search_path='' as $$
declare v_pub uuid := business_os.public_id(m.project_id); g uuid; u text; pre text := case when m.kind='before' then 'before_image_url' else 'after_image_url' end; begin
  u := p_paths->>'large';
  insert into public.lx_project_gallery(project_id,image_url,sort_order,source_ref,caption,kind,stage,taken_on,bathroom_label,width,height,variants)
    values (v_pub,u,m.sort_order,m.id,m.public_caption,m.kind,m.stage,m.taken_on,(select label from business_os.bathrooms where id=m.bathroom_id),m.width,m.height,p_paths)
    on conflict (source_ref) do update set image_url=excluded.image_url,sort_order=excluded.sort_order,caption=excluded.caption,kind=excluded.kind,stage=excluded.stage,taken_on=excluded.taken_on,bathroom_label=excluded.bathroom_label,width=excluded.width,height=excluded.height,variants=excluded.variants returning id into g;
  if m.is_cover then execute format('update public.lx_projects set %I=$1 where id=$2',pre) using u,v_pub; end if;
  if m.update_id is not null then update public.lx_project_journey j set image_urls=(select coalesce(array_agg(x.image_url order by x.sort_order),'{}') from public.lx_project_gallery x join business_os.media mm on mm.id=x.source_ref where mm.update_id=m.update_id) where j.source_ref=m.update_id; end if;
  update business_os.media set publication_status='published',public_gallery_id=g,public_paths=p_paths,updated_at=now() where id=m.id;
  perform business_os.log(actor,'publish','media',m.id,p_paths); return g; end $$;

create or replace function business_os.t_publish_to_website(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare v_kind text := a->>'item'; v_id text := a->>'id'; u business_os.project_daily_updates; q business_os.inspections; p business_os.projects; pub uuid; e uuid; note text; begin
  perform business_os.require_approval(a);
  if v_kind='daily_update' then
    select * into u from business_os.project_daily_updates where id=v_id for update; if u.id is null then perform business_os.fail('No daily update with that id.'); end if;
    note := coalesce(nullif(a->>'public_summary',''),u.public_summary); if note is null then perform business_os.fail('Add a public_summary first; the private note is never published.'); end if;
    pub := business_os.public_id(u.project_id); perform business_os.assert_public_safe(u.project_id,concat_ws(' ',note,u.stage,a->>'public_challenge',a->>'public_solution'));
    if u.stage ~* 'flood|pressure|test' and note ~* '\m(passed|successful(ly)?|no leak)' and not exists (select 1 from business_os.inspections i where i.project_id=u.project_id and i.status='passed' and i.completed_on<=u.visit_date+30) then perform business_os.fail('The text says a test passed, but no passed inspection is recorded for this project.'); end if;
    insert into public.lx_project_journey(project_id,stage,date_label,note,issue,fix,sort_order,image_urls,source_ref,entry_date,bathroom_label)
      values (pub,u.stage,to_char(u.visit_date,'FMDD FMMonth YYYY'),note,a->>'public_challenge',a->>'public_solution',1000+(u.visit_date-date '2026-01-01'),coalesce((select array_agg(g.image_url order by g.sort_order) from public.lx_project_gallery g join business_os.media m on m.id=g.source_ref where m.update_id=u.id),'{}'),u.id,u.visit_date,(select label from business_os.bathrooms where id=u.bathroom_id))
      on conflict (source_ref) do update set stage=excluded.stage,note=excluded.note,issue=excluded.issue,fix=excluded.fix,date_label=excluded.date_label,entry_date=excluded.entry_date,sort_order=excluded.sort_order,image_urls=excluded.image_urls,bathroom_label=excluded.bathroom_label returning id into e;
    update business_os.project_daily_updates set public_summary=note,publication_status='published',public_entry_id=e,updated_at=now() where id=u.id;
  elsif v_kind='inspection' then
    select * into q from business_os.inspections where id=v_id for update; if q.id is null then perform business_os.fail('No inspection with that id.'); end if;
    pub := business_os.public_id(q.project_id); note := coalesce(nullif(a->>'public_summary',''),q.public_summary);
    perform business_os.assert_public_safe(q.project_id,concat_ws(' ',note,q.method,q.acceptance_criteria,q.measured_values::text));
    if q.status in ('pending','in_progress') and note ~* '\m(passed|successful|no leak)' then perform business_os.fail('This test has no confirmed result, so the text cannot say it passed.'); end if;
    insert into public.lx_project_tests(project_id,source_ref,test_type,status,bathroom_label,started_on,completed_on,method,measured_label,duration_label,acceptance_criteria,summary,sort_order)
      values (pub,q.id,q.test_type,q.status,(select label from business_os.bathrooms where id=q.bathroom_id),q.started_on,q.completed_on,q.method,(select string_agg(concat_ws(' ',(x->>'label')||':',x->>'value',x->>'unit'),' · ') from jsonb_array_elements(q.measured_values) x),q.duration_label,q.acceptance_criteria,note,coalesce(q.started_on,q.completed_on,current_date)-date '2026-01-01')
      on conflict (source_ref) do update set test_type=excluded.test_type,status=excluded.status,bathroom_label=excluded.bathroom_label,started_on=excluded.started_on,completed_on=excluded.completed_on,method=excluded.method,measured_label=excluded.measured_label,duration_label=excluded.duration_label,acceptance_criteria=excluded.acceptance_criteria,summary=excluded.summary,updated_at=now() returning id into e;
    update business_os.inspections set public_summary=note,publication_status='published',public_test_id=e,updated_at=now() where id=q.id;
  elsif v_kind='project' then
    p := business_os.project_or_fail(v_id); pub := business_os.public_id(p.id); e := pub;
    perform business_os.assert_public_safe(p.id,(select concat_ws(' ',title,story,client_requirements) from public.lx_projects where id=pub),true);
    update public.lx_projects set published=true where id=pub;
  else perform business_os.fail('item must be project, daily_update, inspection or photo.'); end if;
  perform business_os.log(actor,'publish',v_kind,v_id,jsonb_build_object('entry',e));
  return jsonb_build_object('published',true,'item',v_kind,'id',v_id,'entry_id',e,'url',business_os.site_url(pub),'project_page_live',(select published from public.lx_projects where id=pub),'next','Call verify_publication to confirm it on the live website.'); end $$;

create or replace function business_os.t_unpublish_from_website(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare v_kind text := a->>'item'; v_id text := a->>'id'; pub uuid; n int; paths jsonb; m business_os.media; url text; begin
  if v_kind='project' then pub := business_os.public_id(v_id); update public.lx_projects set published=false where id=pub;
    select coalesce(jsonb_agg(x.value),'[]') into paths from business_os.media mm, jsonb_each_text(mm.public_paths) x where mm.project_id=v_id;
    update business_os.media set publication_status='private',public_paths='{}',public_gallery_id=null where project_id=v_id and publication_status='published';
    delete from public.lx_project_gallery g using business_os.media mm where g.source_ref=mm.id and mm.project_id=v_id;
  elsif v_kind='daily_update' then delete from public.lx_project_journey where source_ref=v_id returning project_id into pub; update business_os.project_daily_updates set publication_status='private',public_entry_id=null where id=v_id;
  elsif v_kind='inspection' then delete from public.lx_project_tests where source_ref=v_id returning project_id into pub; update business_os.inspections set publication_status='private',public_test_id=null where id=v_id;
  elsif v_kind='photo' then
    select * into m from business_os.media where id=v_id for update; if m.id is null then perform business_os.fail('No photo with that id.'); end if;
    select coalesce(jsonb_agg(x.value),'[]') into paths from jsonb_each_text(m.public_paths) x;
    delete from public.lx_project_gallery where source_ref=v_id returning project_id into pub;
    update public.lx_projects set after_image_url=null where id=pub and after_image_url=m.public_paths->>'large';
    update public.lx_projects set before_image_url=null where id=pub and before_image_url=m.public_paths->>'large';
    update public.lx_project_journey set image_urls=array_remove(image_urls,m.public_paths->>'large') where source_ref=m.update_id;
    update business_os.media set publication_status='private',public_gallery_id=null,public_paths='{}',updated_at=now() where id=v_id;
  else perform business_os.fail('item must be project, daily_update, inspection or photo.'); end if;
  perform business_os.log(actor,'unpublish',v_kind,v_id,jsonb_build_object('reason',a->>'reason'));
  return jsonb_build_object('unpublished',true,'item',v_kind,'id',v_id,'was_public',pub is not null,'url',business_os.site_url(pub),'delete_public_files',coalesce(paths,'[]')); end $$;

-- ── Reading ───────────────────────────────────────────────────────────────
create or replace function business_os.t_get_project(a jsonb,actor text) returns jsonb language plpgsql stable set search_path='' as $$
declare p business_os.projects := business_os.project_or_fail(a->>'project_id'); r jsonb; t text; begin
  r := jsonb_build_object('project',to_jsonb(p),'customer',(select to_jsonb(c) from business_os.customers c where id=p.customer_id),
    'website',(select jsonb_build_object('url','https://luxehome.lk/projects/'||w.slug,'published',w.published,'title',w.title,'status',w.project_status,'photos',(select count(*) from public.lx_project_gallery where project_id=w.id),'timeline_entries',(select count(*) from public.lx_project_journey where project_id=w.id),'tests',(select count(*) from public.lx_project_tests where project_id=w.id)) from public.lx_projects w where id=p.public_project_id),
    'money',(select jsonb_build_object('contract_value',p.contract_value,'received_since_start',coalesce(sum(inflow) filter (where not historical and kind ~* 'client.receipt|^receipt$'),0),'received_before_start',coalesce(sum(inflow) filter (where historical),0),'spent_since_start',coalesce(sum(outflow) filter (where not historical and kind !~* 'loan'),0)) from business_os.transactions where project_id=p.id and voided_at is null));
  foreach t in array array['bathrooms','interactions','measurements','project_daily_updates','inspections','media','documents','quotations','obligations','purchases','assignments','warranties','work_items'] loop
    execute format('select $1||jsonb_build_object(%L,coalesce(jsonb_agg(to_jsonb(x)-''sha256''-''original_path''-''derivatives''-''storage_path'' order by x.id),''[]'')) from business_os.%I x where x.project_id=$2',t,t) into r using r,p.id; end loop;
  return r; end $$;

create or replace function business_os.t_search_records(a jsonb,actor text) returns jsonb language plpgsql stable set search_path='' as $$
declare e text := a->>'record_type'; lim int := least(greatest(coalesce((a->>'limit')::int,20),1),100); r jsonb; q text := '%'||replace(replace(coalesce(a->>'query',''),'%',''),'_','\_')||'%'; w text := ''; begin
  if e='website_enquiries' then select jsonb_agg(to_jsonb(x)) into r from (select id,name,phone,email,location,status,preferred_date,follow_up_on,bathroom_scope,budget_expectation,project_timing,notes,created_at from public.lx_site_inspections i where i::text ilike q order by created_at desc limit lim) x;
  else
    e := case e when 'daily_updates' then 'project_daily_updates' when 'tasks' then 'work_items' else e end;
    if e is null or e not in ('customers','projects','interactions','measurements','project_daily_updates','inspections','media','documents','quotations','transactions','allocations','obligations','purchases','people','assignments','warranties','work_items','policies','source_records','audit_log') then perform business_os.fail('Unknown record_type.'); end if;
    if a->>'project_id' is not null and exists (select 1 from pg_catalog.pg_attribute where attrelid=format('business_os.%I',e)::regclass and attname='project_id') then w := ' and project_id=$3'; end if;
    if a->>'status' is not null and exists (select 1 from pg_catalog.pg_attribute where attrelid=format('business_os.%I',e)::regclass and attname='status') then w := w||' and status=$4'; end if;
    execute format('select jsonb_agg(j) from (select to_jsonb(t)-''sha256''-''original_path''-''derivatives''-''storage_path'' j from business_os.%I t where t::text ilike $1 %s order by %s desc limit $2) z',e,w,case when e='policies' then 'key' else 'id' end) into r using q,lim,a->>'project_id',a->>'status';
  end if;
  return jsonb_build_object('record_type',a->>'record_type','count',coalesce(jsonb_array_length(r),0),'records',coalesce(r,'[]')); end $$;

create or replace function business_os.t_get_finance_report(a jsonb,actor text) returns jsonb language plpgsql stable set search_path='' as $$
declare f date := coalesce((a->>'from')::date,(business_os.policy('start_date')#>>'{}')::date); u date := coalesce((a->>'to')::date,(now() at time zone 'Asia/Colombo')::date); pid text := a->>'project_id'; begin
  return (with t as (select * from business_os.transactions where voided_at is null and not historical and occurred_on between f and u and (pid is null or project_id=pid))
    select jsonb_build_object('currency','LKR','from',f,'to',u,'cash_in',coalesce(sum(inflow),0),'cash_out',coalesce(sum(outflow),0),'net_cash_movement',coalesce(sum(inflow-outflow),0),
      'client_and_site_visit_receipts',coalesce(sum(inflow) filter (where kind in ('client_receipt','site_visit_receipt') or kind ~* '^(client )?receipt$'),0),
      'loans_in',coalesce(sum(inflow) filter (where kind ~* 'loan'),0),
      'by_category',(select jsonb_agg(z) from (select coalesce(category,'Uncategorised') category,sum(inflow) cash_in,sum(outflow) cash_out from t group by 1 order by 3 desc) z),
      'by_project',(select jsonb_agg(z) from (select coalesce(project_id,'not linked') project_id,sum(inflow) cash_in,sum(outflow) cash_out from t group by 1) z),
      'note','Cash movement, not accounting profit. Loans and refunds are included in cash_in but are not revenue. Account balances are unknown until opening balances are confirmed.') from t); end $$;

create or replace function business_os.t_get_dashboard(a jsonb,actor text) returns jsonb language plpgsql stable set search_path='' as $$
declare today date := (now() at time zone 'Asia/Colombo')::date; begin
  return jsonb_build_object('as_of',now(),'today',today,'cash',business_os.t_get_finance_report('{}',actor)-'by_category',
    'allocations',(select jsonb_object_agg(account,j) from (select account,jsonb_build_object('planned',sum(planned_amount),'actually_transferred',sum(transferred_amount),'still_to_transfer',sum(planned_amount-transferred_amount)) j from business_os.allocations where not voided group by account) z),
    'money_owed',(select jsonb_object_agg(kind,j) from (select kind,jsonb_build_object('outstanding',sum(amount-settled),'of_which_unverified',coalesce(sum(amount-settled) filter (where not verified),0),'overdue',coalesce(sum(amount-settled) filter (where due_date<today),0),'count',count(*)) j from business_os.obligations where status='open' group by kind) z),
    'largest_payables',(select jsonb_agg(z) from (select id,counterparty,amount-settled outstanding,due_date,verified from business_os.obligations where status='open' and kind='payable' order by 3 desc limit 10) z),
    'pipeline',(select jsonb_object_agg(stage,n) from (select stage,count(*) n from business_os.customers group by stage) z),'new_website_enquiries',(select count(*) from public.lx_site_inspections where status='new'),
    'active_projects',(select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'stage',p.stage,'contract_value',p.contract_value,'target_date',p.target_date,'last_update',(select max(visit_date) from business_os.project_daily_updates d where d.project_id=p.id),
        'cash_received',(select coalesce(sum(inflow),0) from business_os.transactions t where t.project_id=p.id and voided_at is null and kind ~* 'client.receipt|^receipt$'),'cash_spent_since_start',(select coalesce(sum(outflow),0) from business_os.transactions t where t.project_id=p.id and voided_at is null and not historical),
        'open_tests',(select count(*) from business_os.inspections i where i.project_id=p.id and i.status in ('pending','in_progress','corrective_action_required')))) from business_os.projects p where p.status='active'),
    'tests_needing_attention',(select jsonb_agg(jsonb_build_object('id',id,'project_id',project_id,'test',test_type,'status',status,'started_on',started_on)) from business_os.inspections where status in ('pending','in_progress','failed','corrective_action_required')),
    'next_actions',(select jsonb_agg(z) from (select id,coalesce(title,details->>'action') title,department,project_id,due_date,priority from business_os.work_items where status='open' order by due_date nulls last,priority='high' desc limit 20) z),
    'follow_ups_due',(select jsonb_agg(z) from (select id,name,next_action,followup_date from business_os.customers where followup_date<=today+3 order by followup_date) z),
    'updates_waiting_to_publish',(select count(*) from business_os.project_daily_updates where publication_status<>'published' and public_summary is not null),
    'photos_not_published',(select count(*) from business_os.media where publication_status='private')); end $$;

-- ── Gateways (service_role only) ──────────────────────────────────────────
create or replace function public.bos_call(p_tool text,p_args jsonb,p_actor text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb := coalesce(p_args,'{}'); r jsonb; h text; k text; prev business_os.idempotency_keys;
  creators text[] := array['save_customer','record_interaction','record_measurement','save_project','record_daily_update','save_inspection','save_warranty','save_task','save_person','record_transaction','correct_transaction','record_allocation_transfer','save_obligation','save_purchase','save_quotation'];
  others text[] := array['decide_quotation','update_website_project','publish_to_website','unpublish_from_website','get_project','search_records','get_finance_report','get_dashboard']; begin
  if not (p_tool = any(creators||others)) then perform business_os.fail('Unknown tool.'); end if;
  if nullif(p_actor,'') is null then perform business_os.fail('Missing actor.'); end if;
  if p_tool = any(creators) and coalesce((a->>'confirm_not_duplicate')::boolean,false)=false or a->>'request_id' is not null then
    h := encode(sha256(convert_to(p_tool||(a-'request_id')::text,'utf8')),'hex');
    if a->>'request_id' is not null then k := 'r:'||p_tool||':'||(a->>'request_id'); elsif a->>'id' is null or p_tool='correct_transaction' then k := 'h:'||h; end if;
    if k is not null then
      perform pg_advisory_xact_lock(hashtextextended(k,0));
      select * into prev from business_os.idempotency_keys where key=k and (k like 'r:%' or created_at>now()-interval '24 hours');
      if prev.key is not null then
        if prev.args_hash<>h then perform business_os.fail('This request_id was already used for different details.'); end if;
        return prev.response||jsonb_build_object('duplicate_request',true,'message','This exact request was already saved; nothing was recorded twice.'); end if;
    end if;
  end if;
  execute format('select business_os.%I($1,$2)','t_'||p_tool) into r using a-'request_id',p_actor;
  r := jsonb_build_object('ok',coalesce((r->>'saved')::boolean,true),'recorded_at',now())||r;
  if k is not null and (r->>'ok')::boolean then insert into business_os.idempotency_keys(key,tool,args_hash,response) values (k,p_tool,h,r) on conflict (key) do update set response=excluded.response,args_hash=excluded.args_hash,created_at=now(); end if;
  return r; end $$;

create or replace function public.bos_media(p_op text,a jsonb,p_actor text) returns jsonb language plpgsql security definer set search_path='' as $$
declare m business_os.media; d business_os.documents; r jsonb; pid text := a->>'project_id'; tk business_os.upload_tickets; begin
  if p_op='find' then
    select to_jsonb(x)-'original_path'-'derivatives' into r from business_os.media x where sha256=a->>'sha256'; if r is not null then return jsonb_build_object('photo',r); end if;
    select to_jsonb(x)-'storage_path' into r from business_os.documents x where sha256=a->>'sha256'; return case when r is null then null else jsonb_build_object('document',r) end;
  elsif p_op='check' then
    if pid is not null then perform business_os.project_or_fail(pid); end if;
    if a->>'update_id' is not null and not exists (select 1 from business_os.project_daily_updates where id=a->>'update_id' and project_id=pid) then perform business_os.fail('That daily update does not belong to this project.'); end if;
    if a->>'inspection_id' is not null and not exists (select 1 from business_os.inspections where id=a->>'inspection_id' and project_id=pid) then perform business_os.fail('That inspection does not belong to this project.'); end if;
    if pid is null and a->>'customer_id' is null then perform business_os.fail('Give a project_id (or customer_id) so the file is filed correctly.'); end if; return '{}';
  elsif p_op='add_photo' then
    if a ? 'bathroom' then a := a||jsonb_build_object('bathroom_id',business_os.bathroom_for(pid,a->>'bathroom',p_actor)); end if;
    return business_os.save('media','PH',a-'id',array['project_id','bathroom_id','customer_id','update_id','inspection_id','kind','caption','public_caption','taken_on','stage','sort_order','sha256','original_path','original_name','mime_type','size_bytes','source'],p_actor);
  elsif p_op='processed' then
    update business_os.media set derivatives=coalesce(a->'derivatives',derivatives),width=coalesce((a->>'width')::int,width),height=coalesce((a->>'height')::int,height),processing_status=a->>'status',processing_error=a->>'error',updated_at=now() where id=a->>'id' returning * into m; return to_jsonb(m);
  elsif p_op='get' then select * into m from business_os.media where id=a->>'id'; if m.id is null then perform business_os.fail('No photo with that id.'); end if; return to_jsonb(m);
  elsif p_op='update' then
    a := jsonb_strip_nulls(a); select * into m from business_os.media where id=a->>'id'; if m.id is null then perform business_os.fail('No photo with that id.'); end if;
    if a ? 'bathroom' then a := a||jsonb_build_object('bathroom_id',business_os.bathroom_for(coalesce(pid,m.project_id),a->>'bathroom',p_actor)); end if;
    if m.publication_status='published' then perform business_os.require_approval(a); if pid is not null and pid<>m.project_id then perform business_os.fail('Unpublish the photo before moving it to another project.'); end if; perform business_os.assert_public_safe(m.project_id,a->>'public_caption'); end if;
    if (a->>'is_cover')::boolean then update business_os.media set is_cover=false where project_id=coalesce(pid,m.project_id) and is_cover and (kind='before')=(coalesce(a->>'kind',m.kind)='before'); end if;
    r := business_os.save('media','PH',a,array['project_id','bathroom_id','update_id','inspection_id','kind','caption','public_caption','taken_on','stage','sort_order','is_cover'],p_actor);
    if m.publication_status='published' then select * into m from business_os.media where id=a->>'id'; perform business_os.publish_media_row(m,m.public_paths,p_actor); end if;
    return r-'original_path'-'derivatives'-'sha256';
  elsif p_op='prepare_publish' then
    perform business_os.require_approval(a); select * into m from business_os.media where id=a->>'id'; if m.id is null then perform business_os.fail('No photo with that id.'); end if;
    if m.project_id is null then perform business_os.fail('Link the photo to a project first.'); end if;
    if m.processing_status<>'ready' then perform business_os.fail('The web versions of this photo are not ready, so it cannot be published.'); end if;
    if m.kind='existing' then perform business_os.fail('Existing-condition photos are private site records. Change kind to before if the founder wants to publish it.'); end if;
    perform business_os.assert_public_safe(m.project_id,m.public_caption);
    return to_jsonb(m)||jsonb_build_object('slug',(select slug from public.lx_projects where id=business_os.public_id(m.project_id)));
  elsif p_op='commit_publish' then select * into m from business_os.media where id=a->>'id' for update;
    return jsonb_build_object('published',true,'item','photo','id',m.id,'entry_id',business_os.publish_media_row(m,a->'paths',p_actor),'url',business_os.site_url(business_os.public_id(m.project_id)),'image_url',a->'paths'->>'large');
  elsif p_op='add_document' then
    select coalesce(max(version),0)+1 into d.version from business_os.documents where coalesce(project_id,'')=coalesce(pid,'') and coalesce(customer_id,'')=coalesce(a->>'customer_id','') and kind=a->>'kind' and title=a->>'title';
    if coalesce(a->>'status','draft')='approved' then update business_os.documents set status='superseded',updated_at=now() where coalesce(project_id,'')=coalesce(pid,'') and coalesce(customer_id,'')=coalesce(a->>'customer_id','') and kind=a->>'kind' and title=a->>'title' and status='approved'; end if;
    return business_os.save('documents','DOC',(a-'id')||jsonb_build_object('version',d.version),array['project_id','customer_id','kind','title','version','status','sha256','storage_path','drive_url','mime_type','size_bytes','notes'],p_actor)-'storage_path'-'sha256';
  elsif p_op='get_document' then select * into d from business_os.documents where id=a->>'id'; if d.id is null then perform business_os.fail('No document with that id.'); end if; perform business_os.log(p_actor,'open','documents',d.id,'{}'); return to_jsonb(d);
  elsif p_op='new_ticket' then insert into business_os.upload_tickets(token_hash,defaults,purpose,expires_at,created_by) values (a->>'token_hash',coalesce(a->'defaults','{}'),coalesce(a->>'purpose','photo'),now()+interval '60 minutes',p_actor); perform business_os.log(p_actor,'create','upload_tickets',left(a->>'token_hash',12),a->'defaults'); return jsonb_build_object('expires_in_minutes',60);
  elsif p_op='use_ticket' then
    update business_os.upload_tickets set uses=uses+(case when (a->>'peek')::boolean then 0 else 1 end) where token_hash=a->>'token_hash' and expires_at>now() and uses<max_uses returning * into tk;
    if tk.token_hash is null then perform business_os.fail('This upload link has expired. Ask ChatGPT for a new one.'); end if;
    return jsonb_build_object('defaults',tk.defaults,'purpose',tk.purpose,'actor',tk.created_by,'project',(select name from business_os.projects where id=tk.defaults->>'project_id'));
  elsif p_op='log_error' then perform business_os.log(p_actor,'error',a->>'tool',null,a); return '{}';
  elsif p_op='public_check' then return (select jsonb_build_object('slug',w.slug,'published',w.published,'entries',jsonb_build_object('timeline',(select coalesce(jsonb_agg(id),'[]') from public.lx_project_journey where project_id=w.id),'photos',(select coalesce(jsonb_agg(image_url),'[]') from public.lx_project_gallery where project_id=w.id),'tests',(select coalesce(jsonb_agg(id),'[]') from public.lx_project_tests where project_id=w.id))) from public.lx_projects w where id=business_os.public_id(pid));
  end if;
  perform business_os.fail('Unknown media operation.'); return null; end $$;

-- OAuth 2.1 grants. Only hashes are stored; codes are single-use; refresh
-- tokens rotate and a replayed one revokes the whole grant.
create or replace function public.bos_oauth(p_op text,a jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare g business_os.oauth_grants; begin
  if p_op='is_owner' then return jsonb_build_object('owner',exists(select 1 from private.lx_admin_emails where lower(email)=lower(a->>'email') and active and role='owner'));
  elsif p_op='issue_code' then
    insert into business_os.oauth_grants(client_id,actor,resource,scope,redirect_uri,code_hash,code_challenge,code_expires_at) values (a->>'client_id',lower(a->>'actor'),a->>'resource',a->>'scope',a->>'redirect_uri',a->>'code_hash',a->>'code_challenge',now()+interval '5 minutes') returning * into g;
    perform business_os.log(g.actor,'connect_approved','oauth_grants',g.id::text,jsonb_build_object('client_id',g.client_id)); return '{}';
  elsif p_op='exchange_code' then
    select * into g from business_os.oauth_grants where code_hash=a->>'code_hash' for update;
    if g.id is null or g.revoked_at is not null then return null; end if;
    if g.code_used_at is not null then update business_os.oauth_grants set revoked_at=now() where id=g.id; return null; end if;
    if g.code_expires_at<now() or g.client_id<>a->>'client_id' or g.redirect_uri<>a->>'redirect_uri' or g.code_challenge<>a->>'challenge' then return null; end if;
    update business_os.oauth_grants set code_used_at=now(),access_hash=a->>'access_hash',access_expires_at=now()+interval '1 hour',refresh_hash=a->>'refresh_hash',refresh_expires_at=now()+interval '90 days' where id=g.id;
    return jsonb_build_object('scope',g.scope,'resource',g.resource);
  elsif p_op='refresh' then
    select * into g from business_os.oauth_grants where refresh_hash=a->>'old_hash' for update;
    if g.id is null then update business_os.oauth_grants set revoked_at=now() where previous_refresh_hash=a->>'old_hash' and revoked_at is null and last_used_at<now()-interval '60 seconds'; return null; end if;
    if g.revoked_at is not null or g.refresh_expires_at<now() or g.client_id<>a->>'client_id' then return null; end if;
    if not (public.bos_oauth('is_owner',jsonb_build_object('email',g.actor))->>'owner')::boolean then return null; end if;
    update business_os.oauth_grants set previous_refresh_hash=refresh_hash,refresh_hash=a->>'refresh_hash',access_hash=a->>'access_hash',access_expires_at=now()+interval '1 hour',refresh_expires_at=now()+interval '90 days',last_used_at=now() where id=g.id;
    return jsonb_build_object('scope',g.scope,'resource',g.resource);
  elsif p_op='verify' then
    update business_os.oauth_grants set last_used_at=now() where access_hash=a->>'access_hash' and access_expires_at>now() and revoked_at is null returning * into g;
    if g.id is null or g.resource<>a->>'resource' or not exists(select 1 from private.lx_admin_emails where lower(email)=g.actor and active and role='owner') then return null; end if;
    return jsonb_build_object('actor',g.actor,'scope',g.scope);
  elsif p_op='revoke' then update business_os.oauth_grants set revoked_at=now() where access_hash=a->>'hash' or refresh_hash=a->>'hash'; return '{}';
  end if; return null; end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_os' or (n.nspname='public' and p.proname in ('bos_call','bos_media','bos_oauth')) loop
    execute 'revoke all on function '||f||' from public, anon, authenticated'; end loop; end $$;
grant execute on function public.bos_call(text,jsonb,text), public.bos_media(text,jsonb,text), public.bos_oauth(text,jsonb) to service_role;
notify pgrst, 'reload schema';
