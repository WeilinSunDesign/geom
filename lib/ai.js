// Server-only adapters. Chat defaults to OpenAI; the existing image route uses Dashscope.
import { fengShuiInput, isFengShuiAnswer } from './fengshui-prompt.js'
import {parseScan,scanInstructions} from './room-scan.js'
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function dashscopeConfig(env) {
  const apiKey = env.DASHSCOPE_API_KEY?.trim()
  if (!apiKey || apiKey === 'your_dashscope_api_key_here') {
    throw new ApiError(503, 'AI_NOT_CONFIGURED', '尚未配置百炼 API Key，请在服务端设置 DASHSCOPE_API_KEY 后重启。')
  }
  const baseUrl = (env.DASHSCOPE_BASE_URL?.trim() || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, '')
  let url
  try { url = new URL(baseUrl) } catch { /* Report a safe configuration error below. */ }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/compatible-mode/v1') {
    throw new ApiError(503, 'AI_CONFIG_INVALID', '百炼接口地址配置有误，请检查 DASHSCOPE_BASE_URL。')
  }
  return { apiKey, baseUrl, origin: url.origin }
}

function upstreamError(status, data) {
  // Inspect provider details for classification, but never return raw responses or credentials.
  const detail = `${data?.error?.code || data?.code || ''} ${data?.error?.message || data?.message || ''}`
  if (/arrear|balance|credit|quota.*exhaust|insufficient_quota/i.test(detail) || status === 402) {
    return new ApiError(402, 'AI_BALANCE_LOW', '百炼账户余额或额度不足，请在阿里云百炼控制台检查账单和额度。')
  }
  if (status === 401 || /invalid.*api.?key|invalidapikey|unauthorized/i.test(detail)) {
    return new ApiError(401, 'AI_KEY_INVALID', '百炼 API Key 无效或地域不匹配，请使用北京地域的密钥。')
  }
  if (status === 429) return new ApiError(429, 'AI_RATE_LIMITED', '请求过于频繁，请稍后重试。')
  if (status === 403 || /model.*(not exist|not found)|modelnotfound|invalidmodel/i.test(detail)) {
    return new ApiError(403, 'AI_MODEL_UNAVAILABLE', '当前密钥无法访问该模型，请检查百炼模型权限和服务端模型配置。')
  }
  if (/datainspection|contentfilter|inappropriate|ipinfringement/i.test(detail)) {
    return new ApiError(400, 'AI_CONTENT_REJECTED', '这次内容未能通过模型服务检查，请调整描述后重试。')
  }
  return new ApiError(502, 'AI_UPSTREAM_ERROR', '百炼服务暂时未能完成请求，请稍后重试；若持续失败，请检查模型配置。')
}

async function post(url, payload, apiKey, fetchImpl, timeoutMs = 60000) {
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    let data
    try { data = await response.json() } catch {
      throw upstreamError(response.status, null)
    }
    if (!response.ok || data?.error || data?.code) throw upstreamError(response.status, data)
    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new ApiError(504, 'AI_TIMEOUT', '模型响应超时，请稍后重试。')
    }
    throw new ApiError(502, 'AI_CONNECTION_ERROR', '暂时无法连接百炼服务，请检查服务器网络后重试。')
  }
}

