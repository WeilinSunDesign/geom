import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {createRequire} from 'node:module'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'

const bundle=buildSync({entryPoints:['src/PlanFurniture.jsx'],bundle:true,write:false,
  platform:'node',format:'cjs',jsx:'automatic',external:['react','react/*']})
const mod={exports:{}}
new Function('module','require',bundle.outputFiles[0].text)(mod,createRequire(import.meta.url))
const draw=(type,w,h,vertical=false)=>renderToStaticMarkup(createElement(mod.exports.default,{item:{type,w,h},vertical}))
const parts=(html,part)=>html.split('data-part="'+part+'"').length-1

test('Jellycat plushies stay proportional and group along either axis',()=>{
  for(const [w,h,n] of [[24,24,1],[48,24,2],[24,72,3]]){
    assert.equal(parts(draw('jellycat',w,h),'plush'),n)
  }
})

test('seats follow width and pillows follow the headboard',()=>{
  for(const [w,n] of [[90,1],[119,1],[120,2],[160,2],[190,3],[240,3],[265,4]]) {
    assert.equal(parts(draw('sofa',w,85),'seat'),n)
  }
  for(const [h,n] of [[90,1],[120,1],[135,2],[180,2]]) {
    assert.equal(parts(draw('bed',200,h),'pillow'),n)
  }
})
test('desk modules, wardrobe doors and window panes respond to size',()=>{
  assert.equal(parts(draw('desk',80,55),'drawer'),0)
  assert.equal(parts(draw('desk',120,60),'drawer'),1)
  assert.equal(parts(draw('desk',190,65),'chair'),2)
  assert.equal(parts(draw('wardrobe',60,180),'panel'),3)
  assert.match(draw('window',150,16,true),/viewBox="0 0 16 150"/)
  assert.match(draw('window',150,16),/M75 2V14/)
})
test('every plan symbol renders at extreme aspect ratios with no negative sizes',()=>{
  for(const type of ['sofa','desk','bed','wardrobe','plant','lamp','mirror','crystal','jellycat','door','window','iwall','custom']) {
    for(const [w,h] of [[18,18],[18,340],[460,18],[126.5,65.5]]) {
      const html=draw(type,w,h)
      assert.ok(html.includes('viewBox="0 0 '+w+' '+h+'"'))
      assert.doesNotMatch(html,/NaN|Infinity|(?:width|height|rx|r)="-|preserveAspectRatio="none"/)
    }
  }
})
