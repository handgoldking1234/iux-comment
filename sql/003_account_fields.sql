-- 캐릭터 계정 정보: 아이디·닉네임·이메일 (이메일은 수신하지 않는 ai.iux.kr 주소)
alter table public.cc_characters
  add column if not exists username text,
  add column if not exists nickname text,
  add column if not exists email text;
alter table public.cc_characters
  add constraint cc_characters_username_format check (username is null or username ~ '^[a-z][a-z0-9_]{3,19}$'),
  add constraint cc_characters_nickname_len check (nickname is null or char_length(nickname) between 2 and 10),
  add constraint cc_characters_email_format check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
create unique index if not exists cc_characters_username_key on public.cc_characters (username);
create unique index if not exists cc_characters_nickname_key on public.cc_characters (nickname);
create unique index if not exists cc_characters_email_key on public.cc_characters (lower(email));