export async function createMessage(body, { env = process.env, fetchImpl = fetch } = {}) {
  if (body?.action==='import-room') {
    const image=body.image
    if(typeof image!=='string'||image.length>850000||image.length<100||
      !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(image)) {
      throw new ApiError(400,'INVALID_REQUEST','Invalid JPEG')
    }
    const provider=env.AI_CHAT_PROVIDER?.trim().toLowerCase()||'openai'
    const scan={system:scanInstructions,max_tokens:2000,messages:[{role:'user',content:'Read this floor plan as JSON.'}]}
    let text
    if (provider==='openai') {
      scan.messages[0].content=[{type:'input_text',text:'Read this floor plan as JSON.'},{type:'input_image',image_url:image}]
      text=(await createOpenAIMessage(scan,env,fetchImpl,true)).content[0].text
    } else {
      scan.messages[0].content=[{type:'text',text:'Read this floor plan.'},{type:'image_url',image_url:{url:image}}]
      if(provider==='cloudflare') text=(await createCloudflareMessage(scan,env,fetchImpl,true)).content[0].text
      else if(provider==='dashscope') {
        const {apiKey,baseUrl}=dashscopeConfig(env)
        const result=await post(baseUrl+'/chat/completions',{
          model:env.DASHSCOPE_VISION_MODEL||'qwen-vl-plus',max_tokens:2000,
          messages:[{role:'system',content:scanInstructions},...scan.messages]
        },apiKey,fetchImpl)
        text=result?.choices?.[0]?.message?.content
      } else throw new ApiError(503,'AI_CONFIG_INVALID','Unsupported provider')
    }
    try {return {scan:parseScan(text)}}
    catch {throw new ApiError(422,'PLAN_UNREADABLE','Unreadable room plan')}
  }
  if (!body || !Array.isArray(body.messages) || !body.messages.length || body.messages.some(message =>
    !message || !['user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || !message.content.trim()
  ) || (body.system !== undefined && typeof body.system !== 'string')) {
    throw new ApiError(400, 'INVALID_REQUEST', '请提供有效的对话内容。')
  }
  // The role and topic boundary belong to the server. Caller-provided system text is ignored.
  const scoped = fengShuiInput(body)
  if (!scoped || scoped.messages.length > 41 || scoped.messages.some(message => message.content.length > 8000) ||
      scoped.messages.reduce((sum, message) => sum + message.content.length, scoped.system.length) > 48000) {
    throw new ApiError(400, 'INVALID_REQUEST', '对话内容过长或房间资料格式有误，请检查后重试。')
  }
  body = { ...body, ...scoped }
  const provider = env.AI_CHAT_PROVIDER?.trim().toLowerCase() || 'openai'
  let answer
  if (provider === 'openai') answer = await createOpenAIMessage(body, env, fetchImpl)
  else if (provider === 'cloudflare') answer = await createCloudflareMessage(body, env, fetchImpl)
  else {
    if (provider !== 'dashscope') throw new ApiError(503, 'AI_CONFIG_INVALID', 'AI_CHAT_PROVIDER 只能设置为 openai、cloudflare 或 dashscope。')
    const { apiKey, baseUrl } = dashscopeConfig(env)
    const messages = body.messages.map(({ role, content }) => ({ role, content }))
    if (body.system) messages.unshift({ role: 'system', content: body.system })
    const data = await post(`${baseUrl}/chat/completions`, {
      model: env.DASHSCOPE_CHAT_MODEL?.trim() || 'qwen-plus',
      messages,
      max_tokens: Number.isInteger(body.max_tokens) ? Math.min(2000, Math.max(1, body.max_tokens)) : 1000,
      stream: false,
      enable_thinking: false,
    }, apiKey, fetchImpl)
    const text = data?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim()) {
      throw new ApiError(502, 'AI_EMPTY_RESPONSE', '模型没有返回有效内容，请重试。')
    }
    answer = { content: [{ type: 'text', text }] }
  }
  const options=body.context?.layoutOptions
  if (options?.length) {
    const text=answer.content[0].text.trim()
    const marker=text.match(/^(?:\*\*)?\[(A|B|C|NONE)\](?:\*\*)?\s*/i)
    if (marker) {
      const index='ABC'.indexOf(marker[1].toUpperCase())
      answer.layoutIndex=index>=0 && index<options.length ? index : null
      answer.content[0].text=text.slice(marker[0].length)
    }
  }
  if (!isFengShuiAnswer(answer.content[0].text, body.context?.language)) {
    throw new ApiError(502, 'AI_OFF_TOPIC', '模型回答偏离风水主题，请重试；本次不计入提问次数。')
  }
  return answer
}

