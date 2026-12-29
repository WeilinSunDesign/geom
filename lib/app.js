import express from 'express'
import {localStore} from './local-store.js'
import {trial,runTrial} from './trial.js'
import {createMessage,ApiError} from './ai.js'

export function createApiApp() {
  const app = express()
  app.use('/api', express.json({ limit: '1mb' }))
  const db=localStore()
  const web=req=>new Request(req.protocol+'://'+req.get('host')+req.path,{
    method:req.method,headers:req.headers,body:req.method==='POST'?JSON.stringify(req.body):undefined
  })
  app.all('/api/trial',async(req,res)=>{
    const response=await trial(db,web(req))
    response.headers.forEach((value,key)=>res.set(key,value))
    res.status(response.status).send(await response.text())
  })
  app.post('/api/messages',async(req,res)=>{
    try{
      res.json(await runTrial(db,web(req),req.body,()=>createMessage(req.body,{env:process.env})))
    }catch(error){
      res.status(error instanceof ApiError?error.status:500).json({error:{code:error.code}})
    }
  })
  app.all('/api/generate-image',(_req,res)=>res.sendStatus(403))
  app.use('/api', (error, req, res, next) => {
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'INVALID_REQUEST', message: '请求内容过大，请缩短对话后重试。' } })
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: '请求格式有误。' } })
    }
    next(error)
  })
  return app
}
