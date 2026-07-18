begin;

alter table public.notifications
  add column if not exists deduplication_key text;

create unique index if not exists notifications_deduplication_idx
  on public.notifications (
    organization_id,
    recipient_user_id,
    deduplication_key
  )
  where deduplication_key is not null;

create or replace function app_private.enqueue_notification(
  p_organization_id uuid,
  p_recipient_user_id uuid,
  p_event_key text,
  p_title text,
  p_body text default null,
  p_related_entity_type text default null,
  p_related_entity_id uuid default null,
  p_action_url text default null,
  p_created_by uuid default auth.uid(),
  p_deduplication_key text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  in_app_enabled boolean;
  email_enabled boolean;
  notification_id uuid;
  email_message_id uuid;
  outbox_event_id uuid;
  recipient_email text;
  organization_name text;
  safe_title text := left(nullif(btrim(p_title), ''), 180);
  safe_body text := left(nullif(btrim(p_body), ''), 2000);
  safe_deduplication_key text := left(
    nullif(btrim(p_deduplication_key), ''),
    500
  );
  outbox_idempotency_key text;
begin
  if p_organization_id is null
     or p_recipient_user_id is null
     or p_event_key is null
     or p_event_key !~ '^[a-z][a-z0-9_]{1,63}$'
     or safe_title is null then
    return null;
  end if;

  if p_action_url is not null
     and p_action_url !~ '^/app(/|$)' then
    raise exception 'notification action URL must be an internal /app path';
  end if;

  select
    coalesce(preference.in_app_enabled, true),
    coalesce(preference.email_enabled, false),
    user_account.email,
    coalesce(settings.workspace_name, organization.name)
  into
    in_app_enabled,
    email_enabled,
    recipient_email,
    organization_name
  from public.memberships membership
  join public.organizations organization
    on organization.id = membership.organization_id
   and organization.status in ('trial', 'active', 'past_due')
   and organization.deleted_at is null
  join auth.users user_account
    on user_account.id = membership.user_id
  left join public.organization_settings settings
    on settings.organization_id = membership.organization_id
  left join public.notification_preferences preference
    on preference.organization_id = membership.organization_id
   and preference.user_id = membership.user_id
   and preference.event_key = p_event_key
  where membership.organization_id = p_organization_id
    and membership.user_id = p_recipient_user_id
    and membership.status = 'active'
  limit 1;

  if not found or (not in_app_enabled and not email_enabled) then
    return null;
  end if;

  if in_app_enabled then
    insert into public.notifications (
      organization_id,
      recipient_user_id,
      type,
      title,
      body,
      related_entity_type,
      related_entity_id,
      action_url,
      created_by,
      deduplication_key
    )
    values (
      p_organization_id,
      p_recipient_user_id,
      p_event_key,
      safe_title,
      safe_body,
      left(nullif(btrim(p_related_entity_type), ''), 64),
      p_related_entity_id,
      p_action_url,
      p_created_by,
      safe_deduplication_key
    )
    on conflict (
      organization_id,
      recipient_user_id,
      deduplication_key
    ) where deduplication_key is not null
    do nothing
    returning id into notification_id;
  end if;

  if email_enabled and recipient_email is not null then
    email_message_id := extensions.gen_random_uuid();
    outbox_idempotency_key := concat(
      'notification-email:',
      p_organization_id,
      ':',
      p_recipient_user_id,
      ':',
      p_event_key,
      ':',
      coalesce(safe_deduplication_key, email_message_id::text)
    );

    insert into public.outbox_events (
      organization_id,
      event_type,
      aggregate_type,
      aggregate_id,
      payload,
      idempotency_key
    )
    values (
      p_organization_id,
      'notification.email.requested',
      'email_message',
      email_message_id,
      jsonb_build_object(
        'email_message_id', email_message_id,
        'event_key', p_event_key
      ),
      outbox_idempotency_key
    )
    on conflict (idempotency_key) do nothing
    returning id into outbox_event_id;

    if outbox_event_id is not null then
      insert into public.email_messages (
        id,
        organization_id,
        related_entity_type,
        related_entity_id,
        from_name,
        to_addresses,
        subject,
        body_text,
        status,
        sent_by,
        metadata
      )
      values (
        email_message_id,
        p_organization_id,
        left(nullif(btrim(p_related_entity_type), ''), 64),
        p_related_entity_id,
        organization_name,
        array[recipient_email],
        safe_title,
        concat_ws(
          E'\n\n',
          safe_body,
          case
            when p_action_url is not null
              then 'Mở BioCRM để xem chi tiết: ' || p_action_url
          end
        ),
        'queued',
        p_created_by,
        jsonb_build_object(
          'event_key', p_event_key,
          'action_url', p_action_url,
          'recipient_user_id', p_recipient_user_id
        )
      );
    else
      email_message_id := null;
    end if;
  end if;

  return coalesce(notification_id, email_message_id);
end;
$$;

create or replace function app_private.notify_customer_assignment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recipient_user_id uuid;
begin
  if new.deleted_at is not null
     or new.owner_membership_id is null
     or (
       tg_op = 'UPDATE'
       and new.owner_membership_id is not distinct from old.owner_membership_id
     ) then
    return new;
  end if;

  select membership.user_id
  into recipient_user_id
  from public.memberships membership
  where membership.organization_id = new.organization_id
    and membership.id = new.owner_membership_id
    and membership.status = 'active';

  perform app_private.enqueue_notification(
    new.organization_id,
    recipient_user_id,
    'customer_assigned',
    'Bạn được giao khách hàng mới',
    concat(new.code, ' · ', new.name),
    'customer',
    new.id,
    '/app/khach-hang/' || new.id,
    coalesce(new.updated_by, new.created_by, auth.uid()),
    concat('customer-assigned:', new.id, ':', new.owner_membership_id)
  );

  return new;
end;
$$;

drop trigger if exists customers_notify_assignment on public.customers;
create trigger customers_notify_assignment
after insert or update of owner_membership_id, deleted_at
on public.customers
for each row execute function app_private.notify_customer_assignment();

create or replace function app_private.notify_activity_assignment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recipient_user_id uuid;
begin
  if new.deleted_at is not null
     or (
       tg_op = 'UPDATE'
       and new.owner_membership_id is not distinct from old.owner_membership_id
     ) then
    return new;
  end if;

  select membership.user_id
  into recipient_user_id
  from public.memberships membership
  where membership.organization_id = new.organization_id
    and membership.id = new.owner_membership_id
    and membership.status = 'active';

  perform app_private.enqueue_notification(
    new.organization_id,
    recipient_user_id,
    'activity_assigned',
    'Bạn được giao một hoạt động',
    new.title,
    'activity',
    new.id,
    '/app/hoat-dong/' || new.id,
    coalesce(new.updated_by, new.created_by, auth.uid()),
    concat('activity-assigned:', new.id, ':', new.owner_membership_id)
  );

  return new;
end;
$$;

drop trigger if exists activities_notify_assignment on public.activities;
create trigger activities_notify_assignment
after insert or update of owner_membership_id, deleted_at
on public.activities
for each row execute function app_private.notify_activity_assignment();

create or replace function app_private.notify_opportunity_stage_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  recipient_user_id uuid;
  stage_name text;
begin
  if new.deleted_at is not null
     or tg_op <> 'UPDATE'
     or new.stage_id is not distinct from old.stage_id then
    return new;
  end if;

  select membership.user_id
  into recipient_user_id
  from public.memberships membership
  where membership.organization_id = new.organization_id
    and membership.id = new.owner_membership_id
    and membership.status = 'active';

  select stage.name
  into stage_name
  from public.pipeline_stages stage
  where stage.organization_id = new.organization_id
    and stage.id = new.stage_id;

  perform app_private.enqueue_notification(
    new.organization_id,
    recipient_user_id,
    'opportunity_stage_changed',
    'Cơ hội đã đổi giai đoạn',
    concat(new.name, ' → ', coalesce(stage_name, 'Giai đoạn mới')),
    'opportunity',
    new.id,
    '/app/co-hoi/' || new.id,
    coalesce(new.updated_by, auth.uid()),
    concat(
      'opportunity-stage:',
      new.id,
      ':',
      new.stage_id,
      ':',
      extract(epoch from new.updated_at)::bigint
    )
  );

  return new;
end;
$$;

drop trigger if exists opportunities_notify_stage_change
  on public.opportunities;
create trigger opportunities_notify_stage_change
after update of stage_id on public.opportunities
for each row execute function app_private.notify_opportunity_stage_change();

create or replace function app_private.notify_quotation_approval()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  quote_number text;
  quote_owner_user_id uuid;
  recipient record;
begin
  select quotation.number, membership.user_id
  into quote_number, quote_owner_user_id
  from public.quotations quotation
  join public.memberships membership
    on membership.organization_id = quotation.organization_id
   and membership.id = quotation.owner_membership_id
   and membership.status = 'active'
  where quotation.organization_id = new.organization_id
    and quotation.id = new.quotation_id;

  if new.status = 'pending'
     and (
       tg_op = 'INSERT'
       or new.current_step is distinct from old.current_step
       or new.status is distinct from old.status
     ) then
    for recipient in
      select distinct membership.user_id
      from public.approval_rule_steps step
      join public.memberships membership
        on membership.organization_id = step.organization_id
       and membership.status = 'active'
       and (
         membership.id = step.approver_membership_id
         or membership.role_id = step.approver_role_id
       )
      where step.organization_id = new.organization_id
        and step.approval_rule_id = new.approval_rule_id
        and step.step_number = new.current_step
    loop
      perform app_private.enqueue_notification(
        new.organization_id,
        recipient.user_id,
        'quotation_approval',
        'Báo giá cần bạn phê duyệt',
        coalesce(quote_number, 'Báo giá'),
        'quotation',
        new.quotation_id,
        '/app/bao-gia/' || new.quotation_id,
        new.requested_by,
        concat(
          'quotation-approval:',
          new.id,
          ':step:',
          new.current_step,
          ':',
          recipient.user_id
        )
      );
    end loop;
  elsif tg_op = 'UPDATE'
        and new.status in ('approved', 'rejected', 'cancelled')
        and new.status is distinct from old.status then
    for recipient in
      select distinct user_id
      from (
        values (new.requested_by), (quote_owner_user_id)
      ) as recipients(user_id)
      where user_id is not null
    loop
      perform app_private.enqueue_notification(
        new.organization_id,
        recipient.user_id,
        'quotation_approval',
        case new.status
          when 'approved' then 'Báo giá đã được phê duyệt'
          when 'rejected' then 'Báo giá đã bị từ chối'
          else 'Yêu cầu duyệt báo giá đã bị hủy'
        end,
        coalesce(quote_number, 'Báo giá'),
        'quotation',
        new.quotation_id,
        '/app/bao-gia/' || new.quotation_id,
        auth.uid(),
        concat(
          'quotation-approval-result:',
          new.id,
          ':',
          new.status,
          ':',
          recipient.user_id
        )
      );
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists approval_requests_notify_status
  on public.approval_requests;
create trigger approval_requests_notify_status
after insert or update of current_step, status on public.approval_requests
for each row execute function app_private.notify_quotation_approval();

create or replace function app_private.notify_comment_mention()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  thread_entity_type text;
  thread_entity_id uuid;
  comment_author uuid;
  author_name text;
  action_url text := '/app';
begin
  select
    thread.entity_type,
    thread.entity_id,
    comment.created_by,
    profile.display_name
  into
    thread_entity_type,
    thread_entity_id,
    comment_author,
    author_name
  from public.comments comment
  join public.discussion_threads thread
    on thread.organization_id = comment.organization_id
   and thread.id = comment.thread_id
  left join public.profiles profile
    on profile.id = comment.created_by
  where comment.organization_id = new.organization_id
    and comment.id = new.comment_id;

  action_url := case thread_entity_type
    when 'customer' then '/app/khach-hang/' || thread_entity_id
    when 'contact' then '/app/lien-he/' || thread_entity_id
    when 'opportunity' then '/app/co-hoi/' || thread_entity_id
    when 'quotation' then '/app/bao-gia/' || thread_entity_id
    when 'order' then '/app/don-hang/' || thread_entity_id
    when 'activity' then '/app/hoat-dong/' || thread_entity_id
    else '/app'
  end;

  perform app_private.enqueue_notification(
    new.organization_id,
    new.mentioned_user_id,
    'comment_mention',
    'Bạn được nhắc trong một bình luận',
    concat(coalesce(author_name, 'Một thành viên'), ' đã nhắc đến bạn.'),
    thread_entity_type,
    thread_entity_id,
    action_url,
    comment_author,
    concat('comment-mention:', new.comment_id, ':', new.mentioned_user_id)
  );

  update public.mentions
  set notified_at = statement_timestamp()
  where organization_id = new.organization_id
    and id = new.id;

  return new;
end;
$$;

drop trigger if exists mentions_notify_recipient on public.mentions;
create trigger mentions_notify_recipient
after insert on public.mentions
for each row execute function app_private.notify_comment_mention();

create or replace function public.list_mentionable_members(
  p_organization_id uuid
)
returns table (
  user_id uuid,
  display_name text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.is_active_member(p_organization_id) then
    raise exception 'active organization membership is required';
  end if;

  return query
  select
    membership.user_id,
    coalesce(
      nullif(btrim(profile.display_name), ''),
      'Thành viên'
    ) as display_name
  from public.memberships membership
  join public.profiles profile
    on profile.id = membership.user_id
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
  order by
    coalesce(nullif(btrim(profile.display_name), ''), 'Thành viên'),
    membership.user_id;
end;
$$;

create or replace function public.create_customer_comment_with_mentions(
  p_organization_id uuid,
  p_customer_id uuid,
  p_content text,
  p_mentioned_user_ids uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  thread_id uuid;
  comment_id uuid := extensions.gen_random_uuid();
  requested_mention_count integer;
  valid_mention_count integer;
begin
  if not public.has_permission(p_organization_id, 'customers.write')
     or not public.can_write_customer(p_organization_id, p_customer_id) then
    raise exception 'permission denied';
  end if;
  if nullif(btrim(p_content), '') is null
     or char_length(btrim(p_content)) > 5000 then
    raise exception 'comment content is invalid';
  end if;

  select count(distinct requested.user_id)::integer
  into requested_mention_count
  from unnest(coalesce(p_mentioned_user_ids, '{}'::uuid[]))
    as requested(user_id);

  if requested_mention_count > 10 then
    raise exception 'a comment may mention at most 10 members';
  end if;

  select count(distinct membership.user_id)::integer
  into valid_mention_count
  from public.memberships membership
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
    and membership.user_id = any(
      coalesce(p_mentioned_user_ids, '{}'::uuid[])
    );

  if valid_mention_count <> requested_mention_count then
    raise exception 'one or more mentioned users are not active members';
  end if;

  insert into public.discussion_threads (
    organization_id,
    entity_type,
    entity_id,
    created_by
  )
  values (
    p_organization_id,
    'customer',
    p_customer_id,
    auth.uid()
  )
  on conflict (organization_id, entity_type, entity_id) do update
  set archived_at = null,
      updated_at = statement_timestamp()
  returning id into thread_id;

  insert into public.comments (
    id,
    organization_id,
    thread_id,
    content_plain,
    created_by,
    updated_by
  )
  values (
    comment_id,
    p_organization_id,
    thread_id,
    btrim(p_content),
    auth.uid(),
    auth.uid()
  );

  insert into public.mentions (
    organization_id,
    comment_id,
    mentioned_user_id
  )
  select
    p_organization_id,
    comment_id,
    membership.user_id
  from public.memberships membership
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
    and membership.user_id = any(
      coalesce(p_mentioned_user_ids, '{}'::uuid[])
    )
  on conflict (
    organization_id,
    comment_id,
    mentioned_user_id
  ) do nothing;

  return comment_id;
end;
$$;

create or replace function public.mark_notification_read(
  p_organization_id uuid,
  p_notification_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  affected_rows integer;
begin
  if not public.is_active_member(p_organization_id) then
    raise exception 'active organization membership is required';
  end if;

  update public.notifications
  set read_at = coalesce(read_at, statement_timestamp())
  where organization_id = p_organization_id
    and id = p_notification_id
    and recipient_user_id = auth.uid();
  get diagnostics affected_rows = row_count;
  return affected_rows = 1;
end;
$$;

create or replace function public.mark_all_notifications_read(
  p_organization_id uuid
)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  affected_rows integer;
begin
  if not public.is_active_member(p_organization_id) then
    raise exception 'active organization membership is required';
  end if;

  update public.notifications
  set read_at = statement_timestamp()
  where organization_id = p_organization_id
    and recipient_user_id = auth.uid()
    and read_at is null;
  get diagnostics affected_rows = row_count;
  return affected_rows;
end;
$$;

create or replace function public.generate_due_notifications(
  p_organization_id uuid default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  item record;
  generated_count integer := 0;
  generated_id uuid;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;

  for item in
    select
      activity.organization_id,
      activity.id,
      activity.title,
      activity.due_at,
      membership.user_id,
      settings.timezone
    from public.activities activity
    join public.memberships membership
      on membership.organization_id = activity.organization_id
     and membership.id = activity.owner_membership_id
     and membership.status = 'active'
    join public.organizations organization
      on organization.id = activity.organization_id
     and organization.status in ('trial', 'active', 'past_due')
     and organization.deleted_at is null
    join public.organization_settings settings
      on settings.organization_id = activity.organization_id
    where activity.deleted_at is null
      and activity.status in ('open', 'in_progress')
      and activity.due_at is not null
      and activity.due_at <= statement_timestamp() + interval '24 hours'
      and (
        p_organization_id is null
        or activity.organization_id = p_organization_id
      )
  loop
    generated_id := app_private.enqueue_notification(
      item.organization_id,
      item.user_id,
      case
        when item.due_at < statement_timestamp()
          then 'activity_overdue'
        else 'activity_due'
      end,
      case
        when item.due_at < statement_timestamp()
          then 'Hoạt động đã quá hạn'
        else 'Hoạt động sắp tới hạn'
      end,
      item.title,
      'activity',
      item.id,
      '/app/hoat-dong/' || item.id,
      null,
      concat(
        case
          when item.due_at < statement_timestamp()
            then 'activity-overdue:'
          else 'activity-due:'
        end,
        item.id,
        ':',
        (statement_timestamp() at time zone item.timezone)::date
      )
    );
    generated_count := generated_count + (generated_id is not null)::integer;
  end loop;

  for item in
    select
      quotation.organization_id,
      quotation.id,
      quotation.number,
      version.valid_until,
      membership.user_id,
      settings.timezone
    from public.quotations quotation
    join public.quotation_versions version
      on version.organization_id = quotation.organization_id
     and version.id = quotation.current_version_id
     and version.lifecycle_state = 'finalized'
    join public.memberships membership
      on membership.organization_id = quotation.organization_id
     and membership.id = quotation.owner_membership_id
     and membership.status = 'active'
    join public.organizations organization
      on organization.id = quotation.organization_id
     and organization.status in ('trial', 'active', 'past_due')
     and organization.deleted_at is null
    join public.organization_settings settings
      on settings.organization_id = quotation.organization_id
    where quotation.deleted_at is null
      and quotation.status in ('approved', 'sent', 'viewed')
      and version.valid_until between
        (statement_timestamp() at time zone settings.timezone)::date
        and (statement_timestamp() at time zone settings.timezone)::date + 3
      and (
        p_organization_id is null
        or quotation.organization_id = p_organization_id
      )
  loop
    generated_id := app_private.enqueue_notification(
      item.organization_id,
      item.user_id,
      'quotation_expiring',
      'Báo giá sắp hết hiệu lực',
      concat(item.number, ' · hết hạn ', to_char(item.valid_until, 'DD/MM/YYYY')),
      'quotation',
      item.id,
      '/app/bao-gia/' || item.id,
      null,
      concat('quotation-expiring:', item.id, ':', item.valid_until)
    );
    generated_count := generated_count + (generated_id is not null)::integer;
  end loop;

  for item in
    select
      schedule.organization_id,
      schedule.id,
      schedule.due_date,
      schedule.amount,
      schedule.currency_code,
      orders.id as order_id,
      orders.number as order_number,
      membership.user_id,
      settings.timezone
    from public.payment_schedules schedule
    join public.orders
      on orders.organization_id = schedule.organization_id
     and orders.id = schedule.order_id
     and orders.deleted_at is null
    join public.memberships membership
      on membership.organization_id = orders.organization_id
     and membership.id = orders.owner_membership_id
     and membership.status = 'active'
    join public.organizations organization
      on organization.id = schedule.organization_id
     and organization.status in ('trial', 'active', 'past_due')
     and organization.deleted_at is null
    join public.organization_settings settings
      on settings.organization_id = schedule.organization_id
    where schedule.status in ('pending', 'partially_paid')
      and schedule.due_date between
        (statement_timestamp() at time zone settings.timezone)::date
        and (statement_timestamp() at time zone settings.timezone)::date + 3
      and (
        p_organization_id is null
        or schedule.organization_id = p_organization_id
      )
  loop
    generated_id := app_private.enqueue_notification(
      item.organization_id,
      item.user_id,
      'order_payment_due',
      'Đơn hàng sắp tới hạn thanh toán',
      concat(
        item.order_number,
        ' · ',
        item.amount,
        ' ',
        item.currency_code,
        ' · hạn ',
        to_char(item.due_date, 'DD/MM/YYYY')
      ),
      'order',
      item.order_id,
      '/app/don-hang/' || item.order_id,
      null,
      concat('payment-due:', item.id, ':', item.due_date)
    );
    generated_count := generated_count + (generated_id is not null)::integer;
  end loop;

  for item in
    select
      receivable.organization_id,
      receivable.id,
      receivable.due_date,
      receivable.outstanding_amount,
      receivable.currency_code,
      orders.id as order_id,
      orders.number as order_number,
      membership.user_id,
      settings.timezone
    from public.receivables receivable
    join public.orders
      on orders.organization_id = receivable.organization_id
     and orders.id = receivable.order_id
     and orders.deleted_at is null
    join public.memberships membership
      on membership.organization_id = orders.organization_id
     and membership.id = orders.owner_membership_id
     and membership.status = 'active'
    join public.organizations organization
      on organization.id = receivable.organization_id
     and organization.status in ('trial', 'active', 'past_due')
     and organization.deleted_at is null
    join public.organization_settings settings
      on settings.organization_id = receivable.organization_id
    where receivable.status in ('open', 'partially_paid')
      and receivable.due_date <
        (statement_timestamp() at time zone settings.timezone)::date
      and (
        p_organization_id is null
        or receivable.organization_id = p_organization_id
      )
  loop
    generated_id := app_private.enqueue_notification(
      item.organization_id,
      item.user_id,
      'receivable_overdue',
      'Công nợ đã quá hạn',
      concat(
        item.order_number,
        ' · còn ',
        item.outstanding_amount,
        ' ',
        item.currency_code,
        ' · hạn ',
        to_char(item.due_date, 'DD/MM/YYYY')
      ),
      'order',
      item.order_id,
      '/app/thanh-toan?order=' || item.order_id,
      null,
      concat('receivable-overdue:', item.id, ':', item.due_date)
    );
    generated_count := generated_count + (generated_id is not null)::integer;
  end loop;

  return generated_count;
end;
$$;

create or replace function public.claim_notification_email_events(
  p_limit integer default 25
)
returns table (
  event_id uuid,
  email_message_id uuid,
  attempt_count integer
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;

  return query
  with candidates as (
    select event.id
    from public.outbox_events event
    where event.event_type = 'notification.email.requested'
      and event.status in ('pending', 'failed')
      and event.available_at <= statement_timestamp()
    order by event.available_at, event.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update public.outbox_events event
  set status = 'processing',
      attempts = event.attempts + 1,
      updated_at = statement_timestamp()
  from candidates
  where event.id = candidates.id
  returning event.id, event.aggregate_id, event.attempts;
end;
$$;

create or replace function public.complete_notification_email_event(
  p_event_id uuid,
  p_succeeded boolean,
  p_provider text default null,
  p_provider_message_id text default null,
  p_error text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  event_row public.outbox_events;
begin
  if not app_private.is_privileged_backend() then
    raise exception 'trusted backend role is required';
  end if;

  select *
  into event_row
  from public.outbox_events
  where id = p_event_id
    and event_type = 'notification.email.requested'
  for update;

  if event_row.id is null then
    raise exception 'notification email event not found';
  end if;

  if p_succeeded then
    update public.email_messages
    set provider = left(nullif(btrim(p_provider), ''), 40),
        provider_message_id = left(
          nullif(btrim(p_provider_message_id), ''),
          240
        ),
        status = 'sent',
        sent_at = statement_timestamp()
    where id = event_row.aggregate_id;

    update public.outbox_events
    set status = 'published',
        published_at = statement_timestamp(),
        last_error = null,
        updated_at = statement_timestamp()
    where id = event_row.id;
  else
    update public.email_messages
    set provider = left(nullif(btrim(p_provider), ''), 40),
        status = 'failed',
        metadata = metadata || jsonb_build_object(
          'last_error',
          left(coalesce(nullif(btrim(p_error), ''), 'delivery_failed'), 500)
        )
    where id = event_row.aggregate_id;

    update public.outbox_events
    set status = case
          when attempts >= 5 then 'dead_letter'
          else 'failed'
        end,
        available_at = statement_timestamp()
          + make_interval(secs => least(3600, (2 ^ attempts) * 30)::integer),
        last_error = left(
          coalesce(nullif(btrim(p_error), ''), 'delivery_failed'),
          500
        ),
        updated_at = statement_timestamp()
    where id = event_row.id;
  end if;
end;
$$;

revoke all on function app_private.enqueue_notification(
  uuid, uuid, text, text, text, text, uuid, text, uuid, text
) from public, anon, authenticated;
revoke all on function app_private.notify_customer_assignment()
  from public, anon, authenticated;
revoke all on function app_private.notify_activity_assignment()
  from public, anon, authenticated;
revoke all on function app_private.notify_opportunity_stage_change()
  from public, anon, authenticated;
revoke all on function app_private.notify_quotation_approval()
  from public, anon, authenticated;
revoke all on function app_private.notify_comment_mention()
  from public, anon, authenticated;

revoke all on function public.generate_due_notifications(uuid)
  from public, anon, authenticated;
grant execute on function public.generate_due_notifications(uuid)
  to service_role;

revoke all on function public.claim_notification_email_events(integer)
  from public, anon, authenticated;
grant execute on function public.claim_notification_email_events(integer)
  to service_role;

revoke all on function public.complete_notification_email_event(
  uuid, boolean, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_notification_email_event(
  uuid, boolean, text, text, text
) to service_role;

revoke all on function public.list_mentionable_members(uuid)
  from public, anon;
grant execute on function public.list_mentionable_members(uuid)
  to authenticated;

revoke all on function public.create_customer_comment_with_mentions(
  uuid, uuid, text, uuid[]
) from public, anon;
grant execute on function public.create_customer_comment_with_mentions(
  uuid, uuid, text, uuid[]
) to authenticated;

revoke update on table public.notifications from authenticated;

revoke all on function public.mark_notification_read(uuid, uuid)
  from public, anon;
grant execute on function public.mark_notification_read(uuid, uuid)
  to authenticated;

revoke all on function public.mark_all_notifications_read(uuid)
  from public, anon;
grant execute on function public.mark_all_notifications_read(uuid)
  to authenticated;

commit;
