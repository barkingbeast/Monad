-- SkillSwap Complete Schema
-- Run this in the Supabase SQL Editor: https://supabase.com/dashboard/project/oqciljymfcgmvemilyxl/sql

create table if not exists users (
  id bigint generated always as identity primary key,
  name text not null,
  email text not null unique,
  password text not null default '',
  email_verified boolean not null default false,
  verify_code text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists app_state (
  id int primary key,
  current_user_email text not null default 'Not set',
  updated_at timestamptz not null default now()
);

insert into app_state (id, current_user_email)
values (1, 'Not set')
on conflict (id) do nothing;

create table if not exists user_profiles (
  email text primary key references users(email) on delete cascade,
  name text not null default 'Student',
  institute text not null default 'Not set',
  year text not null default 'Not set',
  favorite_topics text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists skill_posts (
  id bigint generated always as identity primary key,
  full_name text not null,
  email_address text not null,
  skill_title text not null,
  post_type text not null,
  mode text not null,
  topics text[] not null default '{}',
  category text not null,
  status text not null default 'Active',
  delivery_type text not null default 'none',
  resource_url text not null default '',
  meet_link text not null default '',
  meet_date text not null default '',
  meet_time text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists session_requests (
  id bigint generated always as identity primary key,
  skill_post_id bigint not null references skill_posts(id) on delete cascade,
  requester_email text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique(skill_post_id, requester_email)
);

create table if not exists joined_sessions (
  id bigint generated always as identity primary key,
  session_title text not null,
  mode text not null default 'Offline',
  stream_url text not null default '',
  user_email text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id bigint generated always as identity primary key,
  from_email text not null,
  to_email text not null,
  content text not null,
  skill_post_id bigint references skill_posts(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id bigint generated always as identity primary key,
  user_email text not null,
  content text not null,
  type text not null default 'general',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists social_posts (
  id bigint generated always as identity primary key,
  social_name text not null,
  completed_course text not null,
  social_caption text not null default '',
  photo_url text not null default '',
  likes int not null default 0,
  celebrates int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists social_reactions (
  id bigint generated always as identity primary key,
  post_id bigint not null references social_posts(id) on delete cascade,
  user_email text not null,
  kind text not null check (kind in ('likes', 'celebrates')),
  created_at timestamptz not null default now(),
  unique(post_id, user_email, kind)
);

create table if not exists market_defaults (
  id bigint generated always as identity primary key,
  skill_title text not null,
  post_type text not null,
  full_name text not null,
  mode text not null,
  category text not null,
  created_at timestamptz not null default now()
);

-- ============================================================
-- IF YOUR TABLES ALREADY EXIST, run ONLY these ALTER statements
-- to add any missing columns:
-- ============================================================

ALTER TABLE skill_posts ADD COLUMN IF NOT EXISTS delivery_type text NOT NULL DEFAULT 'none';
ALTER TABLE skill_posts ADD COLUMN IF NOT EXISTS resource_url text NOT NULL DEFAULT '';
ALTER TABLE skill_posts ADD COLUMN IF NOT EXISTS meet_link text NOT NULL DEFAULT '';
ALTER TABLE skill_posts ADD COLUMN IF NOT EXISTS meet_date text NOT NULL DEFAULT '';
ALTER TABLE skill_posts ADD COLUMN IF NOT EXISTS meet_time text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_code text NOT NULL DEFAULT '';
ALTER TABLE joined_sessions ADD COLUMN IF NOT EXISTS user_email text NOT NULL DEFAULT '';
