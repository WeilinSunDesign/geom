const errors = {
  TRIAL_REQUIRED:['Session expired.','本次体验已结束。'],
  TRIAL_LIMIT:['Allowance exhausted.','该功能的体验次数已用完。'],
  TRIAL_BUSY:['Please wait for the previous request.','请等待上一次请求完成。'],
  PLAN_UNREADABLE: ['Crop to one room and try a clearer top-down plan.', '未能识别，请裁剪到一个房间，换用清晰的俯视平面图。'],
  LOGIN_REQUIRED: ['Sign in to get 3 free questions.', '请先登录，领取 3 次免费提问。'],
  QUESTION_LIMIT_REACHED: ['Your free questions are used up. Redeem a trial code.', '免费提问已用完，请兑换内测试用码。'],
  INVALID_CODE: ['Invalid or already used trial code.', '试用码无效或已使用。'],
  AI_NOT_CONFIGURED: ['AI is not configured yet. Ask the site owner to configure the model service.', 'AI 服务尚未配置，请联系网站管理员。'],
  AI_CONFIG_INVALID: ['The AI service configuration needs to be corrected by the site owner.', 'AI 服务配置有误，请联系网站管理员检查。'],
  AI_BALANCE_LOW: ['The AI service has run out of credit. Ask the site owner to check the account.', 'AI 服务额度不足，请联系网站管理员。'],
  AI_KEY_INVALID: ['The AI credential is invalid. Ask the site owner to check it.', 'AI 密钥无效，请联系网站管理员。'],
  AI_FREE_LIMIT_REACHED: ['Today’s free AI allowance is used up. Please try again tomorrow.', '今天的免费模型额度已用完，请明天再试。'],
  AI_MODEL_UNAVAILABLE: ['The selected AI model is unavailable. Ask the site owner to check model access.', '当前 AI 模型不可用，请检查模型名称和访问权限。'],
  AI_RATE_LIMITED: ['Too many requests. Please wait a moment and try again.', '请求过于频繁，请稍后重试。'],
  AI_CONTENT_REJECTED: ['The AI service could not accept this content. Please rephrase your request.', '这次内容未能通过模型服务检查，请调整描述后重试。'],
  AI_TIMEOUT: ['The AI response timed out. Please try again.', 'AI 响应超时，请稍后重试。'],
  INVALID_REQUEST: ['The request is invalid or too large. Please shorten it and try again.', '请求无效或内容过长，请缩短后重试。'],
  AI_EMPTY_RESPONSE: ['The AI returned no answer. Please try again.', 'AI 未返回有效内容，请重试。'],
  AI_OFF_TOPIC: ['The AI answer drifted away from feng shui. Please try again; this question was not counted.', 'AI 回答偏离风水主题，请重试；本次不计入提问次数。'],
  AI_CONNECTION_ERROR: ['Could not connect to the AI service. Please try again later.', '暂时无法连接 AI 服务，请稍后重试。'],
  AI_UPSTREAM_ERROR: ['The AI service is temporarily unavailable. Please try again later.', 'AI 服务暂时不可用，请稍后重试。'],
}

export async function requestChat(payload, language, fetchImpl = fetch) {
  return (await requestAdvice(payload,language,fetchImpl)).text
}

export async function requestAdvice(payload, language, fetchImpl = fetch) {
  const data=await requestData(payload,language,fetchImpl)
  const text = data?.content?.[0]?.text
  if (typeof text !== 'string' || !text.trim()) throw new Error(errors.AI_EMPTY_RESPONSE[language==='zh'?1:0])
  return {text,layoutIndex:data.layoutIndex}
}

export async function requestScan(image,language) {
  const data=await requestData({action:'import-room',image},language,fetch)
  if (!data?.scan) throw new Error(errors.PLAN_UNREADABLE[language==='zh'?1:0])
  return data.scan
}

async function requestData(payload,language,fetchImpl) {
  const message = code => (errors[code] || errors.AI_UPSTREAM_ERROR)[language === 'zh' ? 1 : 0]
  let response
  try {
    response = await fetchImpl('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(65000),
    })
  } catch (error) {
    throw new Error(message(['TimeoutError', 'AbortError'].includes(error.name) ? 'AI_TIMEOUT' : 'AI_CONNECTION_ERROR'))
  }
  let data
  try { data = await response.json() } catch { throw new Error(message('AI_UPSTREAM_ERROR')) }
  if (!response.ok || data?.error) {
    const code=data?.error?.code
    throw Object.assign(new Error(message(code)),{code})
  }
  return data
}
