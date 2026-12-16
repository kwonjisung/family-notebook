// 가계부: PDF 명세서나 영수증·내역 캡처 사진을 읽어 거래 내역 목록으로 만들어 주는 함수.
// 모델: Google Gemini (gemini-3.6-flash). 필요한 비밀값: GEMINI_API_KEY
// 로그인한 사용자만 호출 가능 (함수 기본 JWT 검사). 파일은 저장하지 않고 읽은 결과만 돌려줌.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MODEL = 'gemini-3.6-flash'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
const OK_MIME = /^(application\/pdf|image\/(jpeg|png|webp))$/
const MAX_FILES = 10

type FileIn = { mime: string; data: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다' }, 500)
    const { files, expense, income, today } = await req.json() as { files: FileIn[]; expense: string[]; income: string[]; today?: string }
    const list = (Array.isArray(files) ? files : []).filter((f) => OK_MIME.test(f?.mime) && typeof f.data === 'string').slice(0, MAX_FILES)
    if (!list.length) return json({ error: 'PDF나 사진 파일이 필요합니다' }, 400)

    const system = `한국 가정의 가계부 도우미입니다. 올라온 파일(카드 명세서 PDF, 은행 거래내역, 영수증 사진, 결제 문자·앱 화면 캡처 등)에서 거래를 하나씩 뽑습니다.
- date: 거래일 YYYY-MM-DD. 연도가 없으면 오늘(${today ?? ''})을 기준으로 가장 가까운 과거 연도.
- kind: 돈이 나가면 "expense", 들어오면 "income". 카드 취소·환불은 "income".
- amount: 원 단위 양의 정수(쉼표·원 표시 없이). 할부는 이번 달 청구 금액이 있으면 그 금액.
- memo: 가맹점·적요 이름 (40자 이내).
- method: 카드/계좌/현금 중 알 수 있으면 짧게, 모르면 빈 문자열.
- card: 그 거래에 찍힌 카드·계좌 표시를 파일에 적힌 그대로 (예: "본인790", "가족123", "신한카드(1234)", "국민 체크 5678"). 없으면 빈 문자열.
- category: 지출이면 [${expense.join(', ')}] 중 하나, 수입이면 [${income.join(', ')}] 중 하나. 애매하면 "기타".
영수증 한 장은 합계 금액으로 거래 1건입니다(품목별로 나누지 않음). 합계·소계·이월·한도·포인트 같은 줄은 거래가 아니므로 뺍니다. 파일에 없는 거래는 만들지 않습니다.
거래가 없으면 rows를 빈 배열로 하고 note에 이유를 씁니다.`
    const schema = {
      type: 'object',
      properties: {
        rows: { type: 'array', items: { type: 'object', properties: {
          date: { type: 'string' }, kind: { type: 'string', enum: ['expense', 'income'] }, amount: { type: 'number' },
          memo: { type: 'string' }, method: { type: 'string' }, category: { type: 'string' }, card: { type: 'string' },
        }, required: ['date', 'kind', 'amount', 'memo', 'method', 'category', 'card'] } },
        note: { type: 'string' },
      },
      required: ['rows', 'note'],
    }
    const parts = [...list.map((f) => ({ inlineData: { mimeType: f.mime, data: f.data } })), { text: '이 파일들의 거래 내역을 JSON으로만 정리해 주세요.' }]
    const call = (generationConfig: Record<string, unknown>) => fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig }),
    })
    let res = await call({ responseMimeType: 'application/json', responseJsonSchema: schema })
    if (res.status === 400) res = await call({ responseMimeType: 'application/json' })
    // Gemini가 잠깐 바쁠 때(503·500) 두 번까지 다시 시도
    for (let i = 0; i < 2 && (res.status === 503 || res.status === 500); i++) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
      res = await call({ responseMimeType: 'application/json', responseJsonSchema: schema })
    }
    if (res.status === 400 || res.status === 403) {
      const t = await res.text()
      return json({ error: t.includes('API key') ? 'Gemini API 키를 확인해주세요' : `파일을 읽지 못했어요: ${t.slice(0, 160)}` }, 500)
    }
    if (res.status === 413) return json({ error: '파일이 너무 커요. 페이지를 나눠서 올려주세요' }, 413)
    if (res.status === 429) return json({ error: '요청이 많습니다. 잠시 후 다시 시도해주세요' }, 429)
    if (!res.ok) return json({ error: res.status === 503 ? 'Gemini 서버가 잠깐 바빠요. 조금 뒤 다시 시도해주세요' : `분석 서버 오류 (${res.status})` }, 502)

    const data = await res.json()
    const text: string = (data.candidates?.[0]?.content?.parts ?? []).filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought).map((p: { text: string }) => p.text).join('')
    const r = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim())
    const rows = (Array.isArray(r.rows) ? r.rows : []).map((x: Record<string, unknown>) => {
      const kind = x.kind === 'income' ? 'income' : 'expense'
      const cats = kind === 'income' ? income : expense
      return {
        date: String(x.date ?? ''), kind, amount: Math.abs(Math.round(Number(x.amount) || 0)),
        memo: String(x.memo ?? '').slice(0, 60), method: String(x.method ?? '') || null,
        card: String(x.card ?? '').trim().slice(0, 30) || undefined,
        category: cats.includes(String(x.category)) ? String(x.category) : null,
      }
    }).filter((x: { date: string; amount: number }) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.amount > 0)
    return json({ rows, note: String(r.note ?? '') })
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: '분석 결과를 읽지 못했어요. 다시 시도해주세요' }, 502)
    return json({ error: String(e) }, 500)
  }
})
