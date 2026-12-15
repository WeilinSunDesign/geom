import { createMessage, ApiError } from '../../lib/ai.js'
import { getUser } from '@netlify/identity'
import { reserveQuestion, refundQuestion, usageFor } from '../../lib/usage.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: '请使用 POST 请求。' } }, 405)
  let userId
  let reservation
  try {
    if (process.env.KANKAN_ACCESS_ENABLED === 'true') {
      if (request.headers.get('origin') !== new URL(request.url).origin) throw new ApiError(403, 'INVALID_REQUEST', '请求来源无效。')
      const user = await getUser()
      if (!user?.id) throw new ApiError(401, 'LOGIN_REQUIRED', '请先登录后提问。')
      userId = user.id
    }
    const body = await request.json()
    if (userId) reservation = await reserveQuestion(userId)
    const answer = await createMessage(body, { env: process.env })
    reservation = null
    if (!userId) return json(answer)
    try { return json({ ...answer, usage: await usageFor(userId) }) }
    catch { return json(answer) }
  } catch (error) {
    if (reservation) {
      try { await refundQuestion(userId, reservation) } catch { /* Avoid revealing database details. */ }
    }
    if (error instanceof SyntaxError) return json({ error: { code: 'INVALID_REQUEST', message: '请求格式有误。' } }, 400)
    if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message } }, error.status)
    return json({ error: { code: 'INTERNAL_ERROR', message: '服务暂时不可用，请稍后重试。' } }, 500)
  }
}

export const config = { path: '/api/messages' }
