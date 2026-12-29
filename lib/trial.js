import {createHash,randomBytes} from 'node:crypto'
import {invites,owner} from './invites.js'
import {ApiError} from './ai.js'

const hash=s=>createHash('sha256').update(String(s)).digest('hex')
const random=()=>randomBytes(32).toString('hex')
const fail=(code,status=409)=>{throw new ApiError(status,code,code)}
const active=s=>!s.ended && s.remaining>0 && s.expiresAt>Date.now()
const status=s=>s?{
  sessionId:s.id,active:active(s),submitted:!!s.feedback,remaining:s.remaining,
  scans:s.scans,plans:s.plans,expiresAt:s.expiresAt,now:Date.now()
}:{active:false}
const busy=s=>s.pending?.until>Date.now()
const read=(db,key)=>db.getWithMetadata(key,{type:'json'})
async function session(db,req){
  const match=req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-kankan=([a-f0-9]{64})\.([a-f0-9]{64})(?:;|$)/)
  if(!match||!invites.includes(match[1]))return
  const key=match[1], row=await read(db,key)
  if(row?.data.token!==hash(match[2]))return
  return {key,s:row.data,etag:row.etag}
}
async function save(db,{key,s,etag}){
  if(!(await db.setJSON(key,s,{onlyIfMatch:etag})).modified)fail('TRIAL_BUSY')
}
function origin(req){
  if(req.headers.get('origin')!==new URL(req.url).origin) fail('INVALID_REQUEST',403)
}
export async function trial(db,req){
  const reply=(data,cookie)=>Response.json(data,{headers:{'Cache-Control':'private, no-store',...(cookie?{'Set-Cookie':cookie}:{})}})
  try{
    if(req.method==='GET')return reply(status((await session(db,req))?.s))
    if(req.method!=='POST')fail('INVALID_REQUEST',405)
    origin(req)
    const b=await req.json()
    if(b.action==='report'){
      if(hash(b.secret)!==owner)fail('INVALID_REQUEST',403)
      const rows=await Promise.all(invites.map(async(key,i)=>{
        const s=(await read(db,key))?.data
        return s&&{number:i+1,test:i>=20,started:new Date(s.expiresAt-1800000),turns:10-s.remaining,scans:1-s.scans,plans:2-s.plans,feedback:s.feedback}
      }))
      return reply({rows:rows.filter(Boolean)})
    }
    const row=await session(db,req)
    if(b.action==='activate'){
      const key=hash(String(b.code).trim().toUpperCase())
      if(!invites.includes(key))fail('INVALID_CODE')
      if(row&&active(row.s)){
        if(row.key===key)return reply(status(row.s))
        fail('TRIAL_BUSY')
      }
      const token=random()
      const s={id:random().slice(0,20),token:hash(token),expiresAt:Date.now()+1800000,remaining:10,scans:1,plans:2}
      if(!(await db.setJSON(key,s,{onlyIfNew:true})).modified)fail('INVALID_CODE')
      return reply(status(s),'__Host-kankan='+key+'.'+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400')
    }
    if(!row)fail('TRIAL_REQUIRED',401)
    const {s}=row
    if(busy(s))fail('TRIAL_BUSY')
    if(b.action==='end')s.ended=true
    else if(b.action==='feedback'){
      if(active(s)||s.feedback)fail('INVALID_REQUEST')
      const {accuracy,helpful,pay,note}=b
      if(![1,2,3,4,5].includes(accuracy)||!['yes','no','unused'].includes(helpful)||!['yes','no','maybe'].includes(pay)||typeof note!=='string'||note.length>1000)fail('INVALID_REQUEST',400)
      s.feedback={accuracy,helpful,pay,note,at:new Date().toISOString()}
    }else fail('INVALID_REQUEST',400)
    await save(db,row)
    return reply(status(s))
  }catch(e){
    return Response.json({error:e instanceof ApiError?e.code:'TRIAL_ERROR'},{status:e instanceof ApiError?e.status:500,headers:{'Cache-Control':'no-store'}})
  }
}
export async function runTrial(db,req,body,generate){
  origin(req)
  const row=await session(db,req)
  if(!row||!active(row.s))fail('TRIAL_REQUIRED',403)
  const {s}=row
  const scan=body?.action==='import-room', plan=!scan&&!!body?.context?.layoutOptions?.length
  if(busy(s))fail('TRIAL_BUSY')
  if(scan&&!s.scans||plan&&!s.plans)fail('TRIAL_LIMIT')
  const id=random()
  s.pending={id,until:Date.now()+120000}
  await save(db,row)
  let answer
  try{
    answer=await generate()
  }finally{
    const current=await read(db,row.key)
    const state=current.data
    if(state.pending?.id!==id)fail('TRIAL_BUSY')
    delete state.pending
    if(answer){
      if(scan)state.scans--
      else state.remaining--
      if(plan&&answer.layoutIndex!==null)state.plans--
    }
    await save(db,{key:row.key,s:state,etag:current.etag})
  }
  return answer
}
