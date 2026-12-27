-- Business OS v2 rules. Run on a scratch database with all migrations; rolls back.
begin;
create function pg_temp.ok(c boolean,m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %',m; end if; raise notice 'ok - %',m; end $$;
create function pg_temp.call(t text,a jsonb) returns jsonb language plpgsql as $$ declare r jsonb; begin execute format('select business_os.t_%s($1,$2)',t) into r using a,'test'; set constraints all immediate; set constraints all deferred; return r; end $$;
create function pg_temp.refuses(t text,a jsonb,m text) returns void language plpgsql as $$ begin begin perform pg_temp.call(t,a); exception when others then raise notice 'ok - % (%)',m,sqlerrm; return; end; raise exception 'FAILED: % (was accepted)',m; end $$;
create function pg_temp.bal(c text) returns numeric language sql as $$ select business_os.balance(c) $$;
do $$ declare r jsonb; c text; p text; b1 text; b2 text; q text; t text; d date := (now() at time zone 'Asia/Colombo')::date; n numeric; begin
 -- customers
 r := pg_temp.call('save_customer','{"name":"Test A","phone":"+94 77 123 4567"}'); c := r->'customer'->>'id';
 r := pg_temp.call('save_customer','{"name":"Someone","phone":"0771234567"}'); perform pg_temp.ok((r->>'saved')='false','same phone in another format is caught');
 perform pg_temp.refuses('save_customer','{"name":"Zed","stage":"banana"}','unknown sales stage refused');
 -- site visit, 100% operational
 r := pg_temp.call('save_site_visit',jsonb_build_object('customer_id',c,'visit_date',d)); t := r->'site_visit'->>'id';
 perform pg_temp.ok((r->'site_visit'->>'fee')::numeric=10000 and r->'site_visit'->>'payment_status'='unpaid','visit fee 10,000 and unpaid');
 perform pg_temp.refuses('save_site_visit',jsonb_build_object('id',t,'payment_status','paid'),'visit cannot be marked paid without a receipt');
 r := pg_temp.call('record_site_visit_payment',jsonb_build_object('site_visit_id',t,'account','bank'));
 perform pg_temp.ok((select sum(planned_amount) from business_os.allocations where transaction_id=r->'transaction'->>'id' and account='operational')=10000 and coalesce((select sum(planned_amount) from business_os.allocations where transaction_id=r->'transaction'->>'id' and account<>'operational'),0)=0,'visit fee is 100% operational');
 perform pg_temp.refuses('record_site_visit_payment',jsonb_build_object('site_visit_id',t),'visit cannot be paid twice');
 perform pg_temp.call('save_site_visit',jsonb_build_object('id',t,'status','completed')); perform pg_temp.ok((select stage from business_os.customers where id=c)='site_visit_completed' and (select count(*) from business_os.work_items where source_key='quote:'||t)=1,'visit moves the customer on and creates one task');
 -- bathrooms
 r := pg_temp.call('save_bathroom',jsonb_build_object('customer_id',c,'length',8,'width',5,'unit','ft','work_kind','renovation','doors_windows','[{"kind":"door","width":2.5,"height":7}]'::jsonb)); b1 := r->'bathroom'->>'id';
 perform pg_temp.ok(round((r->'areas'->>'floor_sqft')::numeric)=40 and abs((r->'areas'->>'wall_tiling_sqft')::numeric-(26*2700/304.8-17.5))<0.1,'areas from feet, door taken off');
 r := pg_temp.call('save_bathroom',jsonb_build_object('customer_id',c,'length',2438.4,'width',1524,'work_kind','new','floor','Ground')); b2 := r->'bathroom'->>'id'; perform pg_temp.ok(round((r->'areas'->>'floor_sqft')::numeric)=40 and r->'bathroom'->>'label'='Bathroom 2','millimetres give the same area; second bathroom is separate');
 r := pg_temp.call('save_bathroom',jsonb_build_object('customer_id',c,'label','L','unit','ft','floor_shapes','[{"length":5,"width":4},{"length":3,"width":2}]'::jsonb,'walls','[5,6,3,2,2,4]'::jsonb)); perform pg_temp.ok(round((r->'areas'->>'floor_sqft')::numeric)=26,'L-shaped floor');
 perform pg_temp.refuses('save_bathroom',jsonb_build_object('id',b1,'area_override','{"area":"waterproofing_sqft","value":90}'::jsonb),'area override needs founder approval');
 r := pg_temp.call('save_bathroom',jsonb_build_object('id',b1,'founder_approved',true,'area_override','{"area":"waterproofing_sqft","value":90,"reason":"measured"}'::jsonb)); perform pg_temp.ok((r->'areas'->>'waterproofing_sqft')::numeric=90,'approved override used');
 -- costing
 r := pg_temp.call('calculate_quotation',jsonb_build_object('extra_items','[{"description":"x","quantity":1,"unit_cost":860000}]'::jsonb)); perform pg_temp.ok(abs((r->>'net_price')::numeric-1000000)<1 and (r->>'margin_ok')::boolean,'cost / 0.86');
 r := pg_temp.call('calculate_quotation',jsonb_build_object('discount_percent',10,'extra_items','[{"description":"x","quantity":1,"unit_cost":860000}]'::jsonb)); perform pg_temp.ok(abs((r->>'price_before_discount')::numeric-1111111.12)<1 and abs((r->>'net_price')::numeric-1000000)<2 and (r->>'net_margin')::numeric>=0.11,'cost / (0.86 x 0.90) with 10% discount');
 r := pg_temp.call('calculate_quotation',jsonb_build_object('selling_price',900000,'extra_items','[{"description":"x","quantity":1,"unit_cost":860000}]'::jsonb)); perform pg_temp.ok(not (r->>'margin_ok')::boolean and jsonb_array_length(r->'warnings')=1,'low price is flagged');
 r := pg_temp.call('calculate_quotation',jsonb_build_object('bathrooms',jsonb_build_array(jsonb_build_object('bathroom_id',b1),jsonb_build_object('bathroom_id',b2,'bathware','concealed'))));
 select (x->>'quantity')::numeric into n from jsonb_array_elements(r->'items') x where x->>'description'='Bathroom 1: Tiles'; perform pg_temp.ok(n=round((r->'areas'->0->>'total_tiling_sqft')::numeric*1.1,2) and (select (x->>'quantity')::numeric from jsonb_array_elements(r->'items') x where x->>'description'='Bathroom 1: Tiling labour')=(r->'areas'->0->>'total_tiling_sqft')::numeric,'10% wastage on tiles, none on labour');
 perform pg_temp.ok((select count(*) from jsonb_array_elements(r->'items') x where x->>'description' like '%Civil%')=2 and exists (select 1 from jsonb_array_elements(r->'items') x where (x->>'unit_cost')::numeric=475000),'two bathrooms priced on their own options');
 perform pg_temp.refuses('calculate_quotation','{"campaign":"December","extra_items":[{"description":"x","quantity":1,"unit_cost":1}]}','a campaign that is not running is refused');
 r := pg_temp.call('create_quotation',jsonb_build_object('customer_id',c,'option_group','G1','calculation',jsonb_build_object('bathrooms',jsonb_build_array(jsonb_build_object('bathroom_id',b1),jsonb_build_object('bathroom_id',b2))))); q := r->'quotation'->>'id'; n := (r->>'net_price')::numeric;
 perform pg_temp.ok((select sum((x->>'amount')::numeric) from jsonb_array_elements(r->'quotation'->'payment_schedule') x)=(r->'quotation'->>'net_price')::numeric,'schedule adds up to the price');
 r := pg_temp.call('create_quotation',jsonb_build_object('customer_id',c,'option_group','G1','option_label','Option 02','calculation','{"selling_price":100,"extra_items":[{"description":"x","quantity":1,"unit_cost":100}]}'::jsonb));
 perform pg_temp.refuses('decide_quotation',jsonb_build_object('id',r->'quotation'->>'id','status','sent'),'below-margin quotation cannot be sent');
 perform pg_temp.refuses('confirm_project',jsonb_build_object('quotation_id',q),'a draft cannot become a project');
 perform pg_temp.call('decide_quotation',jsonb_build_object('id',q,'status','sent'));
 r := pg_temp.call('confirm_project',jsonb_build_object('quotation_id',q)); p := r->'project'->>'id';
 perform pg_temp.ok((r->'project'->>'contract_value')::numeric=n and jsonb_array_length(r->'money'->'milestones')=5 and (r->'progress'->>'total')::int=31,'confirmed project: value, 5 payments, 16+15 stages');
 perform pg_temp.ok((select status from business_os.quotations where option_label='Option 02' and option_group='G1')='rejected' and (select project_id from business_os.bathrooms where id=b1)=p,'other option closed, bathrooms linked');
 perform pg_temp.refuses('confirm_project',jsonb_build_object('quotation_id',q),'not confirmed twice');
 perform pg_temp.refuses('create_quotation',jsonb_build_object('id',q,'calculation','{"extra_items":[{"description":"x","quantity":1,"unit_cost":100}]}'::jsonb),'accepted quotation is locked');
 -- stages
 perform pg_temp.refuses('update_stage',jsonb_build_object('project_id',p,'stage','waterproofing_test','status','completed'),'a test is never just completed');
 perform pg_temp.refuses('update_stage',jsonb_build_object('project_id',p,'stage','waterproofing_test','status','passed'),'passed needs a result');
 r := pg_temp.call('update_stage',jsonb_build_object('project_id',p,'stage','Tiling','status','completed','bathrooms','["Bathroom 1"]'::jsonb)); perform pg_temp.ok((r->>'updated')::int=1 and (r->'progress'->>'done')::int=1,'one bathroom moves on alone');
 -- money: 80/10/10, planned is not actual
 r := pg_temp.call('record_transaction',jsonb_build_object('kind','client_receipt','amount',100000,'project_id',p,'account','bank','payment_stage','Project confirmation')); t := r->'transaction'->>'id';
 perform pg_temp.ok((select array_agg(planned_amount order by planned_amount) from business_os.allocations where transaction_id=t)=array[10000,10000,80000]::numeric[] and pg_temp.bal('1020')=0 and pg_temp.bal('1010')=110000,'80/10/10 planned, nothing moved yet');
 perform pg_temp.call('record_allocation_transfer',jsonb_build_object('allocation_id',(select id from business_os.allocations where transaction_id=t and account='project'),'amount',80000)); perform pg_temp.ok(pg_temp.bal('1020')=80000 and pg_temp.bal('1010')=30000 and pg_temp.bal('4000')=-100000,'a real transfer moves balances, not income');
 perform pg_temp.ok((business_os.project_money(p)->'milestones'->0->>'status')='part_paid','payment counted on the first milestone');
 perform pg_temp.call('record_transaction','{"kind":"transfer","amount":5000,"from_account":"bank","to_account":"wallet"}'); perform pg_temp.ok(pg_temp.bal('1000')=5000 and (select sum(debit-credit) from business_os.journal_lines l join business_os.accounts a on a.code=l.account_code where a.type='income')=-110000,'transfer is not income');
 perform pg_temp.refuses('record_transaction','{"kind":"transfer","amount":123,"from_account":"bank","to_account":"bank"}','transfer to the same account refused');
 -- loans
 perform pg_temp.call('record_transaction','{"kind":"loan_received","amount":50000,"account":"wallet","counterparty":"Lender"}'); perform pg_temp.call('record_transaction','{"kind":"loan_repayment","amount":11000,"interest_amount":1000,"account":"wallet","counterparty":"Lender"}');
 perform pg_temp.ok(pg_temp.bal('2200')=-40000 and pg_temp.bal('6700')=1000 and pg_temp.bal('4900')=0,'loan is a debt, only interest is a cost');
 -- credit purchase
 r := pg_temp.call('save_obligation',jsonb_build_object('kind','payable','counterparty','Hardware','amount',27000,'description','Cement on credit','project_id',p,'opening',false)); perform pg_temp.ok(pg_temp.bal('5000')=27000 and pg_temp.bal('2000')=-27000,'credit purchase is a cost and a debt');
 perform pg_temp.call('record_transaction',jsonb_build_object('kind','payment','amount',27000,'account','wallet','counterparty','Hardware','category','Materials','project_id',p,'obligation_id',r->'obligation'->>'id')); perform pg_temp.ok(pg_temp.bal('5000')=27000 and pg_temp.bal('2000')=0,'paying it does not count the cost twice');
 r := pg_temp.call('save_obligation','{"kind":"payable","counterparty":"Old Co","amount":900,"description":"old bill","opening":true}'); perform pg_temp.ok((select sum(debit-credit) from business_os.journal_lines l join business_os.journal_entries e on e.id=l.entry_id where e.source_id=r->'obligation'->>'id' and account_code='3000')=900,'old debt goes to opening balances, not costs');
 -- people
 perform pg_temp.call('save_person','{"name":"Worker W","relationship":"employee","daily_rate":6000}');
 r := pg_temp.call('record_attendance',jsonb_build_object('project_id',p,'people','[{"name":"worker w"}]'::jsonb)); perform pg_temp.ok((r->'attendance'->0->>'wages_owed_now')::numeric=6000 and pg_temp.bal('5100')=6000,'work day is owed'); r := pg_temp.call('record_attendance',jsonb_build_object('project_id',p,'people','[{"name":"worker w"}]'::jsonb)); perform pg_temp.ok(jsonb_array_length(r->'attendance')=0,'same day not counted twice');
 perform pg_temp.call('record_transaction',jsonb_build_object('kind','wage','amount',8000,'account','wallet','counterparty','Worker W','project_id',p,'confirm_not_duplicate',true)); perform pg_temp.ok(pg_temp.bal('2100')=0 and pg_temp.bal('5100')=8000,'wage clears what was owed first');
 perform pg_temp.call('record_transaction','{"kind":"advance","amount":3000,"account":"wallet","counterparty":"Worker W"}'); r := pg_temp.call('get_person_account','{"name":"Worker W"}'); perform pg_temp.ok((r->>'advances_to_settle')::numeric=3000 and pg_temp.bal('6000')=0,'advance is not salary');
 perform pg_temp.refuses('record_attendance',jsonb_build_object('date',d+1,'people','[{"name":"Worker W"}]'::jsonb),'no attendance for tomorrow');
 -- unknown stays unknown
 perform pg_temp.ok((select opening_balance from business_os.accounts where code='1000') is null,'wallet balance is unknown, not zero'); r := pg_temp.call('record_account_balance','{"account":"wallet","balance":20000}'); perform pg_temp.ok(pg_temp.bal('1000')=20000 and (r->>'balance_now')::numeric=20000,'counted cash sets the starting balance');
 r := pg_temp.call('record_account_balance','{"account":"wallet","balance":19000}'); perform pg_temp.ok(not (r->>'matches')::boolean and pg_temp.bal('1000')=20000,'a later mismatch is reported, not hidden');
 r := pg_temp.call('record_transaction',jsonb_build_object('kind','payment','amount',777,'category','Materials','project_id',p)); t := r->'transaction'->>'id'; perform pg_temp.ok(r->'transaction'->>'verification'='needs_reconciliation' and jsonb_array_length(r->'warnings')=1,'missing account is flagged');
 perform pg_temp.call('review_transaction',jsonb_build_object('id',t,'account','wallet','confirmed',true)); perform pg_temp.ok(pg_temp.bal('1090')=0 and pg_temp.bal('1000')=19223 and (select verification from business_os.transactions where id=t)='confirmed','review moves it to the right account');
 perform pg_temp.call('correct_transaction',jsonb_build_object('id',t,'reason','test')); perform pg_temp.ok(pg_temp.bal('1000')=20000,'cancelled entry is reversed');
 begin update business_os.journal_lines set debit=1 where id=(select min(id) from business_os.journal_lines); raise exception 'FAILED: ledger edited'; exception when others then perform pg_temp.ok(sqlerrm like '%never changed%','ledger cannot be edited'); end;
 begin perform business_os.post(d,'bad','t','t','normal','[{"c":"1000","d":5},{"c":"1010","k":4}]','x'); set constraints all immediate; raise exception 'FAILED: unbalanced'; exception when others then perform pg_temp.ok(sqlerrm like '%out of balance%','unbalanced entry refused'); end; set constraints all deferred;
 perform pg_temp.ok((select sum(debit)=sum(credit) from business_os.journal_lines) and not exists (select 1 from business_os.journal_lines group by entry_id having sum(debit)<>sum(credit)),'every entry balances');
 -- policies
 n := (select net_price from business_os.quotations where id=q); perform pg_temp.call('save_policy','{"key":"site_visit_fee","value":12000}'); perform pg_temp.call('save_cost_rate','{"key":"tiles","rate":999}'); perform pg_temp.ok((business_os.policy('site_visit_fee')#>>'{}')::int=12000 and (select net_price from business_os.quotations where id=q)=n and (select fee from business_os.site_visits limit 1)=10000,'new settings leave old records alone');
 perform pg_temp.refuses('save_policy','{"key":"allocation","value":[80,10,5]}','allocation must be 100%'); perform pg_temp.refuses('save_policy','{"key":"site_visit_fee","value":1,"effective_from":"2026-12-20"}','no backdated settings');
 -- variations, handover, stock
 r := pg_temp.call('save_variation',jsonb_build_object('project_id',p,'description','Extra shelf','amount',5000,'status','approved')); perform pg_temp.ok((r->'money'->>'revised_contract')::numeric=n+5000 and jsonb_array_length(r->'money'->'milestones')=6,'approved variation changes the contract');
 perform pg_temp.call('save_inspection',jsonb_build_object('project_id',p,'test_type','waterproofing_flood','status','in_progress')); perform pg_temp.refuses('hand_over_project',jsonb_build_object('project_id',p,'handover_date',d),'open test blocks handover');
 r := pg_temp.call('hand_over_project',jsonb_build_object('project_id',p,'handover_date',d,'open_tests_reason','test')); perform pg_temp.ok(jsonb_array_length(r->'warranties')=3 and exists (select 1 from jsonb_array_elements(r->'warranties') w where (w->>'ends_on')::date=(d+interval '10 years')::date-1),'warranties start at handover');
 r := pg_temp.call('save_stock_item','{"name":"Grout","unit":"kg"}'); t := r->'item'->>'id'; perform pg_temp.call('record_stock_move',jsonb_build_object('item_id',t,'quantity',5,'reason','received')); perform pg_temp.refuses('record_stock_move',jsonb_build_object('item_id',t,'quantity',6,'reason','used'),'cannot use more than in stock');
end $$;
rollback;
