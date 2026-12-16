/**
 * 앱에 저장하는 사진 크기 기준 (구글포토·직접 업로드 공통)
 * - 보기용: 긴 변 1600px. 휴대폰 화면(가로 약 1170~1290px)에서 꽉 차게 봐도 선명하고 문서 글씨도 읽힘
 * - 썸네일: 긴 변 400px. 목록·달력용
 * 브라우저가 WebP를 지원하면 WebP(같은 화질에 JPEG보다 25~35% 작음), 아니면 JPEG로 저장
 */
export const VIEW_MAX = 1600
export const THUMB_MAX = 400

export async function encode(bmp: ImageBitmap, max: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const toBlob = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality))
  const webp = await toBlob('image/webp')
  if (webp && webp.type === 'image/webp') return webp
  const jpeg = await toBlob('image/jpeg')
  if (!jpeg) throw new Error('이미지 변환 실패')
  return jpeg
}

export const extOf = (b: Blob) => (b.type === 'image/webp' ? 'webp' : 'jpg')

/** 보기용 + 썸네일 두 장 만들기 */
export async function makeVersions(source: Blob | ImageBitmap) {
  const bmp = source instanceof ImageBitmap ? source : await createImageBitmap(source, { imageOrientation: 'from-image' })
  const [view, thumb] = await Promise.all([encode(bmp, VIEW_MAX, 0.8), encode(bmp, THUMB_MAX, 0.72)])
  return { view, thumb, width: bmp.width, height: bmp.height }
}

/** 쏙(문서·사진 빠른 저장): 원본에 가까운 화질. 긴 변 3000px, 92% (장당 약 1~1.5MB) */
export const SSOK_MAX = 3000
export async function makeSsokVersions(source: Blob | ImageBitmap) {
  const bmp = source instanceof ImageBitmap ? source : await createImageBitmap(source, { imageOrientation: 'from-image' })
  const [view, thumb] = await Promise.all([encode(bmp, SSOK_MAX, 0.92), encode(bmp, THUMB_MAX, 0.72)])
  return { view, thumb, width: bmp.width, height: bmp.height }
}
