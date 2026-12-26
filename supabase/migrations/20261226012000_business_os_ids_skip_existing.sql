-- Other approved writers may add rows with their own ids. Skip ids already in use
-- so one clash can never block later saves.
create or replace function business_os.save(p_table text,p_prefix text,a jsonb,p_cols text[],p_actor text) returns jsonb language plpgsql set search_path='' as $$
declare v_id text := nullif(a->>'id',''); c jsonb := '{}'; k text; before jsonb; after jsonb; cols text; taken boolean;
begin
  foreach k in array p_cols loop
    if a ? k and a->k <> 'null'::jsonb then c := c || jsonb_build_object(k, case when a->k = '""'::jsonb then 'null'::jsonb else a->k end); end if;
  end loop;
  if v_id is null then
    loop
      v_id := business_os.next_id(p_prefix);
      execute format('select exists(select 1 from business_os.%I where id=$1)',p_table) into taken using v_id;
      exit when not taken;
    end loop;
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
revoke all on function business_os.save(text,text,jsonb,text[],text) from public, anon, authenticated;
