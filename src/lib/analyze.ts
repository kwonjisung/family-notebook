import { supabase } from './supabase'

export type DocAnalysis = { is_document: boolean; title: string; body: string; date: string; tags: string[] }

/** 문서 사진을 Claude로 읽어 제목·핵심 내용 뽑기 (Supabase Edge Function analyze-doc) */
export async function analyzeDocs(photoIds: string[]): Promise<DocAnalysis> {
  const { data, error } = await supabase.functions.invoke('analyze-doc', { body: { photo_ids: photoIds } })
  if (error) {
    // Edge Function이 보낸 오류 메시지를 꺼내서 보여줌
    let msg = error.message
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* noop */ }
    throw new Error(msg)
  }
  return data as DocAnalysis
}
