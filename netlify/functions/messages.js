import {createMessage,ApiError} from '../../lib/ai.js'
import {runTrial} from '../../lib/trial.js'
import {getStore} from '@netlify/blobs'

export default async function handler(request){
  if(request.method!=='POST')return new Response(null,{status:405})
  try{
    const body=await request.json()
    const store=getStore({name:'kankan-trial-v1',consistency:'strong'})
    return Response.json(await runTrial(store,request,body,()=>createMessage(body,{env:process.env})),{headers:{'Cache-Control':'no-store'}})
  }catch(e){
    const error=e instanceof ApiError?e:{status:e instanceof SyntaxError?400:500,code:'INVALID_REQUEST'}
    return Response.json({error:{code:error.code,message:error.message}},{status:error.status})
  }
}
export const config={path:'/api/messages'}
