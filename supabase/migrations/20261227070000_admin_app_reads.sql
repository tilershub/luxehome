-- What the new admin screens read: expense categories, the margin floor, and a
-- dashboard for staff that leaves out everything their role may not see.
select business_os.patch_function('public.lx_business(text,jsonb)','expense_categories',array[
  $a$  if p_op='options' then return jsonb_build_object('today',today,$a$,
  $a$'campaigns',business_os.policy('discount_campaigns'))$a$,
  $a$  if p_op='find' then$a$],array[
  $a$  if p_op='options' then return jsonb_build_object('today',today,'categories',case when mods && array['finance','procurement'] then business_os.policy('expense_categories') else '[]'::jsonb end,$a$,
  $a$'campaigns',business_os.policy('discount_campaigns'),'minimum_margin',business_os.policy('minimum_margin'))$a$,
  $a$  if p_op='home' and not own then
    if cardinality(mods)=0 then raise exception 'Your account cannot open this.' using errcode='42501'; end if;
    r := business_os.t_get_dashboard('{}',who);
    return jsonb_strip_nulls(jsonb_build_object('today',r->'today','role',private.lx_role(),
      'next_actions',case when 'tasks'=any(mods) then r->'next_actions' end,
      'operations',case when 'sites'=any(mods) then (r->'operations')-case when money then array[]::text[] else array['next_payments','payments_overdue'] end end,
      'active_projects',case when 'sites'=any(mods) then (select coalesce(jsonb_agg(case when money then p else p-array['contract_value','cash_received','cash_spent_since_start'] end),'[]') from jsonb_array_elements(coalesce(nullif(r->'active_projects','null'),'[]')) p) end,
      'projects',case when 'sites'=any(mods) then (select coalesce(jsonb_agg(case when money then p else p-'revised_contract'-'received'-'recorded_cost'-'estimated_cost' end),'[]') from jsonb_array_elements(coalesce(nullif(r->'projects','null'),'[]')) p) end,
      'sales',case when 'sales'=any(mods) then (r->'sales')-case when money then array[]::text[] else array['expected_from_projects','expected_from_quotations'] end end))
      ||case when money then jsonb_build_object('cash',r->'cash','cash_position',r->'cash_position','month',r->'month','liabilities',r->'liabilities','to_reconcile',r->'to_reconcile') else '{}'::jsonb end; end if;
  if p_op='find' then$a$]);
select business_os.patch_function('business_os.t_get_statement(jsonb,text)','cash_code,to_code',array['project_id,verification,source,created_by'],array['project_id,verification,cash_code,to_code,person_id,document_id,source,created_by']);
