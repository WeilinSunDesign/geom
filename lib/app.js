import express from 'express'
import messages from '../api/messages.js'
import generateImage from '../api/generate-image.js'

export function createApiApp() {
  const app = express()
  app.use('/api', express.json({ limit: '1mb' }))
  app.all('/api/messages', messages)
  app.all('/api/generate-image', generateImage)
  app.use('/api', (error, req, res, next) => {
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'INVALID_REQUEST', message: '请求内容过大，请缩短对话后重试。' } })
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: '请求格式有误。' } })
    }
    next(error)
  })
  return app
}
