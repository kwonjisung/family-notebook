// 브라우저에서 구글포토 baseUrl을 직접 받을 수 없을 때(CORS) 대신 받아 주는 프록시.
// 배포: supabase functions deploy photo-thumb
// 구글 이미지 서버 주소만 허용해서 다른 곳으로 요청을 보내는 데 악용되지 않게 합니다.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { url, token } = await req.json()
    const host = new URL(url).hostname
    if (!/(^|\.)googleusercontent\.com$/.test(host)) {
      return new Response('host not allowed', { status: 400, headers: cors })
    }
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return new Response(`upstream ${res.status}`, { status: 502, headers: cors })
    return new Response(res.body, {
      headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') ?? 'image/jpeg' },
    })
  } catch (e) {
    return new Response(String(e), { status: 400, headers: cors })
  }
})