async function createCloudflareMessage(body, env, fetchImpl, vision=false) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim()
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim()
  if (!accountId || !apiToken) {
    throw new ApiError(503, 'AI_NOT_CONFIGURED', '尚未配置 Cloudflare Workers AI 账号和 API Token。')
  }
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    throw new ApiError(503, 'AI_CONFIG_INVALID', 'Cloudflare Account ID 格式有误。')
  }
  if (body.messages.length > 40 || body.messages.some(message => message.content.length > 8000) ||
      (body.system?.length || 0) > 16000 ||
      body.messages.reduce((sum, message) => sum + message.content.length, body.system?.length || 0) > 48000) {
    throw new ApiError(400, 'INVALID_REQUEST', '对话内容过长，请缩短后重试。')
  }
  const messages = body.messages.map(({ role, content }) => ({ role, content }))
  if (body.system) messages.unshift({ role: 'system', content: body.system })
  let data
  try {
    const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiToken}` },
      body: JSON.stringify({
        model: vision ? env.CLOUDFLARE_VISION_MODEL||'@cf/google/gemma-4-26b-a4b-it' : env.CLOUDFLARE_CHAT_MODEL?.trim() || '@cf/qwen/qwen3.8-27b',
        messages,
        max_completion_tokens: Number.isInteger(body.max_tokens) ? Math.min(2000, Math.max(1, body.max_tokens)) : 1000,
        ...(!vision && {reasoning_effort:'low'}),
        stream: false,
      }),
      signal: AbortSignal.timeout(60000),
    })
    try { data = await response.json() } catch { throw cloudflareError(response.status) }
    if (!response.ok || data?.error || data?.success === false) throw cloudflareError(response.status, data)
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new ApiError(504, 'AI_TIMEOUT', '模型响应超时，请稍后重试。')
    }
    throw new ApiError(502, 'AI_CONNECTION_ERROR', '暂时无法连接 Cloudflare Workers AI，请稍后重试。')
  }
  const text = data?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) {
    throw new ApiError(502, 'AI_EMPTY_RESPONSE', '模型没有返回有效内容，请重试。')
  }
  return { content: [{ type: 'text', text }] }
}

function cloudflareError(status, data) {
  const errors = Array.isArray(data?.errors) ? data.errors : []
  const codes = [data?.error?.code, data?.code, ...errors.map(error => error.code)].map(String)
  if (codes.includes('3036')) return new ApiError(429, 'AI_FREE_LIMIT_REACHED', '今日免费模型额度已用完，请明天再试。')
  if (status === 401 || status === 403) return new ApiError(401, 'AI_KEY_INVALID', 'Cloudflare API Token 无效或没有 Workers AI 权限。')
  if (status === 404 || status === 410 || codes.includes('3042') || codes.includes('5028')) {
    return new ApiError(403, 'AI_MODEL_UNAVAILABLE', '所选 Cloudflare 模型不可用，请检查模型配置。')
  }
  if (status === 429) return new ApiError(429, 'AI_RATE_LIMITED', '模型暂时繁忙，请稍后重试。')
  return new ApiError(502, 'AI_UPSTREAM_ERROR', 'Cloudflare Workers AI 暂时未能完成请求，请稍后重试。')
}

async function createOpenAIMessage(body, env, fetchImpl, vision=false) {
  const apiKey = env.OPENAI_API_KEY?.trim()
  if (!apiKey || apiKey === 'your_openai_api_key_here') {
    throw new ApiError(503, 'AI_NOT_CONFIGURED', '尚未配置 OpenAI API Key，请在服务端设置 OPENAI_API_KEY。')
  }
  // Bound public requests before they can consume paid model tokens.
  if (body.messages.length > 40 || body.messages.some(message => message.content.length > 8000) ||
      (body.system?.length || 0) > 16000 ||
      body.messages.reduce((sum, message) => sum + message.content.length, body.system?.length || 0) > 48000) {
    throw new ApiError(400, 'INVALID_REQUEST', '对话内容过长，请缩短后重试。')
  }
  const payload = {
    model: vision ? env.OPENAI_VISION_MODEL || 'gpt-4.1-mini' : env.OPENAI_CHAT_MODEL?.trim() || 'gpt-6-luna',
    instructions: body.system || undefined,
    input: body.messages.map(({ role, content }) => ({ role, content })),
    max_output_tokens: Number.isInteger(body.max_tokens) ? Math.min(2000, Math.max(1, body.max_tokens)) : 1000,
    ...(vision ? {text:{format:{type:'json_object'}}} : {reasoning:{effort:'none'},text:{verbosity:'low'}}),
    store: false,
  }
  let data
  try {
    const response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60000),
    })
    try { data = await response.json() } catch { throw openAIError(response.status) }
    if (!response.ok || data?.error) throw openAIError(response.status, data)
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new ApiError(504, 'AI_TIMEOUT', '模型响应超时，请稍后重试。')
    }
    throw new ApiError(502, 'AI_CONNECTION_ERROR', '暂时无法连接 OpenAI 服务，请稍后重试。')
  }
  if (data?.status === 'incomplete' || data?.status === 'failed') {
    throw new ApiError(502, 'AI_UPSTREAM_ERROR', '模型未能完成回答，请重试。')
  }
  const text = (data?.output || []).filter(item => item.type === 'message' && item.role === 'assistant')
    .flatMap(item => item.content || []).filter(part => part.type === 'output_text')
    .map(part => part.text).filter(part => typeof part === 'string').join('\n').trim()
  if (!text) throw new ApiError(502, 'AI_EMPTY_RESPONSE', '模型没有返回有效内容，请重试。')
  return { content: [{ type: 'text', text }] }
}

function openAIError(status, data) {
  const code = data?.error?.code || ''
  const type = data?.error?.type || ''
  if (['insufficient_quota', 'project_spend_limit_exceeded', 'billing_hard_limit_reached'].includes(code) || status === 402) {
    return new ApiError(402, 'AI_BALANCE_LOW', 'OpenAI API 额度不足，请检查项目余额与账单。')
  }
  if (status === 401 || code === 'invalid_api_key') {
    return new ApiError(401, 'AI_KEY_INVALID', 'OpenAI API Key 无效，请检查服务端密钥。')
  }
  if (status === 429) return new ApiError(429, 'AI_RATE_LIMITED', '请求过于频繁，请稍后重试。')
  if (status === 403 || code === 'model_not_found' || code === 'model_not_available' ||
      (status === 400 && type === 'invalid_request_error')) {
    return new ApiError(403, 'AI_MODEL_UNAVAILABLE', '当前项目无法使用所选模型，请检查模型权限和配置。')
  }
  if (code === 'content_policy_violation') {
    return new ApiError(400, 'AI_CONTENT_REJECTED', '这次内容未能通过模型服务检查，请调整描述后重试。')
  }
  return new ApiError(502, 'AI_UPSTREAM_ERROR', 'OpenAI 服务暂时未能完成请求，请稍后重试。')
}

export async function generateImage(body, { env = process.env, fetchImpl = fetch } = {}) {
  if (!body || typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 2100) {
    throw new ApiError(400, 'INVALID_REQUEST', '请提供 1 到 2100 字的图片描述。')
  }
  const { apiKey, origin } = dashscopeConfig(env)
  // Keep the existing endpoint's response shape. Generate exactly one image per request.
  const sizes = { '1024x1024': '1280*1280', '1792x1024': '1696*960', '1024x1792': '960*1696' }
  const size = sizes[body.size] || '1280*1280'
  const data = await post(`${origin}/api/v1/services/aigc/multimodal-generation/generation`, {
    model: 'wan2.6-t2i',
    input: { messages: [{ role: 'user', content: [{ text: body.prompt.trim() }] }] },
    parameters: { n: 1, size },
  }, apiKey, fetchImpl, 120000)
  const images = (data?.output?.choices || []).flatMap(choice => choice.message?.content || [])
    .filter(item => typeof item.image === 'string' && item.image.startsWith('https://'))
    .map(item => ({ url: item.image }))
  if (!images.length) throw new ApiError(502, 'AI_EMPTY_RESPONSE', '模型没有返回图片，请重试。')
  return { data: images }
}
