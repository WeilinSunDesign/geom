import test from 'node:test'
import assert from 'node:assert/strict'
import { requestChat } from '../src/chat-api.js'

const payload = { system: 'Reply in Chinese.', messages: [{ role: 'user', content: '分析我的房间' }] }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

test('chat sends a same-origin request and returns only successful assistant text', async () => {
  const result = await requestChat(payload, 'zh', async (url, options) => {
    assert.equal(url, '/api/messages')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers['Content-Type'], 'application/json')
    assert.equal(options.headers.Authorization, undefined)
    assert.deepEqual(JSON.parse(options.body), payload)
    assert.ok(options.signal instanceof AbortSignal)
    return json({ content: [{ type: 'text', text: '保持门口通畅。' }] })
  })
  assert.equal(result, '保持门口通畅。')
})

test('provider errors reject with localized guidance rather than raw provider messages', async t => {
  const codes = ['AI_NOT_CONFIGURED', 'AI_KEY_INVALID', 'AI_BALANCE_LOW', 'AI_FREE_LIMIT_REACHED', 'AI_RATE_LIMITED', 'AI_TIMEOUT', 'AI_MODEL_UNAVAILABLE']
  for (const code of codes) {
    await t.test(code, async () => {
      let english
      for (const lang of ['en', 'zh']) {
        await assert.rejects(requestChat(payload, lang, async () => json({ error: { code, message: 'RAW_PROVIDER_SECRET' } }, 503)), error => {
          assert.ok(error instanceof Error)
          assert.ok(!error.message.includes('RAW_PROVIDER_SECRET'))
          if (lang === 'en') {
            english = error.message
            assert.match(error.message, /[a-z]/i)
          } else {
            assert.notEqual(error.message, english)
            assert.match(error.message, /[\u4e00-\u9fff]/)
          }
          return true
        })
      }
    })
  }
})

test('even HTTP 200 error envelopes are rejected, never returned as assistant text', async () => {
  await assert.rejects(requestChat(payload, 'zh', async () => json({ error: { code: 'AI_BALANCE_LOW' }, content: [{ text: 'not an answer' }] })), /额度不足/)
})

test('unexpected upstream failures remain localized and safe', async () => {
  await assert.rejects(requestChat(payload, 'zh', async () => json({ error: { code: 'UNKNOWN', message: 'secret' } }, 500)), /暂时不可用/)
  await assert.rejects(requestChat(payload, 'en', async () => new Response('<html>Gateway failure</html>', { status: 502 })), /temporarily unavailable/)
  await assert.rejects(requestChat(payload, 'zh', async () => { throw new TypeError('fetch failed') }), /暂时无法连接/)
  await assert.rejects(requestChat(payload, 'en', async () => { throw new DOMException('Timeout', 'TimeoutError') }), /timed out/)
})

test('empty and malformed success responses reject with readable feedback', async () => {
  for (const response of [{}, { content: [] }, { content: [{ text: '' }] }, { content: [{ text: 42 }] }]) {
    await assert.rejects(requestChat(payload, 'zh', async () => json(response)), /未返回有效内容/)
  }
  await assert.rejects(requestChat(payload, 'zh', async () => json(null)), /未返回有效内容|暂时不可用/)
})
