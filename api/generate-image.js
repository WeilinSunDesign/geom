import { generateImage } from '../lib/ai.js'
import { apiHandler } from '../lib/api-handler.js'

export const maxDuration = 120
export default apiHandler(generateImage)
