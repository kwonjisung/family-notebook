// 기록에 붙인 문서 사진을 읽어 제목과 핵심 내용을 뽑아 주는 함수.
// 사진은 로그인한 사용자 권한으로 Storage에서 직접 읽으므로, 같은 가족의 사진만 분석할 수 있습니다.
// 분석 모델: Google Gemini (gemini-3.6-flash)
// 필요한 비밀값: GEMINI_API_KEY (Google AI Studio에서 발급 → Supabase 대시보드 > Edge Functions > Secrets)
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MAX_IMAGES = 5
const MODEL = 'gemini-3.6-flash'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`

const SYSTEM = `당신은 가족 기록장 앱의 도우미입니다. 사용자가 올린 사진이 문서(안내문, 가정통신문, 영수증, 진단서, 처방전, 계약서, 청첩장, 초대장, 예약 확인서, 성적표 등)인지 판단하고,
문서라면 가족이 나중에 다시 찾아볼 때 필요한 핵심 정보만 한국어로 정리합니다.

- title: 무엇에 관한 문서인지 한눈에 알 수 있는 30자 이내 제목 (예: "OO초 겨울방학 안내", "OO소아과 진료 영수증")
- body: 핵심만 bullet("• ")로 3~8줄. 날짜·시간·장소·금액·준비물·마감일·연락처·담당자·해야 할 일처럼 나중에 필요한 정보 위주로 쓰고, 인사말·장식 문구·법적 고지 같은 내용은 뺍니다. 문서에 없는 내용은 추측하지 않습니다. 글씨가 흐려 확실하지 않은 값은 "(확인 필요)"를 붙입니다.
- date: 문서에서 가장 중요한 날짜(행사일, 진료일, 결제일 등)를 YYYY-MM-DD로. 없으면 빈 문자열.
- tags: 분류용 짧은 태그 1~3개 (예: 학교, 병원, 영수증, 행사, 계약)
- is_document: 문서가 하나도 없고 일반 사진(풍경, 인물 등)뿐이면 false, 이때 title/body는 빈 문자열.
여러 장이면 하나의 기록으로 합쳐 정리합니다.`

const SCHEMA = {
  type: 'object',
  properties: {
    is_document: { type: 'boolean' },
    title: { type: 'string' },
    body: { type: 'string' },
    date: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['is_document', 'title', 'body', 'date', 'tags'],
  additionalProperties: false,
}

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다' }, 500)

    const { photo_ids } = await req.json() as { photo_ids: string[] }
    if (!Array.isArray(photo_ids) || !photo_ids.length) return json({ error: 'photo_ids가 필요합니다' }, 400)

    // 사용자 본인 권한으로 조회 → RLS가 다른 가족의 사진을 막음
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: photos, error } = await sb.from('photo_refs').select('id, full_path, thumb_path, mime_type')
      .in('id', photo_ids.slice(0, MAX_IMAGES))
    if (error) return json({ error: error.message }, 400)

    const images: { inlineData: { mimeType: string; data: string } }[] = []
    for (const p of photos ?? []) {
      const [bucket, path] = p.full_path ? ['photos', p.full_path] : ['thumbs', p.thumb_path]
      if (!path) continue
      const file = await sb.storage.from(bucket).download(path)
      if (file.error || !file.data) continue
      const type = file.data.type === 'image/webp' || path.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
      images.push({ inlineData: { mimeType: type, data: toBase64(await file.data.arrayBuffer()) } })
    }
    if (!images.length) return json({ error: '분석할 사진을 불러오지 못했습니다' }, 400)

    const call = (generationConfig: Record<string, unknown>) => fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [...images, { text: '이 사진을 기록으로 정리해 주세요. JSON으로만 답하세요.' }] }],
        generationConfig,
      }),
    })
    // JSON 스키마 강제 → 지원하지 않는 형식이면 JSON 출력만 요청하고 다시 시도
    let res = await call({ responseMimeType: 'application/json', responseJsonSchema: SCHEMA })
    if (res.status === 400) res = await call({ responseMimeType: 'application/json' })
    // Gemini가 잠깐 바쁠 때(503·500) 두 번까지 다시 시도
    for (let i = 0; i < 2 && (res.status === 503 || res.status === 500); i++) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
      res = await call({ responseMimeType: 'application/json', responseJsonSchema: SCHEMA })
    }
    if (res.status === 400 || res.status === 403) {
      const t = await res.text()
      return json({ error: t.includes('API key') ? 'Gemini API 키가 올바르지 않습니다' : `분석 요청 오류: ${t.slice(0, 200)}` }, 500)
    }
    if (res.status === 429) return json({ error: '무료 사용량을 넘었거나 요청이 많습니다. 잠시 후 다시 시도해주세요' }, 429)
    if (!res.ok) return json({ error: res.status === 503 ? 'Gemini 서버가 잠깐 바빠요. 조금 뒤 다시 눌러주세요' : `분석 서버 오류 (${res.status})` }, 502)

    const data = await res.json()
    const cand = data.candidates?.[0]
    if (!cand || cand.finishReason === 'SAFETY' || data.promptFeedback?.blockReason) return json({ error: '이 사진은 분석할 수 없습니다' }, 422)
    const text: string = (cand.content?.parts ?? []).filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought).map((p: { text: string }) => p.text).join('')
    const raw = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim()
    const r = JSON.parse(raw)
    const result = {
      is_document: Boolean(r.is_document),
      title: String(r.title ?? ''),
      body: String(r.body ?? ''),
      date: String(r.date ?? ''),
      tags: Array.isArray(r.tags) ? r.tags.map(String).slice(0, 5) : [],
    }
    return json({ ...result, usage: data.usageMetadata ?? null })
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: '분석 결과를 읽지 못했습니다. 다시 시도해주세요' }, 502)
    return json({ error: String(e) }, 500)
  }
})
