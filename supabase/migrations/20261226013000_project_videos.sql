-- YouTube videos on project pages. Only links are stored, never video files.
-- Private record first; an approved copy goes to public.lx_project_videos.
create table if not exists business_os.videos (
  id text primary key, project_id text not null references business_os.projects(id), bathroom_id text references business_os.bathrooms(id),
  kind text not null check (kind in ('finished','design','progress','review')),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'), is_short boolean not null default false,
  youtube_title text not null, channel text, title text, thumbnail_url text not null, cover_photo_id text references business_os.media(id), sort_order int not null default 0,
  publication_status text not null default 'private' check (publication_status in ('private','published')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (project_id, youtube_id));
create index if not exists videos_bathroom on business_os.videos(bathroom_id);
create index if not exists videos_cover on business_os.videos(cover_photo_id);
alter table business_os.videos enable row level security;
revoke all on business_os.videos from public, anon, authenticated;

create table if not exists public.lx_project_videos (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.lx_projects(id) on delete cascade, source_ref text unique,
  kind text not null check (kind in ('finished','design','progress','review')),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'), is_short boolean not null default false,
  title text not null, thumbnail_url text not null check (thumbnail_url ~ '^https://i\.ytimg\.com/vi/'), cover_ref text, bathroom_label text, sort_order int not null default 0);
create index if not exists lx_project_videos_project on public.lx_project_videos(project_id);
alter table public.lx_project_videos enable row level security;
revoke all on public.lx_project_videos from anon, authenticated;
grant select on public.lx_project_videos to anon, authenticated;
grant insert, update, delete on public.lx_project_videos to authenticated;
grant all on public.lx_project_videos to service_role;
drop policy if exists "videos public read" on public.lx_project_videos;
create policy "videos public read" on public.lx_project_videos for select to anon, authenticated using (exists (select 1 from public.lx_projects p where p.id=project_id and p.published and p.project_status<>'proposed'));
drop policy if exists "videos cms admin" on public.lx_project_videos;
create policy "videos cms admin" on public.lx_project_videos for all to authenticated using ((select private.lx_is_admin())) with check ((select private.lx_is_admin()));

create or replace function business_os.publish_video_row(v business_os.videos) returns uuid language plpgsql set search_path='' as $$
declare g uuid; begin
  -- The YouTube title is visible in the player, so it is checked as well.
  perform business_os.assert_public_safe(v.project_id,concat_ws(' ',v.title,v.youtube_title),true);
  insert into public.lx_project_videos(project_id,source_ref,kind,youtube_id,is_short,title,thumbnail_url,cover_ref,bathroom_label,sort_order)
    values (business_os.public_id(v.project_id),v.id,v.kind,v.youtube_id,v.is_short,coalesce(v.title,v.youtube_title),v.thumbnail_url,v.cover_photo_id,(select label from business_os.bathrooms where id=v.bathroom_id),v.sort_order)
    on conflict (source_ref) do update set kind=excluded.kind,youtube_id=excluded.youtube_id,is_short=excluded.is_short,title=excluded.title,thumbnail_url=excluded.thumbnail_url,cover_ref=excluded.cover_ref,bathroom_label=excluded.bathroom_label,sort_order=excluded.sort_order returning id into g;
  return g; end $$;

create or replace function public.bos_video(p_op text,a jsonb,p_actor text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v business_os.videos; p business_os.projects; pub uuid; e uuid; known boolean; begin
  if nullif(p_actor,'') is null then perform business_os.fail('Missing actor.'); end if;
  a := jsonb_strip_nulls(coalesce(a,'{}'));
  if p_op='list' then
    return (select coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('public_id',w.id) order by x.id),'[]') from business_os.videos x left join public.lx_project_videos w on w.source_ref=x.id where x.project_id=a->>'project_id');
  end if;
  if a->>'id' is not null then
    select * into v from business_os.videos where id=a->>'id' for update; if v.id is null then perform business_os.fail('No video with that id.'); end if;
  end if;
  if p_op='get' then return to_jsonb(v);
  elsif p_op='save' then
    if v.id is null then
      p := business_os.project_or_fail(a->>'project_id');
      select * into v from business_os.videos where project_id=p.id and youtube_id=a->>'youtube_id' for update;
    elsif a->>'project_id' is not null and a->>'project_id'<>v.project_id then perform business_os.fail('This video belongs to another project. Add it to the right project and remove it from this one.');
    elsif exists (select 1 from business_os.videos where project_id=v.project_id and youtube_id=a->>'youtube_id' and id<>v.id) then perform business_os.fail('That YouTube video is already on this project.'); end if;
    known := v.id is not null;
    if v.publication_status='published' then perform business_os.require_approval(a); end if;
    if not known and a->>'kind' is null then perform business_os.fail('Say what the video shows: finished, design, progress or review.'); end if;
    if a ? 'bathroom' then a := a||jsonb_build_object('bathroom_id',case when a->>'bathroom'='' then '' else business_os.bathroom_for(coalesce(v.project_id,p.id),a->>'bathroom',p_actor) end); end if;
    a := a||jsonb_build_object('project_id',coalesce(v.project_id,p.id),'id',v.id);
    a := business_os.save('videos','VID',a,array['project_id','bathroom_id','kind','youtube_id','is_short','youtube_title','channel','title','thumbnail_url','cover_photo_id','sort_order'],p_actor);
    select * into v from business_os.videos where id=a->>'id';
    -- A design must not be fronted by a real photo, or the reverse.
    if v.cover_photo_id is not null and not exists (select 1 from business_os.media m where m.id=v.cover_photo_id and m.project_id=v.project_id and case v.kind when 'design' then m.kind='layout' when 'progress' then m.kind in ('progress','evidence') else m.kind='finished' end) then
      perform business_os.fail('The cover must be a photo from this project that shows the same thing as the video: a 3D or layout image for a design, a finished photo for a finished bathroom.'); end if;
    if v.publication_status='published' then perform business_os.publish_video_row(v); end if;
    return jsonb_build_object('saved',true,'already_on_project',known,'video',to_jsonb(v));
  elsif p_op='publish' then
    perform business_os.require_approval(a); if v.id is null then perform business_os.fail('Give the video id.'); end if;
    e := business_os.publish_video_row(v); pub := business_os.public_id(v.project_id);
    update business_os.videos set publication_status='published',updated_at=now() where id=v.id;
    perform business_os.log(p_actor,'publish','videos',v.id,jsonb_build_object('entry',e));
    return jsonb_build_object('published',true,'item','video','id',v.id,'entry_id',e,'url',business_os.site_url(pub),'project_page_live',(select published from public.lx_projects where id=pub),'next','Call verify_publication to confirm it on the live website.');
  elsif p_op='unpublish' then
    if v.id is null then perform business_os.fail('Give the video id.'); end if;
    delete from public.lx_project_videos where source_ref=v.id returning project_id into pub;
    update business_os.videos set publication_status='private',updated_at=now() where id=v.id;
    perform business_os.log(p_actor,'unpublish','videos',v.id,jsonb_build_object('reason',a->>'reason'));
    return jsonb_build_object('unpublished',true,'item','video','id',v.id,'was_public',pub is not null,'url',business_os.site_url(pub),'note','The video is still on YouTube.');
  end if;
  perform business_os.fail('Unknown video operation.'); return null; end $$;
revoke all on function business_os.publish_video_row(business_os.videos), public.bos_video(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.bos_video(text,jsonb,text) to service_role;
notify pgrst, 'reload schema';
