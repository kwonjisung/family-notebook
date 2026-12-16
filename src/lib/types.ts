export type Family = { id: string; name: string; invite_code: string }
export type Membership = { family_id: string; user_id: string; role: string; display_name: string | null }

export type Person = {
  id: string; family_id: string; name: string; relation: string | null
  birthday: string | null; birthday_lunar: boolean; blood_type: string | null
  phone: string | null; health_notes: string | null; notes: string | null; photo_id: string | null
}
export type Anniversary = { id: string; family_id: string; title: string; date: string; yearly: boolean; show_years?: boolean }
/** "결혼기념일 10주년" (show_years가 켜져 있고 1년 이상 지났을 때만) */
export const annivTitle = (a: Anniversary, date: string) => {
  const n = Number(date.slice(0, 4)) - Number(a.date.slice(0, 4))
  return a.show_years && n > 0 ? `${a.title} ${n}주년` : a.title
}

export type PhotoRef = {
  id: string; family_id: string; google_media_id: string | null; taken_at: string | null
  source?: 'google' | 'upload' | 'ssok'; full_path?: string | null
  filename: string | null; mime_type: string | null; width: number | null; height: number | null
  thumb_path: string | null
}
export type AlbumLink = { id: string; family_id: string; title: string; url: string; note: string | null }

export type Entry = {
  id: string; family_id: string; date: string; title: string; body: string | null
  tags: string[]; person_ids: string[]; photo_ids: string[]
}

export type Trip = {
  id: string; family_id: string; title: string; destination: string | null
  start_date: string | null; end_date: string | null; notes: string | null; album_link_id: string | null
  person_ids?: string[]
}
export type TripItemKind = 'schedule' | 'stay' | 'transport' | 'checklist' | 'expense'
export type TripItem = {
  id: string; family_id: string; trip_id: string; kind: TripItemKind; day: string | null
  time: string | null; title: string; detail: string | null; amount: number | null; done: boolean
}

export type Photobook = {
  id: string; family_id: string; title: string; description: string | null
  trip_id: string | null; album_link_id: string | null
}
export type PhotobookPage = {
  id: string; family_id: string; photobook_id: string; position: number; photo_id: string; caption: string | null
}

export type EventKind = 'event' | 'plan' | 'hospital' | 'school' | 'etc'
export type FamilyEvent = {
  id: string; family_id: string; title: string; kind: EventKind
  start_date: string; end_date: string | null; time: string | null; location: string | null
  person_ids: string[]; notes: string | null
}
