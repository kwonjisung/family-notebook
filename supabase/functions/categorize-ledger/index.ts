// 가계부: 카드·은행 내역의 가맹점/적요를 보고 항목(카테고리)을 붙여 주는 함수.
// 모델: Google Gemini (gemini-3.6-flash). 필요한 비밀값: GEMINI_API_KEY
// 로그인한 사용자만 호출 가능 (함수 기본 JWT 검사). 내역 원문은 저장하지 않고 분류 결과만 돌려줌.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const MODEL = 'gemini-3.6-flash'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
const MAX_ITEMS = 400

type Item = { text: string; amount: number; kind: 'expense' | 'income' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json({ error: 'GEMINI_API_KEY가 설정되지 않았습니다' }, 500)
    const { items, expense, income } = await req.json() as { items: Item[]; expense: string[]; income: string[] }
    if (!Array.isArray(items) || !items.length) return json({ error: 'items가 필요합니다' }, 400)
    const list = items.slice(0, MAX_ITEMS).map((it, i) => `${i}\t${it.kind === 'income' ? '입금' : '출금'}\t${Math.round(Number(it.amount) || 0)}\t${String(it.text ?? '').slice(0, 80)}`).join('\n')
    const system = `한국 가정의 가계부 도우미입니다. 카드·은행 거래 내역 한 줄마다 가장 알맞은 항목을 고릅니다.
출금(지출) 항목: ${expense.join(', ')}
입금(수입) 항목: ${income.join(', ')}
반드시 위 목록의 이름 그대로 고르고, 애매하면 "기타"를 고릅니다. 가맹점 이름으로 판단합니다(예: 이마트·쿠팡 식료품 → 식비 또는 생활용품, GS칼텍스·주차 → 교통·차량, 약국·병원 → 의료).
결과는 입력 순서대로 {"cats": ["항목", ...]} JSON 하나로만 답합니다.`
    const schema = { type: 'object', properties: { cats: { type: 'array', items: { type: 'string' } } }, required: ['cats'] }
    const call = (generationConfig: Record<string, unknown>) => fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: `번호\t구분\t금액\t내용\n${list}` }] }],
        generationConfig,
      }),
    })
    let res = await call({ responseMimeType: 'application/json', responseJsonSchema: schema })
    if (res.status === 400) res = await call({ responseMimeType: 'application/json' })
    // Gemini가 잠깐 바쁠 때(503·500) 두 번까지 다시 시도
    for (let i = 0; i < 2 && (res.status === 503 || res.status === 500); i++) {
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
      res = await call({ responseMimeType: 'application/json', responseJsonSchema: schema })
    }
    if (res.status === 400 || res.status === 403) return json({ error: 'Gemini API 키를 확인해주세요' }, 500)
    if (res.status === 429) return json({ error: '요청이 많습니다. 잠시 후 다시 시도해주세요' }, 429)
    if (!res.ok) return json({ error: res.status === 503 ? 'Gemini 서버가 잠깐 바빠요. 조금 뒤 다시 시도해주세요' : `분류 서버 오류 (${res.status})` }, 502)
    const data = await res.json()
    const text: string = (data.candidates?.[0]?.content?.parts ?? []).filter((p: { text?: string; thought?: boolean }) => p.text && !p.thought).map((p: { text: string }) => p.text).join('')
    const r = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim())
    const allowed = new Set([...expense, ...income])
    const cats = (Array.isArray(r.cats) ? r.cats : []).map((c: unknown) => (allowed.has(String(c)) ? String(c) : null))
    return json({ cats })
  } catch (e) {
    if (e instanceof SyntaxError) return json({ error: '분류 결과를 읽지 못했습니다' }, 502)
    return json({ error: String(e) }, 500)
  }
})
