import { getUser } from '@netlify/identity'
import { ApiError } from '../../lib/ai.js'
import { redeemCode } from '../../lib/usage.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405)
  if (process.env.KANKAN_ACCESS_ENABLED !== 'true') return json({ error: { code: 'NOT_ENABLED' } }, 503)
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new ApiError(403, 'INVALID_REQUEST', '请求来源无效。')
    const user = await getUser()
    if (!user?.id) throw new ApiError(401, 'LOGIN_REQUIRED', '请先登录。')
    const body = await request.json()
    const usage = await redeemCode(user.id, body?.code)
    return json(usage)
  } catch (error) {
    if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message } }, error.status)
    return json({ error: { code: 'INTERNAL_ERROR', message: '暂时无法兑换，请稍后重试。' } }, 500)
  }
}

export const config = { path: '/api/redeem' }
