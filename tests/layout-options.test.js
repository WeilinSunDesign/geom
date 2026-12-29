import test from 'node:test'
import assert from 'node:assert/strict'
import {absoluteItem,canPlaceLayout,layoutOptions} from '../src/layout-options.js'
import {arrange,makePlan,preset} from '../src/room-outline.js'
import {createMessage} from '../lib/ai.js'
import {requestAdvice} from '../src/chat-api.js'

const pieces=[
  {id:'1',type:'bed',x:0,y:58,w:200,h:150},
  {id:'2',type:'desk',x:330,y:0,w:120,h:60},
  {id:'3',type:'plant',x:396,y:278,w:40,h:40},
  {id:'4',type:'wardrobe',x:400,y:112,w:60,h:120},
  {id:'5',type:'door',isWall:true,x:220,y:-14,w:90,h:16,edge:0},
  {id:'6',type:'window',isWall:true,x:176,y:340,w:150,h:16,edge:2},
].map(p=>({...p,rotation:0,color:'#ab39c1'}))
const rect=makePlan(preset('rect',460,340))

for (const shape of ['rect','L','U']) test('proposals preserve objects, openings and outline in '+shape,()=>{
  const plan=makePlan(preset(shape,460,340))
  const start=arrange(pieces,plan)
  const copy=structuredClone(start)
  const options=layoutOptions(start,plan,'优化卧室布局')
  assert.deepEqual(start,copy)
  assert.ok(options.length && options.length<=3)
  for(const {items,changes} of options) {
    assert.ok(canPlaceLayout(items,plan))
    assert.equal(items.length,start.length)
    assert.ok(changes.length>=1)
    items.forEach((it,i)=>{
      assert.deepEqual(it,{...start[i],x:it.x,y:it.y})
      if(it.isWall) assert.deepEqual(it,start[i])
    })
  }
})

test('desk and sleep questions prioritise different changes',()=>{
  assert.equal(layoutOptions(pieces,rect,'工作')[0].changes[0].to.type,'desk')
  assert.equal(layoutOptions(pieces,rect,'better sleep')[0].changes[0].to.type,'bed')
  assert.deepEqual(layoutOptions(pieces,rect,'不要移动家具'),[])
  assert.deepEqual(layoutOptions([],rect,'优化房间'),[])
})

test('overlap, door swing and impossible layouts are rejected',()=>{
  const box={type:'plant',x:230,y:12,w:45,h:45,id:'p'}
  assert.equal(canPlaceLayout([...pieces,box],rect),false)
  assert.equal(canPlaceLayout([box,{...box,id:'q'}],rect),false)
  assert.deepEqual(layoutOptions([{...box,w:460,h:340},pieces[4]],rect,'优化'),[])
  const tilted={...box,x:0,y:0,rotation:45}
  assert.equal(canPlaceLayout([tilted],rect),false)
  const fixed={...box,type:'custom',x:240,y:120}
  const options=layoutOptions([...pieces,fixed],rect,'优化')
  assert.ok(options.length)
  assert.equal(options[0].items.at(-1),fixed)
})

test('partition openings are drawn at their offset, and kept clear on both sides',()=>{
  const wall={id:'w',type:'iwall',x:210,y:10,w:14,h:300}
  const door={...pieces[4],wallId:'w',wallOffset:100}
  const opening=absoluteItem(door,[wall,door])
  assert.equal(opening.rotation,90)
  assert.equal(opening.y+opening.h/2,155)
  for(const x of [150,245]) assert.equal(canPlaceLayout([wall,door,{...pieces[2],x,y:120}],rect),false)
})

test('one model call selects an existing layout without exposing protocol markers',async()=>{
  const payload={context:{language:'zh',layoutOptions:['床移向西侧','书桌移近窗边']},messages:[{role:'user',content:'书桌怎么摆？'}]}
  const env={AI_CHAT_PROVIDER:'cloudflare',CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'test-only'}
  let calls=0
  for (const [marker,index] of [['[B]',1],['[NONE]',null],['[C]',null],['',undefined]]) {
    const response=await requestAdvice(payload,'zh',async(_url,opts)=>{
      const answer=await createMessage(JSON.parse(opts.body),{env,fetchImpl:async(_,config)=>{
        calls++
        const {messages}=JSON.parse(config.body)
        assert.match(messages[0].content,/方案标记/)
        assert.match(messages[1].content,/\[B\] 书桌移近窗边/)
        return Response.json({choices:[{message:{content:marker+'\n书桌宜近窗。'}}]})
      }})
      return Response.json(answer)
    })
    assert.equal(response.layoutIndex,index)
    assert.equal(response.text.trim(),'书桌宜近窗。')
  }
  assert.equal(calls,4)
  for (const invalid of [['a','b','c','d'],['x'.repeat(901)],[{}]]) {
    await assert.rejects(createMessage({...payload,context:{layoutOptions:invalid}},{env,fetchImpl:()=>assert.fail()}),{code:'INVALID_REQUEST'})
  }
})
