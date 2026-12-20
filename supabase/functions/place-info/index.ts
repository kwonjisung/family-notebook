// 갈만한 곳: 장소 이름·핵심만 받아 구글 검색(Gemini 검색 연결)으로 찾아 주는 함수.
//  - mode 'search': 후보 장소 몇 개 (이 장소가 맞나요? 확인용)
//  - mode 'detail': 확인한 장소의 주소·연락처·영업시간·핵심 정보 + 출처
// 후보 찾기: 비밀값 KAKAO_REST_KEY가 있으면 카카오 로컬 검색(정확한 주소·전화), 없으면 Gemini.
// 세부 정리: Google Gemini (gemini-3.6-flash) + google_search 도구. 검색 한도(무료 키는 0)에 걸리면
//   검색 없이 AI 지식으로 정리하고 grounded:false 로 알려줌. 필요한 비밀값: GEMINI_API_KEY
// 로그인한 사용자만 호출 가능 (함수 기본 JWT 검사). 아무것도 저장하지 않고 결과만 돌려줌.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MODEL = 'gemini-3.6-flash'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
const CATEGORIES = ['맛집', '카페', '놀거리', '여행지', '숙소', '쇼핑', '병원', '기타']
// 세부 종류 (앱 src/lib/places.ts PLACE_KINDS와 같게)
const KINDS: Record<string, string[]> = {
  놀거리: ['과학관', '미술관·박물관', '실내 놀이·스포츠', '체험·공방', '테마파크·동물원', '공연·축제'],
  여행지: ['바다·해변', '공원·산책', '전망·탈것', '산·계곡·숲', '거리·시장', '명소·유적'],
  맛집: ['한식', '중식', '일식', '양식', '고기', '해산물', '분식·간식'],
  카페: ['베이커리', '디저트', '뷰 카페', '키즈 카페'],
  숙소: ['호텔·리조트', '펜션·풀빌라', '캠핑·글램핑'],
}
const KIND_GUIDE = Object.entries(KINDS).map(([c, ks]) => `${c}: ${ks.join('·')}`).join(' / ')

const str = { type: 'string' }
const SEARCH_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: str, category: { type: 'string', enum: CATEGORIES }, region: str, address: str, summary: str },
        required: ['name', 'address'],
      },
    },
  },
  required: ['candidates'],
}
const DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    name: str, category: { type: 'string', enum: CATEGORIES }, kind: str, region: str, address: str, phone: str, hours: str, website: str,
    summary: str, highlights: { type: 'array', items: str }, tips: str, tags: { type: 'array', items: str },
  },
  required: ['name', 'address'],
}

const SEARCH_SYSTEM = `한국 가족이 "나중에 갈만한 곳"을 저장하도록 돕는 장소 찾기 도우미입니다.
사용자가 적은 장소 이름이나 핵심 단어로 구글 검색을 해서 실제로 있는 장소 후보를 찾습니다.
- 가장 맞을 것 같은 장소부터 최대 5곳. 확실히 하나면 1곳만.
- 같은 이름의 지점이 여럿이면 지점마다 따로 (예: 본점, 강남점).
- name: 정식 상호/장소 이름(지점명 포함), category: ${CATEGORIES.join('·')} 중 하나, region: 시·구·동 같은 짧은 지역, address: 도로명 주소, summary: 어떤 곳인지 한 줄(25자 안팎).
- 검색에서 확인한 것만 적고 지어내지 않습니다. 모르는 칸은 빈 문자열.
- 폐업한 곳은 빼거나 summary에 "폐업"이라고 적습니다.
결과는 {"candidates":[...]} JSON 하나로만 답합니다.`

const DETAIL_SYSTEM = `한국 가족이 "나중에 갈만한 곳"을 저장하도록 돕는 도우미입니다.
주어진 장소 하나를 구글 검색으로 찾아, 방문 계획에 필요한 정보를 한국어로 짧게 정리합니다.
- name: 정식 이름(지점명 포함), category: ${CATEGORIES.join('·')} 중 하나, region: 짧은 지역(예: 강릉 강문동)
- kind: 세부 종류. 종류별로 이 중 가장 맞는 하나 (${KIND_GUIDE}). 목록에 맞는 게 없으면 4~6자 짧은 말로 (예: 수족관, 키즈풀)
- address: 도로명 주소, phone: 대표 전화(여러 개면 하나), website: 공식 홈페이지나 공식 SNS 주소(없으면 빈 문자열)
- hours: 영업/운영 시간과 휴무일, 브레이크타임을 한두 줄로 (예: "매일 10:00~21:00, 화요일 휴무")
- summary: 어떤 곳인지 한두 문장
- highlights: 핵심 정보 3~6개 짧은 문장. 맛집·카페면 대표 메뉴와 가격대, 놀거리·여행지면 볼거리·입장료·추천 연령, 숙소면 객실·부대시설 같은 것
- tips: 주차, 예약 필요 여부, 웨이팅, 아이 동반·유모차, 반려동물 등 알아둘 점을 짧게
- tags: 2~5개 짧은 태그 (예: 아이랑, 주차가능, 오션뷰)
검색에서 확인한 것만 적고, 확인 못 한 칸은 빈 문자열(또는 빈 배열)로 둡니다. 지어내지 않습니다.
결과는 JSON 하나로만 답합니다.`

