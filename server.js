import './lib/load-env.js'
import { createApiApp } from './lib/app.js'

const PORT = process.env.PORT || 3001
const app = createApiApp()
app.listen(PORT, () => console.log(`API server running on http://localhost:${PORT}`))
