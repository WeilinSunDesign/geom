import test from 'node:test'
import assert from 'node:assert/strict'
import {createMessage} from '../lib/ai.js'
import {parseScan} from '../lib/room-scan.js'
import {importPlan} from '../src/import-plan.js'

const raw={room:true,width:460,height:340,measured:false,outline:[[0,0],[1000,0],[1000,600],[700,600],[700,1000],[0,1000]],
  items:[{type:'bed',box:[0,0,350,500],rotation:90},{type:'door',box:[400,0,600,0]},
    {type:'window',box:[1000,0,1000,400]},{type:'script',box:[0,0,100,100]}]}
test('plush toys survive scan parsing and import',()=>{
  const scan=parseScan(JSON.stringify({...raw,items:[{type:'jellycat',box:[100,100,160,180],rotation:90}]}))
  const {items}=importPlan(scan,460,340)
  assert.equal(items[0].type,'jellycat')
  assert.equal(items[0].rotation,90)
})
const image='data:image/jpeg;base64,/9j/'+'a'.repeat(100)
const payload={action:'import-room',image}
const env={OPENAI_API_KEY:'mock'}
test('scan accepts a JPEG and sends a separate multimodal request without history',async()=>{
  const result=await createMessage({...payload,messages:[{content:'private-chat-sentinel'}]},{env,fetchImpl:async(_,opts)=>{
    const body=JSON.parse(opts.body)
    assert.equal(body.store,false)
    assert.equal(body.input.length,1)
    assert.equal(body.input[0].content[1].image_url,image)
    assert.ok(!opts.body.includes('private-chat-sentinel'))
    return Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(raw)}]}]})
  }})
  assert.equal(result.scan.skipped,1)
  assert.equal(result.scan.items.length,3)
})
test('rejects external URLs, oversized data and unrecognized photos',async()=>{
  for(const input of ['https://invalid/image',image+'x'.repeat(850000),null]){
    await assert.rejects(createMessage({...payload,image:input},{env,fetchImpl:()=>assert.fail()}),{code:'INVALID_REQUEST'})
  }
  await assert.rejects(createMessage(payload,{env,fetchImpl:async()=>Response.json({
    output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'{"room":false}'}]}]
  })}),{code:'PLAN_UNREADABLE'})
})
test('scale correction respects angle, L-shaped walls and side openings',()=>{
  const scan=parseScan(JSON.stringify(raw))
  assert.equal(importPlan(scan,0,300),null)
  const plan=importPlan(scan,500,400)
  assert.equal(plan.points.length,6)
  const [bed,door,window]=plan.items
  assert.equal(bed.w,200)
  assert.equal(bed.h,175)
  assert.equal(bed.rotation,90)
  assert.equal(door.w,100)
  assert.equal(window.rotation,90)
  assert.equal(window.w,160)
  assert.equal(window.edge,1)
})
test('bad contours are flagged when converted to a rectangle',()=>{
  const scan=parseScan(JSON.stringify({...raw,outline:[[0,0],[900,0],[1000,1000],[0,1000]]}))
  assert.equal(importPlan(scan,460,340).simplified,true)
})
