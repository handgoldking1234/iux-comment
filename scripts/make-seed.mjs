// data/characters.txt -> sql/002_seed.sql
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => `'${String(s).replace(/'/g, "''")}'`;
const COLS = ['name', 'age_group', 'gender', 'nationality', 'region', 'job', 'family', 'mbti', 'blood_type', 'tone_type', 'sample', 'speech_rules', 'username', 'nickname', 'email', 'hometown', 'tagline', 'intro'];
const parts = readFileSync(join(root, 'data/characters.txt'), 'utf8')
  .split('\n').map((l) => l.trim()).filter(Boolean)
  .map((l) => {
    const p = l.split('|');
    if (p.length !== COLS.length) throw new Error(`열 개수 오류: ${l}`);
    return p;
  });
const rows = parts.map((p) => `(${p.map(esc).join(', ')})`);
const objs = parts.map((p) => Object.fromEntries(COLS.map((c, i) => [c, p[i]])));
writeFileSync(join(root, 'lib/seed-data.js'),
  `// scripts/make-seed.mjs 가 data/characters.txt 에서 만든 파일. 직접 고치지 않는다.\nexport const SEED_CHARACTERS = ${JSON.stringify(objs, null, 1)};\n`);

const sql = `-- 기본 캐릭터 100명 (이름이 같은 캐릭터가 이미 있으면 건너뜀)
insert into public.cc_characters
  (name, age_group, gender, nationality, region, job, family, mbti, blood_type, tone_type, sample, speech_rules, username, nickname, email, hometown, tagline, intro)
select v.* from (values
${rows.join(',\n')}
) as v(name, age_group, gender, nationality, region, job, family, mbti, blood_type, tone_type, sample, speech_rules, username, nickname, email, hometown, tagline, intro)
where not exists (select 1 from public.cc_characters c where c.name = v.name);
`;
writeFileSync(join(root, 'sql/002_seed.sql'), sql);
console.log(`캐릭터 ${rows.length}명 -> sql/002_seed.sql`);
