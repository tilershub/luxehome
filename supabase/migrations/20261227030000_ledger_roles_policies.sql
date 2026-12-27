-- Business OS v2, part 1: double-entry ledger, real account balances, policy
-- versions and staff roles. Additive: existing registers keep working and the
-- ledger is posted from them by triggers, so ChatGPT and the app cannot differ.

create table if not exists business_os.accounts (
  code text primary key, name text not null unique, type text not null check (type in ('asset','liability','equity','income','expense')),
  grp text not null, is_cash boolean not null default false, opening_balance numeric(14,2), opening_source text, opening_set_at timestamptz);
comment on column business_os.accounts.opening_balance is 'Balance at the start date. Null means unknown, never zero.';
insert into business_os.accounts(code,name,type,grp,is_cash) select c,n,t,g,g='cash' from (values
 ('1000','Cash wallet','asset','cash'),('1010','Bank account','asset','cash'),('1020','Project account','asset','cash'),('1030','Operational account','asset','cash'),('1040','Savings account','asset','cash'),
 ('1090','Account not confirmed','asset','cash'),('1100','Customers owe us','asset','receivable'),('1200','Advances to staff and contractors','asset','advance'),('1210','Petty cash held by others','asset','advance'),
 ('2000','Suppliers and other bills','liability','payable'),('2100','Wages owed','liability','payable'),('2200','Loans and finance','liability','loan'),
 ('3000','Opening balances','equity','equity'),('3100','Taken out by the owner','equity','equity'),
 ('4000','Project income','income','income'),('4100','Site visit fees','income','income'),('4900','Other income','income','income'),
 ('5000','Materials','expense','direct'),('5100','Site labour','expense','direct'),('5200','Contractors','expense','direct'),('5300','Site transport and fuel','expense','direct'),('5400','Site expenses','expense','direct'),('5900','Project costs to check','expense','direct'),
 ('6000','Staff salaries','expense','overhead'),('6100','Founder salary','expense','overhead'),('6200','Transport and fuel','expense','overhead'),('6300','Vehicle costs','expense','overhead'),('6400','Meals','expense','overhead'),
 ('6500','Marketing','expense','overhead'),('6600','Office and other','expense','overhead'),('6700','Interest and bank charges','expense','finance'),('6900','Costs to check','expense','overhead')) v(c,n,t,g)
on conflict (code) do nothing;

create table if not exists business_os.journal_entries (
  id bigint generated always as identity primary key, entry_date date not null, memo text, source_table text not null, source_id text not null,
  kind text not null default 'normal' check (kind in ('normal','opening','reversal')), reverses bigint unique references business_os.journal_entries(id), created_by text, created_at timestamptz not null default now());
create index if not exists journal_source on business_os.journal_entries(source_table,source_id);
create index if not exists journal_date on business_os.journal_entries(entry_date);
create table if not exists business_os.journal_lines (
  id bigint generated always as identity primary key, entry_id bigint not null references business_os.journal_entries(id), account_code text not null references business_os.accounts(code),
  debit numeric(14,2) not null default 0 check (debit>=0), credit numeric(14,2) not null default 0 check (credit>=0), project_id text references business_os.projects(id), counterparty text,
  check ((debit=0)<>(credit=0)));
create index if not exists journal_lines_entry on business_os.journal_lines(entry_id);
create index if not exists journal_lines_account on business_os.journal_lines(account_code);
create index if not exists journal_lines_project on business_os.journal_lines(project_id);
create or replace function business_os.journal_balanced() returns trigger language plpgsql set search_path='' as $$
declare d numeric; begin
  select sum(debit)-sum(credit) into d from business_os.journal_lines where entry_id=new.entry_id;
  if d<>0 then raise exception 'Ledger entry % is out of balance by %',new.entry_id,d; end if; return null; end $$;
