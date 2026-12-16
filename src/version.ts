/**
 * 앱 버전과 개발 빌드 번호. 배포할 때마다 DEV_BUILD를 1 올리고 HISTORY 맨 위에 한 줄 추가합니다.
 */
export const APP_VERSION = '0.1.0'
export const DEV_BUILD = 11

export const HISTORY: { dev: number; date: string; changes: string[] }[] = [
  { dev: 11, date: '2026-12-16', changes: ['메뉴 정리: 아래 탭 5개(홈·일정·기록·사진·우리집), 가족·여행·설정은 우리집으로', '사진 탭 안에 사진/포토북 전환', '우리집 > 차량 주행거리: 누적 상한 대비 분석, 하루 운행 가능 거리, 그래프, 기록표', '홈에 차량 주행 요약'] },
  { dev: 10, date: '2026-12-15', changes: ['문서 자동 정리를 Google Gemini(gemini-3.6-flash)로 전환'] },
  { dev: 9, date: '2026-12-15', changes: ['홈 화면 맨 위에 간단 달력, 바로 아래 다가오는 일정 목록 (날짜를 누르면 그날 일정)'] },
  { dev: 8, date: '2026-12-15', changes: ['기록에 문서 사진을 넣으면 제목·핵심 내용·태그·날짜 자동 정리', '하단 버전 정보, 세 번 누르면 버전 기록'] },
  { dev: 7, date: '2026-12-15', changes: ['사진 크게 보기 (좌우 넘기기, 등록 화면에서 바로 빼기)', '구글포토 사진도 휴대폰 보기용(1600px)으로 저장, WebP 압축'] },
  { dev: 6, date: '2026-12-15', changes: ['내 기기에서 사진 직접 올리기'] },
  { dev: 5, date: '2026-12-15', changes: ['일정과 여행 통합 (종류에서 여행 선택, 세부 일정도 달력에 표시)', '당일 일정 체크'] },
  { dev: 4, date: '2026-12-15', changes: ['가족 만들기 오류 수정, 진행 상태와 오류 메시지 표시'] },
  { dev: 3, date: '2026-12-14', changes: ['가족 일정 달력 (행사·병원·학교, 생일·기념일 자동 표시)', '홈에 다가오는 30일 D-day'] },
  { dev: 2, date: '2026-12-14', changes: ['Netlify 배포', '시작 화면 "처음이에요 / 초대받았어요", 초대 링크'] },
  { dev: 1, date: '2026-12-14', changes: ['첫 버전: 구성원, 기념일, 기록, 여행, 포토북, 구글포토 연결'] },
]

export const devLabel = (n: number) => `dev ${String(n).padStart(3, '0')}`
