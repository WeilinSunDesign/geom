import { randomBytes } from 'node:crypto'
import { getConnectionString } from '@netlify/database'
import pg from 'pg'
import { codeHash } from '../lib/usage.js'

const count = Number(process.argv[2] || 10)
if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('Count must be 1–100')
const pool = new pg.Pool({ connectionString: getConnectionString(), max: 1 })
try {
  const codes = []
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(10).toString('hex').toUpperCase()
    const code = `KK-${raw.slice(0, 5)}-${raw.slice(5, 10)}-${raw.slice(10, 15)}-${raw.slice(15)}`
    await pool.query('INSERT INTO kankan_trial_codes (code_hash) VALUES ($1)', [codeHash(code)])
    codes.push(code)
  }
  // These codes are shown once to the owner; the database stores only hashes.
  console.log(codes.join('\n'))
} finally { await pool.end() }
