-- ============================================================================
-- RAZY PAY — 24/7 Live Agent Chat Support (Supabase Schema + Storage + RLS)
-- Run this SQL inside your Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Enable UUID extension
create extension if not exists "pgcrypto";

-- 2. Support Agents Table (controls human agent profiles & 24/7 online status)
create table if not exists public.chat_agents (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  role_title text not null default 'Support Specialist',
  avatar_url text,
  is_online boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 3. Customer Conversations Table (real human support chats ONLY — never demo)
create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_auth_id uuid references auth.users(id) on delete set null,
  customer_key text not null unique,
  customer_name text not null default 'Website Visitor',
  customer_mobile text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  assigned_agent_id uuid references public.chat_agents(id) on delete set null,
  assigned_agent_name text default 'RAZY PAY Agent Support',
  unread_for_agent integer not null default 0,
  unread_for_customer integer not null default 0,
  last_message_preview text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chat_conversations_last_msg
  on public.chat_conversations (last_message_at desc);
create index if not exists idx_chat_conversations_status
  on public.chat_conversations (status);

-- 4. Chat Messages Table (text + high-quality image/screenshot attachments)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_role text not null check (sender_role in ('customer', 'agent', 'system')),
  sender_name text not null,
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  delivery_status text not null default 'delivered' check (delivery_status in ('sending', 'sent', 'delivered', 'read')),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_conv_time
  on public.chat_messages (conversation_id, created_at asc);

-- 5. Helper function to check if current Supabase user is an authorized Support Agent / Admin
create or replace function public.is_chat_agent()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.chat_agents
    where auth_user_id = auth.uid()
  );
$$;

-- 6. Row Level Security (RLS) Policies
alter table public.chat_agents enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

-- Agents table: public can read agent online status/profile; only agents can update
drop policy if exists "chat_agents_public_read" on public.chat_agents;
create policy "chat_agents_public_read"
  on public.chat_agents for select
  using (true);

drop policy if exists "chat_agents_self_update" on public.chat_agents;
create policy "chat_agents_self_update"
  on public.chat_agents for update
  using (auth.uid() = auth_user_id or public.is_chat_agent());

-- Conversations table: customers see/create only their own conversation; agents see/manage all
drop policy if exists "chat_conversations_customer_select" on public.chat_conversations;
create policy "chat_conversations_customer_select"
  on public.chat_conversations for select
  using (auth.uid() = customer_auth_id or public.is_chat_agent());

drop policy if exists "chat_conversations_customer_insert" on public.chat_conversations;
create policy "chat_conversations_customer_insert"
  on public.chat_conversations for insert
  with check (auth.uid() = customer_auth_id or public.is_chat_agent());

drop policy if exists "chat_conversations_update" on public.chat_conversations;
create policy "chat_conversations_update"
  on public.chat_conversations for update
  using (auth.uid() = customer_auth_id or public.is_chat_agent());

-- Messages table: only conversation owner or authorized support agent can read/insert/update
drop policy if exists "chat_messages_select" on public.chat_messages;
create policy "chat_messages_select"
  on public.chat_messages for select
  using (
    public.is_chat_agent()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id and c.customer_auth_id = auth.uid()
    )
  );

drop policy if exists "chat_messages_insert" on public.chat_messages;
create policy "chat_messages_insert"
  on public.chat_messages for insert
  with check (
    public.is_chat_agent()
    or (
      sender_role = 'customer'
      and exists (
        select 1 from public.chat_conversations c
        where c.id = conversation_id and c.customer_auth_id = auth.uid()
      )
    )
  );

drop policy if exists "chat_messages_update_read" on public.chat_messages;
create policy "chat_messages_update_read"
  on public.chat_messages for update
  using (
    public.is_chat_agent()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id and c.customer_auth_id = auth.uid()
    )
  );

-- 7. Supabase Storage Bucket for Customer & Agent Screenshots (JPG, PNG, WEBP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-attachments',
  'chat-attachments',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_attachments_public_read" on storage.objects;
create policy "chat_attachments_public_read"
  on storage.objects for select
  using (bucket_id = 'chat-attachments');

drop policy if exists "chat_attachments_auth_upload" on storage.objects;
create policy "chat_attachments_auth_upload"
  on storage.objects for insert
  with check (bucket_id = 'chat-attachments' and auth.role() = 'authenticated');

-- 8. Enable Supabase Realtime on Conversations, Messages & Agents
alter publication supabase_realtime add table public.chat_agents;
alter publication supabase_realtime add table public.chat_conversations;
alter publication supabase_realtime add table public.chat_messages;

-- 9. Seed default 24/7 Support Agents
insert into public.chat_agents (name, role_title, is_online)
values
  ('RAZY PAY Agent Support', 'Senior Support Specialist', true),
  ('Rohan Verma', 'Payment & Settlement Desk', true),
  ('Ananya Patel', 'Account Security Desk', true)
on conflict do nothing;
