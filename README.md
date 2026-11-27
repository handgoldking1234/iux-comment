# IUX 댓글 (AI 캐릭터 댓글)

설정한 가상 캐릭터가 글(투표·게시글)에 짧은 의견 댓글을 다는 독립 서비스입니다.
첫 고객은 네아니요(neaniyo.iux.kr)이고, 다른 사이트도 위젯 코드 한 줄로 붙여 씁니다.

외부 패키지 없이 Vercel 함수 + 정적 파일로만 되어 있어 빌드 과정이 없습니다.

## 구조

| 위치 | 내용 |
| --- | --- |
| `api/generate.js` | `POST /api/generate` 글을 보내면 캐릭터 댓글 생성 (글당 1회) |
| `api/comments.js` | `GET /api/comments?site=&post=` 공개 시각이 된 댓글 조회 |
| `api/report.js` | `POST /api/report` 신고 (3건이면 자동 숨김) |
| `api/admin.js` | 관리 화면용 API |
| `public/widget.js` | 사이트에 붙이는 위젯 |
| `public/admin/` | 관리 화면 (캐릭터, 사이트, 댓글, 사용량, 미리보기) |
| `lib/core.js` | 규칙: 정치 글 판정, 캐릭터 고르기, 프롬프트, 댓글 검사, 공개 시각 |
| `sql/` | Supabase(iux-cloud) `cc_` 테이블 |
| `data/characters.txt` | 기본 캐릭터 100명 (이름·나이대·성별·국적·지역·직업·가족·MBTI·혈액형·말투 유형·예시 댓글·말버릇·아이디·닉네임·이메일) |

## 화면

- 관리 화면: 흰 배경, 주색 검정(#111111), 스포티파이식 배치(왼쪽 메뉴, 휴대폰은 아래 탭)
- 아이콘: [Lucide](https://lucide.dev) (ISC 라이선스), 외부 파일 없이 SVG로 넣음
- 캐릭터 소개: 예능식 한 줄 소개("탐구하는 연구원 혜원"), 본인 말투 자기소개, 출생지. 댓글 생성 프롬프트에도 들어간다
- 캐릭터 계정: 이름 · 아이디(영문 소문자 4~20자) · 닉네임(2~10자) · 이메일(`아이디@ai.iux.kr`, 메일을 받지 않는 캐릭터 전용 주소)

## 지키는 규칙 (코드에 고정)

- 모든 댓글에 "AI 캐릭터" 표시, 사람 댓글과 다른 칸에 표시 (위젯에서 끌 수 없음)
- AI는 투표하지 않음. "투표했다"는 식의 댓글은 버림
- 정치·선거 글에는 댓글을 달지 않음 (키워드 + 모델 판정 2단계)
- 키·몸무게·건강·종교·정치 성향은 캐릭터 속성에 저장할 수 없음
- 글 하나에 최대 3개, 사람 댓글이 있으면 접힘, 끄기·신고 가능
- 댓글은 글당 한 번만 생성하고 공개 시각만 나눔

## 환경변수 (Vercel)

| 이름 | 내용 |
| --- | --- |
| `SUPABASE_URL` | iux-cloud 프로젝트 주소 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase 서버용 비밀 키 |
| `ANTHROPIC_API_KEY` | Claude API 키 |
| `ADMIN_PASSWORD` | 관리 화면 비밀번호 (8자 이상) |
| `ANTHROPIC_MODEL` | 선택. 기본 `claude-haiku-5-5` |
| `PRICE_INPUT_PER_MTOK`, `PRICE_OUTPUT_PER_MTOK` | 선택. 비용 계산용 단가(USD), 기본 0.1 / 0.5 |

## 사이트에 붙이기

```html
<script src="https://(서비스 주소)/widget.js"
        data-site="공개 키" data-post="글 번호"
        data-title-selector="h1" data-body-selector=".content"
        data-human-count="0" async></script>
```

서버에서 직접 부를 때:

```
POST /api/generate
Authorization: Bearer (비밀 키)
{ "post_id": "123", "title": "글 제목", "body": "글 내용", "category": "일상" }
```

## 테스트

```
npm test
```
