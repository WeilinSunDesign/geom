import { createHash } from 'node:crypto'
import { getConnectionString } from '@netlify/database'
import pg from 'pg'
import { ApiError } from './ai.js'

let pool
function database() {
  if (!pool) pool = new pg.Pool({ connectionString: getConnectionString(), max: 5 })
  return pool
}

export function codeHash(code) {
  const normalized = typeof code === 'string' ? code.trim().toUpperCase().replace(/[\s-]/g, '') : ''
  if (!/^[A-Z0-9]{12,32}$/.test(normalized)) throw new ApiError(400, 'INVALID_CODE', '试用码格式不正确。')
  return createHash('sha256').update(normalized).digest('hex')
}

export async function usageFor(userId, db = database()) {
  const { rows } = await db.query('SELECT free_used, bonus_remaining FROM kankan_usage WHERE user_id = $1', [userId])
  const usage = rows[0] || { free_used: 0, bonus_remaining: 0 }
  return { freeRemaining: 3 - usage.free_used, bonusRemaining: usage.bonus_remaining,
    totalRemaining: 3 - usage.free_used + usage.bonus_remaining }
}

export async function reserveQuestion(userId, db = database()) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    await client.query('INSERT INTO kankan_usage (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId])
    const { rows } = await client.query('SELECT free_used, bonus_remaining FROM kankan_usage WHERE user_id = $1 FOR UPDATE', [userId])
    const current = rows[0]
    if (current.free_used < 3) {
      await client.query('UPDATE kankan_usage SET free_used = free_used + 1 WHERE user_id = $1', [userId])
      await client.query('COMMIT')
      return 'free'
    }
    if (current.bonus_remaining > 0) {
      await client.query('UPDATE kankan_usage SET bonus_remaining = bonus_remaining - 1 WHERE user_id = $1', [userId])
      await client.query('COMMIT')
      return 'bonus'
    }
    await client.query('ROLLBACK')
    throw new ApiError(402, 'QUESTION_LIMIT_REACHED', '免费提问已用完，请兑换内测试用码。')
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Connection may have failed. */ }
    throw error
  } finally { client.release() }
}

export async function refundQuestion(userId, kind, db = database()) {
  if (kind === 'free') {
    await db.query('UPDATE kankan_usage SET free_used = GREATEST(0, free_used - 1) WHERE user_id = $1', [userId])
  } else if (kind === 'bonus') {
    await db.query('UPDATE kankan_usage SET bonus_remaining = bonus_remaining + 1 WHERE user_id = $1', [userId])
  }
}

export async function redeemCode(userId, code, db = database()) {
  const hash = codeHash(code)
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    await client.query('INSERT INTO kankan_usage (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId])
    const { rowCount } = await client.query('UPDATE kankan_trial_codes SET claimed_by = $1, claimed_at = NOW() WHERE code_hash = $2 AND claimed_by IS NULL', [userId, hash])
    if (!rowCount) throw new ApiError(400, 'INVALID_CODE', '试用码无效或已被使用。')
    await client.query('UPDATE kankan_usage SET bonus_remaining = bonus_remaining + 20 WHERE user_id = $1', [userId])
    await client.query('COMMIT')
    return usageFor(userId, db)
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
}