// 검색 한도로 검색 없이 답할 때 덧붙이는 지시
const NO_SEARCH = `
지금은 검색을 쓸 수 없습니다. 널리 알려져 확실한 사실만 적고, 주소·전화·영업시간이 확실하지 않으면 빈 문자열로 둡니다.`

type Part = { text?: string; thought?: boolean }

// 카카오 로컬 키워드 검색 → 후보. 카테고리 그룹 코드를 우리 분류로
const KAKAO_CAT: Record<string, string> = { FD6: '맛집', CE7: '카페', AD5: '숙소', AT4: '여행지', CT1: '놀거리', HP8: '병원', PM9: '병원', MT1: '쇼핑', CS2: '쇼핑' }
async function kakaoSearch(key: string, q: string) {
  const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?size=5&query=${encodeURIComponent(q)}`, { headers: { Authorization: `KakaoAK ${key}` } })
  if (!res.ok) throw new Error(`kakao ${res.status}`)
  const d = await res.json() as { documents: Record<string, string>[] }
  return d.documents.map((x) => ({
    name: x.place_name, category: KAKAO_CAT[x.category_group_code] ?? '기타',
    region: (x.address_name ?? '').split(' ').slice(1, 3).join(' '),
    address: x.road_address_name || x.address_name || '', phone: x.phone ?? '',
    summary: (x.category_name ?? '').split(' > ').slice(-2).join(' · '), map_url: (x.place_url ?? '').replace(/^http:/, 'https:'),
    lat: Number(x.y) || null, lng: Number(x.x) || null,
  }))
}

// 주소(또는 이름)를 좌표로: 카카오 주소 검색 → 안 되면 키워드 검색
async function kakaoGeocode(key: string, address: string, name: string) {
  const h = { headers: { Authorization: `KakaoAK ${key}` } }
  if (address) {
    const r = await fetch(`https://dapi.kakao.com/v2/local/search/address.json?size=1&query=${encodeURIComponent(address)}`, h)
    if (r.ok) {
      const d = await r.json() as { documents: { x: string; y: string }[] }
      if (d.documents[0]) return { lat: Number(d.documents[0].y), lng: Number(d.documents[0].x) }
    }
  }
  const q = [name, address].filter(Boolean).join(' ')
  if (!q) return null
  const r = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?size=1&query=${encodeURIComponent(q)}`, h)
  if (!r.ok) throw new Error(`kakao ${r.status}`)
  const d = await r.json() as { documents: { x: string; y: string }[] }
  return d.documents[0] ? { lat: Number(d.documents[0].y), lng: Number(d.documents[0].x) } : null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json() as { mode: 'search' | 'detail' | 'geocode'; query?: string; name?: string; address?: string; hint?: string }
    // 지도 보기: 저장한 장소들의 좌표 (최대 50곳)
    if (body.mode === 'geocode') {
      const key = Deno.env.get('KAKAO_REST_KEY')
      if (!key) return json({ error: 'KAKAO_REST_KEY가 설정되지 않았습니다' }, 500)
      const items = (Array.isArray((body as { items?: unknown }).items) ? (body as { items: { id: string; name?: string; address?: string }[] }).items : []).slice(0, 50)
      const out: { id: string; lat: number; lng: number }[] = []
      for (const it of items) {
        try {
          const c = await kakaoGeocode(key, String(it.address ?? '').slice(0, 200), String(it.name ?? '').slice(0, 100))
          if (c) out.push({ id: it.id, ...c })
        } catch (e) { console.log('geocode 실패', String(e)) }
      }
      return json({ coords: out })
    }
    const detail = body.mode === 'detail'
    const clip = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n)
    let prompt: string
    if (detail) {
      const name = clip(body.name, 100)
      if (!name) return json({ error: '장소 이름이 필요합니다' }, 400)
      prompt = `장소: ${name}\n주소: ${clip(body.address, 200) || '(모름)'}${body.hint ? `\n사용자 메모: ${clip(body.hint, 200)}` : ''}`
    } else {
      const q = clip(body.query, 200)
      if (!q) return json({ error: '찾을 장소를 적어주세요' }, 400)
      prompt = `찾을 장소: ${q}`
      const kakaoKey = Deno.env.get('KAKAO_REST_KEY')
      if (kakaoKey) {
        try { return json({ candidates: await kakaoSearch(kakaoKey, q), source: 'kakao', grounded: true }) }
        catch (e) { console.log('kakao failed, Gemini로 대신', String(e)) }
      }
    }
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다' }, 500)
    const system = detail ? DETAIL_SYSTEM : SEARCH_SYSTEM
    const schema = detail ? DETAIL_SCHEMA : SEARCH_SCHEMA
    // useSearch=false: 검색 한도(429)에 걸렸을 때 검색 없이 AI 지식만으로 한 번 더 (결과에 grounded:false)
    // 함수 전체 제한(약 150초) 안에 끝나도록: 요청 하나는 최대 55초, 전체는 100초 안에서만 다시 시도
    const started = Date.now()
    const left = () => 100_000 - (Date.now() - started)
    const call = async (generationConfig: Record<string, unknown>, useSearch = true): Promise<Response> => {
      const ms = Math.min(55_000, left())
      if (ms < 5_000) return new Response('time budget used', { status: 504 })
      try {
        return await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(ms),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: useSearch ? system : system + NO_SEARCH }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
            // 생각 단계를 줄여 응답을 빠르게 (장소 정리는 깊은 추론이 필요 없음)
            generationConfig: { ...generationConfig, ...(Object.keys(generationConfig).length ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) },
          }),
        })
      } catch (e) {
        console.log('Gemini 응답 시간 초과', String(e))
        return new Response('timeout', { status: 504 })
      }
    }
    // Gemini가 잠깐 바쁘거나(503·500) 응답이 늦을 때(504) 두 번까지 다시 시도
    const send = async (cfg: Record<string, unknown>, search: boolean) => {
      let r = await call(cfg, search)
      for (let i = 0; i < 2 && (r.status === 503 || r.status === 500 || r.status === 504) && left() > 15_000; i++) {
        await new Promise((ok) => setTimeout(ok, 2000 * (i + 1)))
        r = await call(cfg, search)
      }
      return r
    }
    const structured = { responseMimeType: 'application/json', responseJsonSchema: schema }
    let useSearch = true
    let res = await send(structured, true)
    // 검색 도구와 JSON 형식 지정을 같이 못 쓰는 경우엔 글로 받아서 JSON만 꺼냄
    if (res.status === 400) res = await send({}, true)
    if (res.status === 429) {
      console.log('검색 연결 한도 429 → 검색 없이:', (await res.text()).slice(0, 200))
      useSearch = false
      res = await send(structured, false)
      if (res.status === 400) res = await send({}, false)
    }
    if (res.status === 400 || res.status === 403) {
      const t = await res.text()
      return json({ error: 'Gemini 요청이 거절됐어요 (API 키 확인 필요)', detail: t.slice(0, 300) }, 500)
    }
    if (res.status === 429) return json({ error: 'AI 사용 한도에 걸렸어요. 잠시 후 다시 시도해주세요', detail: (await res.text()).slice(0, 300) }, 429)
    if (res.status === 504) return json({ error: 'AI 응답이 너무 늦어요. 조금 뒤 다시 시도해주세요' }, 504)
    if (!res.ok) return json({ error: res.status === 503 ? 'Gemini 서버가 잠깐 바빠요. 조금 뒤 다시 시도해주세요' : `검색 서버 오류 (${res.status})` }, 502)
    const data = await res.json()
    const cand = data.candidates?.[0]
    const text: string = (cand?.content?.parts ?? []).filter((p: Part) => p.text && !p.thought).map((p: Part) => p.text).join('')
    const m = text.replace(/```(?:json)?/g, '').match(/\{[\s\S]*\}/)
    if (!m) return json({ error: '장소 정보를 찾지 못했어요. 이름을 조금 더 자세히 적어 보세요' }, 502)
    const r = JSON.parse(m[0])
    const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(s).filter(Boolean) : [])
    const cat = (v: unknown) => (CATEGORIES.includes(s(v)) ? s(v) : '기타')
    if (!detail) {
      const candidates = (Array.isArray(r.candidates) ? r.candidates : []).slice(0, 5)
        .map((c: Record<string, unknown>) => ({ name: s(c.name), category: cat(c.category), region: s(c.region), address: s(c.address), summary: s(c.summary) }))
        .filter((c: { name: string }) => c.name)
      return json({ candidates, source: 'gemini', grounded: useSearch })
    }
    // 출처: 검색 연결 결과의 웹 문서 (최대 5개)
    const seen = new Set<string>()
    const sources = ((cand?.groundingMetadata?.groundingChunks ?? []) as { web?: { uri?: string; title?: string } }[])
      .map((g) => g.web).filter((w): w is { uri: string; title?: string } => !!w?.uri)
      .filter((w) => { const k = w.title ?? w.uri; if (seen.has(k)) return false; seen.add(k); return true })
      .slice(0, 5).map((w) => ({ title: w.title ?? '', url: w.uri }))
    let website = s(r.website)
    if (website && !/^https?:\/\//.test(website)) website = 'https://' + website
    return json({
      name: s(r.name), category: cat(r.category), kind: s(r.kind), region: s(r.region), address: s(r.address), phone: s(r.phone),
      hours: s(r.hours), website, summary: s(r.summary), highlights: arr(r.highlights).slice(0, 8), tips: s(r.tips),
      tags: arr(r.tags).slice(0, 6), sources, grounded: useSearch,
    })
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: '장소 정보를 읽지 못했어요. 다시 시도해주세요' }, 502)
    return json({ error: String(e) }, 500)
  }
})
