-- AI 캐릭터 댓글 서비스: cc_ 접두어 테이블 (iux-cloud)
-- 모든 테이블은 RLS를 켜고 정책을 두지 않는다 = 서버(service role)만 접근.

create table if not exists public.cc_characters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age_group text not null check (age_group in ('20대','30대','40대','50대','60대')),
  gender text not null check (gender in ('남','여')),
  nationality text not null default '한국',
  region text not null default '',
  job text not null default '',
  family text not null default '',
  mbti text not null default '',
  blood_type text not null default '',
  tone_type text not null default '공감형',
  speech_rules text not null default '',
  sample text not null default '',
  is_active boolean not null default true,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cc_sites (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  public_key text not null unique,
  secret_key text not null unique,
  allowed_origins text[] not null default '{}',
  is_active boolean not null default true,
  max_comments int not null default 3 check (max_comments between 1 and 3),
  delays_minutes int[] not null default '{10,60,180}',
  active_hour_start int not null default 8 check (active_hour_start between 0 and 23),
  active_hour_end int not null default 23 check (active_hour_end between 1 and 24),
  daily_post_limit int not null default 200 check (daily_post_limit >= 0),
  blocked_categories text[] not null default '{}',
  character_ids uuid[],
  created_at timestamptz not null default now()
);

create table if not exists public.cc_posts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.cc_sites(id) on delete cascade,
  external_id text not null,
  title text not null default '',
  category text not null default '',
  status text not null default 'pending'
    check (status in ('pending','generated','skipped_political','error')),
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0,
  created_at timestamptz not null default now(),
  unique (site_id, external_id)
);

create table if not exists public.cc_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.cc_posts(id) on delete cascade,
  site_id uuid not null references public.cc_sites(id) on delete cascade,
  character_id uuid references public.cc_characters(id) on delete set null,
  character_name text not null,
  character_label text not null default '',
  body text not null,
  visible_at timestamptz not null default now(),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.cc_reports (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.cc_comments(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists cc_posts_site_created_idx on public.cc_posts (site_id, created_at desc);
create index if not exists cc_comments_post_idx on public.cc_comments (post_id, visible_at);
create index if not exists cc_comments_site_created_idx on public.cc_comments (site_id, created_at desc);
create index if not exists cc_comments_character_idx on public.cc_comments (character_id);
create index if not exists cc_reports_comment_idx on public.cc_reports (comment_id);

alter table public.cc_characters enable row level security;
alter table public.cc_sites enable row level security;
alter table public.cc_posts enable row level security;
alter table public.cc_comments enable row level security;
alter table public.cc_reports enable row level security;
