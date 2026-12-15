import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError } from '../lib/ai.js'
import { codeHash, redeemCode, reserveQuestion, refundQuestion, usageFor } from '../lib/usage.js'

function memoryDatabase({ freeUsed = 0, bonus = 0, code = null } = {}) {
  const state = { freeUsed, bonus, claimedBy: null, codeHash: code && codeHash(code), transaction: null }
  const client = {
    async query(sql, args = []) {
      if (sql === 'BEGIN') { state.transaction = { ...state }; return { rows: [], rowCount: 0 } }
      if (sql === 'ROLLBACK') { if (state.transaction) Object.assign(state, state.transaction); state.transaction = null; return { rows: [], rowCount: 0 } }
      if (sql === 'COMMIT') { state.transaction = null; return { rows: [], rowCount: 0 } }
      if (sql.includes('SELECT free_used, bonus_remaining')) return { rows: [{ free_used: state.freeUsed, bonus_remaining: state.bonus }], rowCount: 1 }
      if (sql.includes('SET free_used = free_used + 1')) state.freeUsed++
      if (sql.includes('SET free_used = GREATEST')) state.freeUsed = Math.max(0, state.freeUsed - 1)
      if (sql.includes('SET bonus_remaining = bonus_remaining - 1')) state.bonus--
      if (sql.includes('SET bonus_remaining = bonus_remaining + 1')) state.bonus++
      if (sql.includes('SET bonus_remaining = bonus_remaining + 20')) state.bonus += 20
      if (sql.includes('UPDATE kankan_trial_codes')) {
        if (state.codeHash !== args[1] || state.claimedBy) return { rows: [], rowCount: 0 }
        state.claimedBy = args[0]
        return { rows: [], rowCount: 1 }
      }
      return { rows: [], rowCount: 1 }
    },
    release() {},
  }
  return { state, connect: async () => client, query: (...args) => client.query(...args) }
}

test('three free successful reservations, then a one-time code adds twenty', async () => {
  const db = memoryDatabase({ code: 'KANKAN1234567890' })
  assert.deepEqual(await usageFor('user-1', db), { freeRemaining: 3, bonusRemaining: 0, totalRemaining: 3 })
  for (let n = 0; n < 3; n++) assert.equal(await reserveQuestion('user-1', db), 'free')
  await assert.rejects(reserveQuestion('user-1', db), error => error instanceof ApiError && error.code === 'QUESTION_LIMIT_REACHED')
  assert.deepEqual(await redeemCode('user-1', 'kankan-1234-5678-90', db), { freeRemaining: 0, bonusRemaining: 20, totalRemaining: 20 })
  await assert.rejects(redeemCode('user-2', 'KANKAN1234567890', db), error => error instanceof ApiError && error.code === 'INVALID_CODE')
  assert.equal(await reserveQuestion('user-1', db), 'bonus')
  assert.equal((await usageFor('user-1', db)).totalRemaining, 19)
})

test('failed model requests can refund their reserved question', async () => {
  const db = memoryDatabase()
  const kind = await reserveQuestion('user-1', db)
  assert.equal((await usageFor('user-1', db)).freeRemaining, 2)
  await refundQuestion('user-1', kind, db)
  assert.equal((await usageFor('user-1', db)).freeRemaining, 3)
})
