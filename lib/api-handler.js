import { ApiError } from './ai.js'

export function apiHandler(action) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: { code: 'METHOD_NOT_ALLOWED', message: '请使用 POST 请求。' } })
    }
    try {
      return res.json(await action(req.body))
    } catch (error) {
      const known = error instanceof ApiError
      return res.status(known ? error.status : 500).json({ error: {
        code: known ? error.code : 'INTERNAL_ERROR',
        message: known ? error.message : '服务暂时不可用，请稍后重试。',
      } })
    }
  }
}
