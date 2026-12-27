-- The founder agreed (27 Dec 2026) that the editor may add site updates and
-- photos without seeing money. "site_updates" is its own narrow permission:
-- pick an active project, add an update, add photos, and see what they added.
-- It does not include "sites", so notes, tasks, tests, sizes, materials,
-- people and contract details stay closed.
insert into business_os.role_permissions values ('editor','site_updates',true) on conflict (role,module) do update set can_write=true;

select business_os.patch_function('public.lx_business(text,jsonb)','site_updates',array[
  $a$  if writes ? p_op then$a$,
  $a$  if p_op='calendar' then return business_os.t_get_calendar(a,who)||jsonb_build_object('today',today); end if;$a$],array[
  $a$  if p_op='home' and mods <@ array['site_updates'] then raise exception 'Your account cannot open this.' using errcode='42501'; end if;
  if 'site_updates'=any(mods) and not 'sites'=any(mods) and p_op in ('sites','site','record_daily_update','upload_link') then
    if p_op='sites' then perform business_os.throttle(who); return jsonb_build_object('today',today,'projects',(select coalesce(jsonb_agg(z),'[]') from (select id,name,status,stage from business_os.projects where status='active' order by id) z)); end if;
    if not exists (select 1 from business_os.projects where id=pid and status='active') then perform business_os.fail('Choose an active project.'); end if;
    if p_op='site' then perform business_os.throttle(who);
      return jsonb_build_object('today',today,'project',(select jsonb_build_object('id',id,'name',name,'status',status,'stage',stage) from business_os.projects where id=pid),
        'bathrooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label) order by id),'[]') from business_os.bathrooms where project_id=pid and status<>'archived'),
        'updates',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'visit_date',u.visit_date,'stage',u.stage,'bathroom_id',u.bathroom_id,'private_note',u.private_note,'next_step',u.next_step,'publication_status',u.publication_status) order by u.visit_date desc,u.id desc),'[]') from business_os.project_daily_updates u where u.project_id=pid and exists (select 1 from business_os.audit_log l where l.entity='project_daily_updates' and l.entity_id=u.id and l.action='create' and l.actor=who))); end if;
    if not exists (select 1 from business_os.role_permissions where role=private.lx_role() and module='site_updates' and can_write) then raise exception 'Your account cannot do this.' using errcode='42501'; end if;
    if p_op='record_daily_update' then
      if a->>'id' is not null then raise exception 'Your account can add updates, not change them.' using errcode='42501'; end if;
      if nullif(trim(a->>'bathroom'),'') is not null and not exists (select 1 from business_os.bathrooms where project_id=pid and lower(label)=lower(trim(a->>'bathroom'))) then perform business_os.fail('That bathroom is not on this project.'); end if;
      select coalesce(jsonb_object_agg(key,value),'{}') into a from jsonb_each(a) where key in ('project_id','visit_date','bathroom','stage','private_note','personnel','challenge','next_step','request_id','confirm_not_duplicate');
      r := public.bos_call(p_op,a,who);
      return jsonb_strip_nulls(jsonb_build_object('ok',r->'ok','recorded_at',r->'recorded_at','duplicate_request',r->'duplicate_request','update',jsonb_build_object('id',r->'update'->'id','project_id',pid,'visit_date',r->'update'->'visit_date','stage',r->'update'->'stage'))); end if;
    a := jsonb_build_object('project_id',pid);
    mods := mods||'sites'::text; -- this one request only: make the private upload link
  end if;
  if writes ? p_op then$a$,
  $a$  if p_op='calendar' then r := business_os.t_get_calendar(a,who);
    -- Each person sees only the kinds of dates their role covers; bills and client payments need finance.
    return jsonb_build_object('today',today,'events',(select coalesce(jsonb_agg(e order by e->>'date',e->>'id'),'[]') from jsonb_array_elements(r->'events') e where ('{"task":"tasks","site_visit":"sales","follow_up":"sales","stage":"sites","warranty":"documents","material":"procurement","payment":"finance","bill":"finance"}'::jsonb->>(e->>'kind'))=any(mods))); end if;$a$]);
