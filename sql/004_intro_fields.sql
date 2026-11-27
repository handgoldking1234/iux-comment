-- 캐릭터 소개: 출생지 · 예능식 한 줄 소개 · 자기 말투로 쓴 자기소개
alter table public.cc_characters
  add column if not exists hometown text not null default '',
  add column if not exists tagline text not null default '',
  add column if not exists intro text not null default '';
alter table public.cc_characters
  add constraint cc_characters_tagline_len check (char_length(tagline) <= 30),
  add constraint cc_characters_intro_len check (char_length(intro) <= 120);
