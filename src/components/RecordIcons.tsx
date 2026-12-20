/** 기록 탭 하위 메뉴 아이콘 (선 아이콘, 글자색을 따라감) */
const PATHS = {
  journal: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></>,
  places: <><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  trips: <><path d="M2 16l20-8-6 13-3-6z" /><path d="M13 15l9-7" /></>,
}
export type RecordKey = keyof typeof PATHS

export function RecordIcon({ name, size = 22 }: { name: RecordKey; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  )
}

export const RECORD_MENU: { key: RecordKey; to: string; label: string; end?: boolean }[] = [
  { key: 'journal', to: '/journal', label: '기록' },
  { key: 'places', to: '/places', label: '갈만한 곳' },
  { key: 'trips', to: '/trips', label: '여행', end: true },
]