drop trigger if exists journal_lines_balanced on business_os.journal_lines;
create constraint trigger journal_lines_balanced after insert on business_os.journal_lines deferrable initially deferred for each row execute function business_os.journal_balanced();
create or replace function business_os.journal_append_only() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'Ledger entries are never changed. Post a reversal.'; end $$;
drop trigger if exists journal_entries_keep on business_os.journal_entries;
create trigger journal_entries_keep before update or delete on business_os.journal_entries for each row execute function business_os.journal_append_only();
drop trigger if exists journal_lines_keep on business_os.journal_lines;
create trigger journal_lines_keep before update or delete on business_os.journal_lines for each row execute function business_os.journal_append_only();

create table if not exists business_os.balance_checks (
  id text primary key, account_code text not null references business_os.accounts(code), checked_on date not null, balance numeric(14,2) not null, expected numeric(14,2), difference numeric(14,2), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

alter table business_os.transactions add column if not exists cash_code text references business_os.accounts(code), add column if not exists to_code text references business_os.accounts(code),
  add column if not exists ledger_code text references business_os.accounts(code), add column if not exists splits jsonb, add column if not exists person_id text references business_os.people(id),
  add column if not exists verification text not null default 'confirmed' check (verification in ('confirmed','needs_reconciliation')), add column if not exists updated_at timestamptz not null default now();
create index if not exists transactions_person on business_os.transactions(person_id);
alter table business_os.obligations add column if not exists ledger_code text references business_os.accounts(code), add column if not exists cost_code text references business_os.accounts(code),
  add column if not exists splits jsonb, add column if not exists incurred_on date, add column if not exists person_id text references business_os.people(id);

-- Which real account does this wording mean? Plans and unknowns give null.
create or replace function business_os.cash_account(t text) returns text language sql immutable set search_path='' as $$
  select case when t is null or t ~* 'pending|provisional|unverified|allocation|not applicable' then null when t ~ '^10[0-9]0$' then t
    when t ~* 'saving' then '1040' when t ~* 'operation' then '1030' when t ~* 'project' then '1020' when t ~* 'bank' then '1010' when t ~* 'wallet|cash|petty' then '1000' end $$;
create or replace function business_os.cost_account(cat text,site boolean) returns text language sql immutable set search_path='' as $$
  select case when cat ~* 'interest|bank charge' then '6700' when cat ~* 'market|advert|boost' then '6500' when cat ~* 'transport|fuel|tuk|bus fare|highway|pickme|delivery' and cat !~* 'bike|motorc|vehicle' then case when site then '5300' else '6200' end
    when cat ~* 'bike|motorc|vehicle|garage|spare part|^tip$' then '6300' when cat ~* 'meal|tea|refresh|lunch|food' then case when site then '5400' else '6400' end
    when cat ~* 'rental|cleaning suppl|site suppl|tool' then case when site then '5400' else '6600' end when cat ~* 'contractor|subcontract|plumbing work|glass work' then '5200' when cat ~* 'wage|labour' then '5100' when cat ~* 'salary' then '6000'
    when cat ~* 'material|waterproof|grout|mesh|tile|cement|sand|paint|hardware|bathware|plywood|door|glass|credit purchase|suppl' then '5000' when cat ~* 'office|phone|internet|rent|stationery|software|subscription' then '6600'
    else case when site then '5900' else '6900' end end $$;

create or replace function business_os.post(p_date date,p_memo text,p_table text,p_id text,p_kind text,p_lines jsonb,p_actor text) returns bigint language plpgsql set search_path='' as $$
declare e bigint; begin
  insert into business_os.journal_entries(entry_date,memo,source_table,source_id,kind,created_by) values (p_date,p_memo,p_table,p_id,p_kind,p_actor) returning id into e;
  insert into business_os.journal_lines(entry_id,account_code,debit,credit,project_id,counterparty)
    select e,l->>'c',coalesce((l->>'d')::numeric,0),coalesce((l->>'k')::numeric,0),l->>'p',l->>'w' from jsonb_array_elements(p_lines) l where coalesce((l->>'d')::numeric,0)<>coalesce((l->>'k')::numeric,0);
  return e; end $$;
create or replace function business_os.unpost(p_table text,p_id text,p_actor text) returns void language plpgsql set search_path='' as $$
declare e business_os.journal_entries; n bigint; begin
  for e in select * from business_os.journal_entries j where source_table=p_table and source_id=p_id and kind<>'reversal' and not exists (select 1 from business_os.journal_entries r where r.reverses=j.id) loop
    insert into business_os.journal_entries(entry_date,memo,source_table,source_id,kind,reverses,created_by) values (e.entry_date,'Correction of entry '||e.id,p_table,p_id,'reversal',e.id,p_actor) returning id into n;
    insert into business_os.journal_lines(entry_id,account_code,debit,credit,project_id,counterparty) select n,account_code,credit,debit,project_id,counterparty from business_os.journal_lines where entry_id=e.id;
  end loop; end $$;

create or replace function business_os.balance(p_code text,p_who text default null) returns numeric language sql stable set search_path='' as $$
  select coalesce(sum(debit-credit),0) from business_os.journal_lines where account_code=p_code and (p_who is null or lower(counterparty)=lower(p_who)) $$;

create or replace function business_os.post_transaction(t business_os.transactions) returns void language plpgsql set search_path='' as $$
declare cash text := coalesce(t.cash_code,'1090'); v_in boolean := t.inflow>0; amt numeric := greatest(t.inflow,t.outflow); o business_os.obligations; code text; other jsonb; owed numeric; begin
  if t.historical or t.voided_at is not null then return; end if;
  if t.kind='transfer' then
    if cash<>t.to_code then perform business_os.post(t.occurred_on,'Transfer','transactions',t.id,'normal',jsonb_build_array(jsonb_build_object('c',t.to_code,'d',t.amount),jsonb_build_object('c',cash,'k',t.amount)),t.created_by); end if; return; end if;
  if amt=0 or t.occurred_on is null then return; end if;
  if t.splits is not null then
    if (select sum((s->>'amount')::numeric) from jsonb_array_elements(t.splits) s)<>amt then perform business_os.fail('The parts of this payment do not add up to its amount.'); end if;
    select jsonb_agg(jsonb_build_object('c',s->>'code',case when v_in then 'k' else 'd' end,(s->>'amount')::numeric,'p',t.project_id,'w',coalesce(s->>'counterparty',t.counterparty))) into other from jsonb_array_elements(t.splits) s;
  else
    if t.obligation_id is not null then select * into o from business_os.obligations where id=t.obligation_id; end if;
    code := coalesce(t.ledger_code,case
      when o.kind='payable' then coalesce(o.ledger_code,'2000')
      when o.kind='receivable' then case when exists (select 1 from business_os.journal_entries where source_table='obligations' and source_id=o.id) then '1100' else '4000' end
      when o.kind='commitment' then '5200'
      when t.kind ~* 'loan' then '2200' when t.kind ~* 'site_visit' or (v_in and t.category ~* 'site visit') then '4100'
      when t.kind ~* 'petty cash' then '1210' when t.kind='refund_paid' then '4000' when t.kind='owner_withdrawal' then '3100'
      when v_in and t.kind ~* 'client|^receipt$' then '4000' when v_in and t.kind ~* 'refund' then business_os.cost_account(coalesce(t.category,''),t.project_id is not null) when v_in then '4900'
      when t.kind='wage' then '5100' when t.kind ~* 'contractor' then '5200' when t.kind ~* 'advance' then '1200'
      when t.kind='salary' or t.category ~* 'salary' then case when exists (select 1 from business_os.people where relationship='founder' and (id=t.person_id or lower(name)=lower(t.counterparty))) then '6100' else '6000' end
      else business_os.cost_account(coalesce(t.category,''),t.project_id is not null) end);
    -- A wage first pays off recorded unpaid days; only the rest is a new cost.
    owed := case when t.kind='wage' and code='5100' then least(amt,greatest(0,-business_os.balance('2100',t.counterparty))) else 0 end;
    other := jsonb_build_array(jsonb_build_object('c','2100','d',owed,'w',t.counterparty),jsonb_build_object('c',code,case when v_in then 'k' else 'd' end,amt-owed,'p',t.project_id,'w',t.counterparty));
  end if;
  perform business_os.post(t.occurred_on,coalesce(t.category,t.kind),'transactions',t.id,'normal',other||jsonb_build_array(jsonb_build_object('c',cash,case when v_in then 'd' else 'k' end,amt,'p',t.project_id,'w',t.counterparty)),t.created_by);
end $$;
create or replace function business_os.transaction_prepare() returns trigger language plpgsql set search_path='' as $$ begin
  if new.cash_code is null then new.cash_code := coalesce(business_os.cash_account(case when new.kind='transfer' then new.from_account else new.account end),case when new.historical or (new.inflow=0 and new.outflow=0 and new.kind<>'transfer') then null else '1090' end); end if;
  if new.kind='transfer' then new.to_code := coalesce(new.to_code,business_os.cash_account(new.to_account));
    if new.to_code is null or new.cash_code='1090' then perform business_os.fail('Say which accounts: cash wallet, bank, project, operational or savings.'); end if;
    if new.to_code=new.cash_code then perform business_os.fail('A transfer needs two different accounts.'); end if; end if;
  if new.person_id is null and new.counterparty is not null then select id into new.person_id from business_os.people where lower(name)=lower(trim(new.counterparty)); end if;
  if new.cash_code='1090' then new.verification := 'needs_reconciliation'; end if;
  return new; end $$;
create or replace function business_os.transaction_posted() returns trigger language plpgsql set search_path='' as $$ begin
  if tg_op='UPDATE' then
    if (new.voided_at,new.cash_code,new.to_code,new.ledger_code,new.splits,new.project_id,new.inflow,new.outflow,new.amount,new.occurred_on,new.obligation_id,new.counterparty,new.category,new.kind,new.historical) is not distinct from
       (old.voided_at,old.cash_code,old.to_code,old.ledger_code,old.splits,old.project_id,old.inflow,old.outflow,old.amount,old.occurred_on,old.obligation_id,old.counterparty,old.category,old.kind,old.historical) then return null; end if;
    perform business_os.unpost('transactions',new.id,new.created_by); end if;
  perform business_os.post_transaction(new); return null; end $$;
drop trigger if exists transactions_prepare on business_os.transactions;
create trigger transactions_prepare before insert on business_os.transactions for each row execute function business_os.transaction_prepare();
drop trigger if exists transactions_post on business_os.transactions;
create trigger transactions_post after insert or update on business_os.transactions for each row execute function business_os.transaction_posted();

create or replace function business_os.post_obligation(o business_os.obligations) returns void language plpgsql set search_path='' as $$
declare start date := (business_os.policy('start_date')#>>'{}')::date; d date; side jsonb; lines jsonb; begin
  if o.status='cancelled' or coalesce(o.amount,0)<=0 or o.kind='commitment' or (o.kind='receivable' and o.project_id is not null) then return; end if;
  d := case when o.opening then start else coalesce(o.incurred_on,(o.created_at at time zone 'Asia/Colombo')::date) end;
  if o.kind='receivable' then lines := jsonb_build_array(jsonb_build_object('c','1100','d',o.amount,'w',o.counterparty),jsonb_build_object('c',case when o.opening then '3000' else '4900' end,'k',o.amount,'w',o.counterparty));
  else
    if o.splits is not null then
      if (select sum((s->>'amount')::numeric) from jsonb_array_elements(o.splits) s)<>o.amount then perform business_os.fail('The parts do not add up to the amount.'); end if;
      select jsonb_agg(jsonb_build_object('c',s->>'code','d',(s->>'amount')::numeric,'p',case when s->>'code'>='4000' then coalesce(s->>'project_id',o.project_id) end,'w',o.counterparty)) into side from jsonb_array_elements(o.splits) s;
    else side := jsonb_build_array(jsonb_build_object('c',case when o.opening then '3000' else coalesce(o.cost_code,business_os.cost_account(coalesce(o.description,''),o.project_id is not null)) end,'d',o.amount,'p',case when not o.opening then o.project_id end,'w',o.counterparty)); end if;
    lines := side||jsonb_build_array(jsonb_build_object('c',coalesce(o.ledger_code,'2000'),'k',o.amount,'w',o.counterparty)); end if;
  perform business_os.post(d,o.description,'obligations',o.id,case when o.opening then 'opening' else 'normal' end,lines,'system'); end $$;
create or replace function business_os.obligation_prepare() returns trigger language plpgsql set search_path='' as $$ begin
  if new.ledger_code is null and new.kind='payable' then new.ledger_code := case when concat_ws(' ',new.description,new.counterparty) ~* 'wage|salary' then '2100' when concat_ws(' ',new.description,new.counterparty) ~* 'loan|instal|finance|lease|borrow' then '2200' else '2000' end; end if;
  if new.person_id is null then select id into new.person_id from business_os.people where lower(name)=lower(trim(new.counterparty)); end if; return new; end $$;
create or replace function business_os.obligation_posted() returns trigger language plpgsql set search_path='' as $$ begin
  if tg_op='UPDATE' then
    if (new.amount,new.status='cancelled',new.kind,new.opening,new.ledger_code,new.cost_code,new.splits,new.project_id,new.incurred_on,new.counterparty) is not distinct from (old.amount,old.status='cancelled',old.kind,old.opening,old.ledger_code,old.cost_code,old.splits,old.project_id,old.incurred_on,old.counterparty) then return null; end if;
    perform business_os.unpost('obligations',new.id,'system'); end if;
  perform business_os.post_obligation(new); return null; end $$;
drop trigger if exists obligations_prepare on business_os.obligations;
create trigger obligations_prepare before insert or update on business_os.obligations for each row execute function business_os.obligation_prepare();
drop trigger if exists obligations_post on business_os.obligations;
create trigger obligations_post after insert or update on business_os.obligations for each row execute function business_os.obligation_posted();

-- A confirmed allocation transfer moves money between real accounts.
create or replace function business_os.allocation_moved() returns trigger language plpgsql set search_path='' as $$
declare src text; dst text := case new.account when 'project' then '1020' when 'operational' then '1030' else '1040' end; amt numeric := new.transferred_amount-old.transferred_amount; p text; begin
  if amt<=0 then return null; end if;
  select coalesce(cash_code,'1090'),project_id into src,p from business_os.transactions where id=new.transaction_id;
  if src<>dst then perform business_os.post(coalesce(new.transferred_on,(now() at time zone 'Asia/Colombo')::date),'Allocation moved to '||new.account,'allocations',new.id,'normal',jsonb_build_array(jsonb_build_object('c',dst,'d',amt,'p',p),jsonb_build_object('c',src,'k',amt,'p',p)),'system'); end if;
  return null; end $$;
drop trigger if exists allocations_post on business_os.allocations;
create trigger allocations_post after update of transferred_amount on business_os.allocations for each row execute function business_os.allocation_moved();

-- record_transaction accepts the new fields; its rules are unchanged.
do $$ declare d text := pg_get_functiondef('business_os.t_record_transaction(jsonb,text)'::regprocedure); n text; begin
  if d like '%interest_amount%' then return; end if;
  n := replace(d,'''historical'',''source'',''created_by''],actor);','''historical'',''source'',''created_by'',''ledger_code'',''person_id'',''splits''],actor);');
  n := replace(n,'  r := business_os.save(''transactions'',''TX'',','  if v_kind=''loan_repayment'' and coalesce((a->>''interest_amount'')::numeric,0)>0 then
    if (a->>''interest_amount'')::numeric>=v_amt then perform business_os.fail(''Interest must be less than the whole payment.''); end if;
    a := a||jsonb_build_object(''splits'',jsonb_build_array(jsonb_build_object(''code'',''2200'',''amount'',v_amt-(a->>''interest_amount'')::numeric),jsonb_build_object(''code'',''6700'',''amount'',(a->>''interest_amount'')::numeric))); end if;
  if a->>''expense_account'' is not null then a := a||jsonb_build_object(''ledger_code'',a->>''expense_account''); end if;
  r := business_os.save(''transactions'',''TX'',');
  n := replace(n,'return jsonb_build_object(''transaction'',r,','return jsonb_build_object(''warnings'',case when r->>''cash_code''=''1090'' then jsonb_build_array(''The account is not confirmed. Ask which account the money moved through, then use review_transaction.'') else ''[]''::jsonb end,''account'',(select jsonb_build_object(''name'',c.name,''balance'',case when c.opening_balance is not null then business_os.balance(c.code) end) from business_os.accounts c where code=r->>''cash_code''),''transaction'',r,');
  if (length(n)-length(d))<900 then raise exception 'record_transaction was not extended'; end if;
  execute n; end $$;

create or replace function business_os.t_review_transaction(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare t business_os.transactions; b jsonb; c text; begin
  select * into t from business_os.transactions where id=a->>'id' for update;
  if t.id is null or t.voided_at is not null then perform business_os.fail('No open transaction with that id.'); end if; b := to_jsonb(t);
  if a->>'account' is not null then c := business_os.cash_account(a->>'account'); if c is null or c='1090' then perform business_os.fail('Say which account: cash wallet, bank, project, operational or savings.'); end if;
    if exists (select 1 from business_os.allocations where transaction_id=t.id and transferred_amount>0) then perform business_os.fail('Part of this receipt was already moved, so its account cannot change.'); end if; end if;
  update business_os.transactions set cash_code=coalesce(c,cash_code),account=case when c is not null then (select name from business_os.accounts where code=c) else account end,ledger_code=coalesce(a->>'expense_account',ledger_code),
    category=coalesce(a->>'category',category),counterparty=coalesce(a->>'counterparty',counterparty),person_id=coalesce(a->>'person_id',person_id),notes=concat_ws(E'\n',nullif(notes,''),nullif(a->>'note','')),
    verification=case when coalesce((a->>'confirmed')::boolean,false) and coalesce(c,cash_code)<>'1090' then 'confirmed' else verification end,updated_at=now() where id=t.id returning * into t;
  perform business_os.log(actor,'review','transactions',t.id,jsonb_build_object('before',b,'after',to_jsonb(t)));
  return jsonb_build_object('transaction',to_jsonb(t),'still_to_confirm',t.verification='needs_reconciliation'); end $$;

create or replace function business_os.set_opening(p_code text,p_amount numeric,p_source text,p_actor text) returns void language plpgsql set search_path='' as $$ begin
  perform business_os.unpost('accounts',p_code,p_actor);
  update business_os.accounts set opening_balance=p_amount,opening_source=p_source,opening_set_at=now() where code=p_code;
  if p_amount<>0 then perform business_os.post((business_os.policy('start_date')#>>'{}')::date,'Opening balance','accounts',p_code,'opening',case when p_amount>0 then jsonb_build_array(jsonb_build_object('c',p_code,'d',p_amount),jsonb_build_object('c','3000','k',p_amount)) else jsonb_build_array(jsonb_build_object('c','3000','d',-p_amount),jsonb_build_object('c',p_code,'k',-p_amount)) end,p_actor); end if;
  perform business_os.log(p_actor,'opening_balance','accounts',p_code,jsonb_build_object('amount',p_amount,'source',p_source)); end $$;
create or replace function business_os.t_record_account_balance(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare c business_os.accounts; code_ text := business_os.cash_account(a->>'account'); b numeric := (a->>'balance')::numeric; today date := (now() at time zone 'Asia/Colombo')::date; d date := coalesce((a->>'date')::date,today); start date := (business_os.policy('start_date')#>>'{}')::date; moved numeric; r jsonb; begin
  if code_ is null or code_='1090' then perform business_os.fail('Say which account: cash wallet, bank, project, operational or savings.'); end if;
  if b is null then perform business_os.fail('Give the balance.'); end if; if d>today or d<start then perform business_os.fail(format('The date must be between %s and today.',start)); end if;
  select * into c from business_os.accounts where code=code_ for update;
  select coalesce(sum(l.debit-l.credit),0) into moved from business_os.journal_lines l join business_os.journal_entries e on e.id=l.entry_id where l.account_code=code_ and e.entry_date<=d and e.source_table<>'accounts';
  if coalesce((a->>'is_opening')::boolean,false) then moved := 0; end if;
  if c.opening_balance is null or coalesce((a->>'is_opening')::boolean,false) or coalesce((a->>'replace_opening')::boolean,false) then
    perform business_os.set_opening(code_,b-moved,case when coalesce((a->>'is_opening')::boolean,false) then 'Given by the founder' else format('Worked back from %s counted on %s',b,d) end,actor);
    return jsonb_build_object('account',c.name,'opening_balance',b-moved,'balance_now',business_os.balance(code_),'note','The starting balance is now known, so this account shows a real balance.'); end if;
  r := business_os.save('balance_checks','BC',jsonb_build_object('account_code',code_,'checked_on',d,'balance',b,'expected',c.opening_balance+moved,'difference',b-c.opening_balance-moved,'notes',a->>'notes'),array['account_code','checked_on','balance','expected','difference','notes'],actor);
  return jsonb_build_object('check',r,'matches',b=c.opening_balance+moved,'warnings',case when b=c.opening_balance+moved then '[]'::jsonb else jsonb_build_array(format('The records say %s, so %s is unexplained. Find the missing entry; nothing was changed.',c.opening_balance+moved,b-c.opening_balance-moved)) end); end $$;

-- ── Policies with effective dates ─────────────────────────────────────────
create table if not exists business_os.policy_versions (id bigint generated always as identity primary key, key text not null, value jsonb not null, effective_from date not null, reason text, changed_by text, created_at timestamptz not null default now());
create index if not exists policy_versions_key on business_os.policy_versions(key,effective_from desc,id desc);
insert into business_os.policies(key,value) values ('discount_campaigns','[]'),('tile_wastage_percent','10'),('default_tiling_height_mm','2700'),('waterproofing_share_percent','50'),('quotation_validity_days','30'),('follow_up_days','3'),
  ('company','{"name":"LUXEhome (Pvt) Ltd","brand":"BathSpace"}'),('brands','["BathSpace","LUXEhome"]') on conflict (key) do nothing;
create or replace function business_os.policy(p_key text) returns jsonb language sql stable set search_path='' as $$
  select coalesce((select value from business_os.policy_versions where key=p_key and effective_from<=(now() at time zone 'Asia/Colombo')::date order by effective_from desc,id desc limit 1),(select value from business_os.policies where key=p_key)) $$;
create or replace function business_os.t_save_policy(a jsonb,actor text) returns jsonb language plpgsql set search_path='' as $$
declare k text := a->>'key'; v jsonb := a->'value'; f date := coalesce((a->>'effective_from')::date,(now() at time zone 'Asia/Colombo')::date); n numeric; begin
  if not exists (select 1 from business_os.policies where key=k) then perform business_os.fail('Unknown setting.'); end if;
  if k in ('start_date','currency','interface','living_project_record') then perform business_os.fail('This setting is fixed.'); end if;
  if f<(now() at time zone 'Asia/Colombo')::date then perform business_os.fail('A setting cannot be changed for past dates.'); end if;
  if jsonb_typeof(v)='string' and jsonb_typeof(business_os.policy(k))<>'string' then begin v := (v#>>'{}')::jsonb; exception when others then perform business_os.fail('That value is not in the right form.'); end; end if;
  if jsonb_typeof(v) is distinct from jsonb_typeof(business_os.policy(k)) then perform business_os.fail('That value is not in the right form.'); end if;
  if k in ('allocation','bathroom_payment_stages') and ((select sum(x::numeric) from jsonb_array_elements_text(v) x)<>100 or jsonb_array_length(v)<>jsonb_array_length(business_os.policy(k)) or exists (select 1 from jsonb_array_elements_text(v) x where x::numeric<0)) then perform business_os.fail('The percentages must add up to 100.'); end if;
  if jsonb_typeof(v)='number' then n := (v#>>'{}')::numeric; if n<0 or (k in ('commission','minimum_margin') and n>=0.5) or (k='standalone_initial' and n>1) or (k like '%percent' and n>100) then perform business_os.fail('That number is out of range.'); end if; end if;
  insert into business_os.policy_versions(key,value,effective_from,reason,changed_by) values (k,v,f,a->>'reason',actor);
  perform business_os.log(actor,'policy','policies',k,jsonb_build_object('before',business_os.policy(k),'value',v,'effective_from',f));
  return jsonb_build_object('key',k,'value',v,'effective_from',f,'note','Saved quotations, contracts and past entries keep the values they were made with.'); end $$;

-- ── Staff roles ───────────────────────────────────────────────────────────
alter table private.lx_admin_emails drop constraint if exists lx_admin_emails_role_check;
alter table private.lx_admin_emails add constraint lx_admin_emails_role_check check (role in ('owner','manager','editor','sales','site','accounts'));
create table if not exists business_os.role_permissions (role text not null, module text not null, can_write boolean not null default false, primary key (role,module));
insert into business_os.role_permissions values ('manager','sales',true),('manager','sites',true),('manager','quotes',true),('manager','procurement',true),('manager','people',true),('manager','tasks',true),('manager','documents',true),
  ('sales','sales',true),('sales','tasks',true),('site','sites',true),('site','tasks',true),('accounts','finance',true),('accounts','procurement',true),('accounts','people',true),('accounts','tasks',true) on conflict do nothing;
create or replace function private.lx_role() returns text language sql stable security definer set search_path='' as $$
  select e.role from auth.users u join private.lx_admin_emails e on lower(e.email)=lower(u.email) where u.id=(select auth.uid()) and u.email_confirmed_at is not null and e.active $$;
revoke all on function private.lx_role() from public,anon,authenticated;
-- Website content and enquiries stay with owner, manager and editor only.
create or replace function private.lx_is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and (exists (select 1 from private.lx_admin_users x where x.user_id=(select auth.uid()) and x.active)
    or exists (select 1 from private.lx_admin_emails e join auth.users u on lower(u.email)=e.email where u.id=(select auth.uid()) and e.active and e.role in ('owner','manager','editor'))) $$;
create or replace function public.lx_admin_access() returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and (private.lx_is_admin() or private.lx_role() is not null) $$;
revoke all on function public.lx_admin_access() from public,anon; grant execute on function public.lx_admin_access() to authenticated;
do $$ declare t text; begin foreach t in array array['accounts','journal_entries','journal_lines','balance_checks','policy_versions','role_permissions'] loop execute format('alter table business_os.%I enable row level security',t); execute format('revoke all on business_os.%I from public,anon,authenticated',t); end loop; end $$;
