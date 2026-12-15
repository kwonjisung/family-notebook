# 가족수첩

가족 구성원 정보, 일상 기록, 여행 계획, 구글포토 사진으로 만드는 포토북을 한곳에 모아두는 웹앱(PWA)입니다.
휴대폰에서 열고 "홈 화면에 추가"하면 앱처럼 쓸 수 있습니다.

## 기능

- **가족 그룹**: 구글 계정으로 로그인, 초대 코드로 가족끼리 같은 수첩을 공유
- **가족 일정**: 월 달력, 행사·병원·학교 일정, 참석자·장소·메모, 생일·기념일·여행도 함께 표시
- **구성원**: 생일(음력 표시), 나이, 혈액형, 연락처, 건강 메모(알레르기·복용약), 기념일
- **홈**: 60일 안에 다가오는 생일·기념일 D-day, 다음 여행, 최근 기록
- **기록**: 날짜별 타임라인, 태그, 함께한 사람, 사진 연결, 검색
- **여행**: 일정 / 숙소 / 교통 / 준비물 체크리스트 / 경비 합계, 구글포토 공유앨범 연결
- **포토북**: 사진 + 캡션 페이지, 순서 바꾸기, 인쇄·PDF 저장
- **사진**: 구글포토에서 고른 사진 목록, 공유앨범 링크 모음

## 사진은 어떻게 저장되나요?

사진은 두 가지 방법으로 넣을 수 있습니다.

- **구글포토에서 고르기**: 아래 하이브리드 방식
- **내 기기에서 올리기**: 긴 변 1600px JPEG로 줄여 Supabase 비공개 `photos` 버킷에 저장 (장당 약 200~400KB, 무료 1GB 기준 약 3,000장)

### 구글포토 (하이브리드 방식)

원본 사진은 **구글포토에만** 있습니다. 앱은 다음만 저장합니다.

1. 구글포토 **공유앨범 링크** (원본을 보러 가는 길)
2. 사진을 고를 때 받은 **메타데이터**: 구글 미디어 id, 촬영일, 파일명, 크기
3. 화면에 보여줄 **작은 썸네일** (최대 400px JPEG, 장당 약 30KB) — Supabase 비공개 저장소, 가족 멤버만 볼 수 있음

왜 썸네일이 필요한가: 2025년 4월부터 구글포토 Library API는 앱이 직접 올린 사진만 읽을 수 있어서,
기존 사진은 [Picker API](https://developers.google.com/photos/picker/guides/get-started-picker)로만 고를 수 있습니다.
Picker가 주는 이미지 주소는 60분 뒤 만료되고 나중에 id로 다시 불러올 수 없기 때문에, 고른 직후 썸네일을 만들어 둡니다.

## 설정 방법

### 1. Supabase (무료)

1. https://supabase.com 에서 새 프로젝트 생성
2. **SQL Editor**에서 `supabase/schema.sql` 내용을 붙여넣고 실행
3. **Authentication → Providers → Google** 켜기 (아래 2번에서 만든 Client ID / Secret 입력)
4. **Authentication → URL Configuration**에 사이트 주소 추가 (예: `http://localhost:5173`, 배포 주소)
5. **Project Settings → API**에서 URL과 anon key 복사

### 1-1. 일정 기능 추가 (기존 설치)

처음 설치할 때 `schema.sql`을 이미 실행했다면, `supabase/migrations/002_events.sql`만 SQL Editor에서 한 번 더 실행하세요.

### 2. Google Cloud

1. https://console.cloud.google.com 에서 프로젝트 생성
2. **API 및 서비스 → 라이브러리**에서 **Google Photos Picker API** 사용 설정
3. **OAuth 동의 화면** 설정 (테스트 모드면 가족 구글 계정을 테스트 사용자로 추가)
   - 범위: `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`
4. **사용자 인증 정보 → OAuth 클라이언트 ID → 웹 애플리케이션**
   - 승인된 JavaScript 원본: `http://localhost:5173`, 배포 주소
   - 승인된 리디렉션 URI: `https://<프로젝트>.supabase.co/auth/v1/callback` (Supabase 로그인용)
5. 같은 Client ID를 Supabase Google 로그인과 아래 `.env`에 함께 사용

### 3. 실행

```bash
cp .env.example .env   # 값 채우기
npm install
npm run dev
```

### 4. (필요하면) 썸네일 프록시

브라우저에서 구글 이미지 서버가 CORS로 막히면 앱이 자동으로 Supabase Edge Function을 대신 씁니다.

```bash
npx supabase functions deploy photo-thumb --project-ref <프로젝트 ref>
```

### 5. 배포

Netlify / Vercel / Cloudflare Pages 등 정적 호스팅에 `npm run build` 결과(`dist`)를 올리면 됩니다.
SPA이므로 모든 경로를 `index.html`로 돌려주는 설정이 필요합니다 (`public/_redirects` 포함됨).

## 구조

```
src/
  lib/googlePhotos.ts   Picker API 흐름 (권한 → 세션 → 선택 대기 → 썸네일 저장)
  lib/app.tsx           로그인/가족 그룹 상태, 테이블 조회 훅
  lib/thumbs.ts         썸네일 서명 URL 캐시
  components/Photos.tsx 사진 고르기, 썸네일 표시
  pages/                홈, 구성원, 기록, 여행, 포토북, 사진, 설정
supabase/
  schema.sql            테이블 + 가족 단위 권한(RLS) + 썸네일 버킷
  functions/photo-thumb CORS 대비 썸네일 프록시
```

## 문서 자동 정리 (Gemini)

기록에 문서 사진을 넣으면 엣지 함수 `analyze-doc`이 Google Gemini(`gemini-3.6-flash`)로 제목·핵심 내용·태그·날짜를 뽑습니다.
Google AI Studio(https://aistudio.google.com/apikey)에서 API 키를 만들고, Supabase 대시보드 → Edge Functions → Secrets에 `GEMINI_API_KEY`로 넣으세요. 키는 채팅이나 코드에 넣지 마세요.
