import { getUser } from '@netlify/identity'
import { usageFor } from '../../lib/usage.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export default async function handler(request) {
  if (request.method !== 'GET') return json({ error: { code: 'METHOD_NOT_ALLOWED' } }, 405)
  if (process.env.KANKAN_ACCESS_ENABLED !== 'true') return json({ enabled: false })
  try {
    const user = await getUser()
    if (!user?.id) return json({ enabled: true, signedIn: false })
    return json({ enabled: true, signedIn: true, email: user.email, ...(await usageFor(user.id)) })
  } catch { return json({ error: { code: 'INTERNAL_ERROR' } }, 500) }
}

export const config = { path: '/api/usage' }
