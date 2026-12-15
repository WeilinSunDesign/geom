import { config } from 'dotenv'
import { fileURLToPath } from 'node:url'

// Server-side only. Existing deployment environment variables take precedence.
config({
  path: ['.env.local', '.env'].map(name => fileURLToPath(new URL(`../${name}`, import.meta.url))),
  quiet: true,
})
