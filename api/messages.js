import { createMessage } from '../lib/ai.js'
import { apiHandler } from '../lib/api-handler.js'

export const maxDuration = 60
export default apiHandler(createMessage)
