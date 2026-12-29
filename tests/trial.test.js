import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {invites} from '../lib/invites.js'
import {trial, runTrial} from '../lib/trial.js'
import {localStore} from '../lib/local-store.js'

invites.push(createHash('sha256').update('TEST').digest('hex'))
const origin='https://localhost'
const activate={action:'activate',code:'test'}
const req=(cookie='',body)=>new Request(origin,{headers:{origin,cookie},method:body?'POST':'GET',body:JSON.stringify(body)})
async function setup(){
  const db=localStore()
  const cookie=(await trial(db,req('',activate))).headers.get('set-cookie').split(';')[0]
  const post=body=>trial(db,req(cookie,body))
  const state=async()=> (await post()).json()
  const run=(body={},fn=async()=>({layoutIndex:0}))=>runTrial(db,req(cookie),body,fn)
  return {db,cookie,post,state,run}
}
test('one redemption across concurrent browsers and authenticated refresh only',async()=>{
  const db=localStore()
  const res=await Promise.all([1,2].map(()=>trial(db,req('',activate))))
  assert.deepEqual(res.map(r=>r.status).sort(),[200,409])
  await assert.rejects(runTrial(db,req('bad'),{},()=>{}),{code:'TRIAL_REQUIRED'})
  const {state}=await setup()
  assert.equal((await state()).remaining,10)
})
test('independent scan, plan and chat limits, rollback on failure',async()=>{
  const {state,run}=await setup()
  const scan={action:'import-room'},plan={context:{layoutOptions:['A']}}
  await assert.rejects(run(scan,async()=>{throw Error('AI')}))
  await run(scan)
  await assert.rejects(run(scan),{code:'TRIAL_LIMIT'})
  assert.equal((await state()).remaining,10)
  await run(plan,async()=>({layoutIndex:null}))
  await run(plan);await run(plan)
  await assert.rejects(run(plan),{code:'TRIAL_LIMIT'})
  for(let i=0;i<7;i++)await run()
  assert.equal((await state()).active,false)
  await assert.rejects(run(),{code:'TRIAL_REQUIRED'})
})
test('concurrent requests cannot spend the same turn',async()=>{
  const {run,state}=await setup()
  const res=await Promise.allSettled([run(),run()])
  assert.equal(res.filter(r=>r.status==='fulfilled').length,1)
  assert.equal((await state()).remaining,9)
})
test('early end locks chat, feedback can only be submitted once',async()=>{
  const {post,run,state}=await setup()
  const feedback={action:'feedback',accuracy:4,helpful:'unused',pay:'maybe',note:''}
  assert.equal((await post(feedback)).status,409)
  await post({action:'end'})
  await assert.rejects(run(),{code:'TRIAL_REQUIRED'})
  assert.equal((await post(feedback)).status,200)
  assert.equal((await post(feedback)).status,409)
  assert.equal((await state()).submitted,true)
})
test('expiry is checked server side after 30 minutes',async t=>{
  const {run,state}=await setup()
  const expires=(await state()).expiresAt
  assert.ok(Math.abs(expires-Date.now()-1800000)<2000)
  t.mock.method(Date,'now',()=>expires)
  await assert.rejects(run(),{code:'TRIAL_REQUIRED'})
})
