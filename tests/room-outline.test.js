import test from 'node:test'
import assert from 'node:assert/strict'
import {area,arrange,bounds,contained,cutCorner,fitInPlan,handleLocations,insertBay,makePlan,preset,scaleOutline,shiftWall,snapOpening,validOutline} from '../src/room-outline.js'

const rect=preset('rect',460,340)
const l=preset('L',460,340)
const u=preset('U',460,340)
const door={w:90,h:16,type:'door',isWall:true,x:220,y:-14,edge:0}

test('each of the four corners can be cut and the scale controls follow real wall edges',()=>{
  for(let index=0;index<4;index++) {
    const points=cutCorner(rect,index)
    assert.equal(points.length,6)
    assert.equal(area(points),area(rect)-90*90)
    const plan=makePlan(points)
    const anchors=handleLocations(plan,460,340)
    assert.ok(points.includes(anchors.corner))
    assert.ok(contained({x:459,y:anchors.rightY,w:1,h:1},plan))
    assert.ok(contained({x:anchors.bottomX,y:339,w:1,h:1},plan))
  }
  assert.equal(cutCorner(l,2),null)
})

test('room presets have clockwise walls and the correct usable area',()=>{
  assert.equal(area(rect),460*340)
  assert.equal(area(l),460*340-147*109)
  assert.equal(area(u),460*340-166*109)
  for (const p of [rect,l,u]) assert.ok(validOutline(p))
})
test('insets and extensions are relative to each wall including closing edge',()=>{
  for(let i=0;i<4;i++) {
    const cut=insertBay(rect,i,1), bay=insertBay(rect,i,-1)
    assert.ok(validOutline(cut) && area(cut)<area(rect))
    assert.ok(validOutline(bay) && area(bay)>area(rect))
    const b=bounds(bay)
    assert.deepEqual(bounds(scaleOutline(bay,b.w,b.h)),{x:0,y:0,w:b.w,h:b.h})
    assert.equal(area(scaleOutline(bay,b.w,b.h)),area(bay))
  }
})
test('moving a shared edge keeps the polygon closed and prevents inverted or crossing walls',()=>{
  const next=shiftWall(l,2,10)
  assert.equal(area(next),area(l)+1470)
  assert.equal(shiftWall(l,2,110),null)
  assert.equal(shiftWall(l,3,-400),null)
  assert.equal(shiftWall(rect,0,-180),null)
  assert.equal(shiftWall(rect,1,-260),null)
  assert.equal(shiftWall(u,2,215),null)
  assert.equal(insertBay(insertBay(rect,0,1),1,1),null)
})
test('a piece spanning a recess cannot straddle the void, even if all its corners fit',()=>{
  const plan=makePlan(u)
  const desk={x:80,y:20,w:300,h:55}
  assert.equal(contained(desk,plan),false)
  assert.deepEqual(fitInPlan(desk,plan),{...desk,y:109})
  assert.equal(fitInPlan({...desk,w:470},plan),null)
  for(const rotation of [0,45,90,135,180,225,270,315]) {
    const original={x:410,y:240,w:90,h:65,rotation}
    const fitted=fitInPlan(original,makePlan(l))
    assert.ok(contained(fitted,makePlan(l)))
    assert.equal(fitted.w,original.w)
    assert.equal(fitted.h,original.h)
  }
})
test('doors attach to the vertical and horizontal faces of an L shape',()=>{
  const plan=makePlan(l)
  const v=snapOpening(door,313,285,plan)
  assert.equal(v.rotation,90)
  assert.equal(v.edge,3)
  assert.equal(v.x+door.w/2,321)
  const h=snapOpening(door,387,232,plan)
  assert.equal(h.edge,2)
  assert.equal(h.y,231)
  assert.equal(h.flip,true)
  assert.equal(snapOpening({...door,w:150},313,285,plan).edge,4)
})
test('reflow preserves dimensions, follows moving walls and rejects an impossible layout',()=>{
  const lamp={type:'lamp',x:415,y:270,w:30,h:30}
  const plan=makePlan(l)
  const fitted=arrange([lamp,door],plan)
  assert.ok(contained(fitted[0],plan))
  assert.equal(fitted[1].w,90)
  const moved=shiftWall(l,2,-45)
  const opening={...door,...snapOpening(door,387,232,plan)}
  assert.equal(arrange([opening],makePlan(moved),undefined,true)[0].y,186)
  assert.equal(arrange([{...lamp,w:450,h:300}],plan),null)
})
test('an interior wall cannot carry an opening longer than its fitted length',()=>{
  const wall={type:'iwall',id:'partition',x:0,y:310,w:460,h:14}
  const plan=makePlan(l)
  assert.equal(arrange([wall,{...door,wallId:wall.id,wallOffset:280,w:400}],plan),null)
  const result=arrange([wall,{...door,wallId:wall.id,wallOffset:280}],plan)
  assert.equal(result[0].w,313)
  assert.equal(result[1].wallOffset,223)
})
