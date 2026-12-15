import { generateImage, ApiError } from '../../lib/ai.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: '请使用 POST 请求。' } }, 405)
  try {
    return json(await generateImage(await request.json(), { env: process.env }))
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: { code: 'INVALID_REQUEST', message: '请求格式有误。' } }, 400)
    if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message } }, error.status)
    return json({ error: { code: 'INTERNAL_ERROR', message: '服务暂时不可用，请稍后重试。' } }, 500)
  }
}

export const config = { path: '/api/generate-image' }
