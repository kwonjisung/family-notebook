/**
 * 서버 작업 진행 표시: 실제 진행률을 알 수 없는 한 번짜리 요청이라
 * 경과 시간으로 막대를 채우고(끝나기 전엔 95%를 넘지 않음) 단계 이름을 차례로 보여줌.
 * 예상보다 오래 걸리면 "서버가 바빠 다시 시도 중"이라고 알려 멈춘 게 아님을 보여줌.
 */
import { useEffect, useState } from 'react'

export default function TaskProgress({ steps, expected, title }: { steps: string[]; expected: number; title?: string }) {
  const [t, setT] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const id = setInterval(() => setT((Date.now() - start) / 1000), 200)
    return () => clearInterval(id)
  }, [])
  const pct = Math.min(95, 100 * (1 - Math.exp(-t / expected)))
  const step = Math.min(steps.length - 1, Math.floor((pct / 95) * steps.length))
  const slow = t > expected * 2.2
  return (
    <div className="tprog" role="status" aria-live="polite">
      {title && <p className="tprog-title">{title}</p>}
      <div className="tprog-bar"><span style={{ width: `${pct}%` }} /></div>
      <div className="tprog-meta"><b>{steps[step]}…</b><span>{Math.floor(t)}초</span></div>
      <ol className="tprog-steps">
        {steps.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{i < step ? '✓' : i === step ? '●' : '○'} {s}</li>)}
      </ol>
      {slow && <p className="hint">평소보다 오래 걸리고 있어요. AI 서버가 바쁘면 자동으로 다시 시도해요. 멈춘 건 아니에요.</p>}
    </div>
  )
}
