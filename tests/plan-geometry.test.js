import test from 'node:test'
import assert from 'node:assert/strict'
import { fitPosition, hitCorner, resizeCursor, resizePiece, rotatePiece, rotationGrip } from '../src/plan-geometry.js'

const piece = { x:170, y:125, w:120, h:60, roomW:460, roomH:340 }
const corners = ['nw','ne','sw','se']

test('rotation grips clear the room edges at each zoom and rotation',()=>{
  for(const zoom of [.42,1,1.55]) {
    for(const [w,h] of [[120,60],[18,18],[200,150],[60,120],[40,40]]) {
      for(const [x,y] of [[0,0],[460-w,0],[0,340-h],[460-w,340-h]]) {
        for(let rotation=0;rotation<360;rotation+=45) {
          const p = {x,y,w,h,rotation}
          const fitted = {...p,...fitPosition(p,460,340)}
          const grip = rotationGrip(fitted,460,340,zoom)
          assert.ok(Math.min(grip.x,460-grip.x,grip.y,340-grip.y)>=grip.size/2)
          assert.ok(grip.gap>0)
        }
      }
    }
  }
})

test('rotation snaps to 45° in both directions and wraps at the angle boundary',()=>{
  const original = {...piece,rotation:315}
  for(const [delta,expected] of [[45,0],[15,315],[-30,270],[90,45],[-315,0],[315,270]]) {
    const result = rotatePiece(original,delta,460,340)
    assert.equal(result.rotation,expected)
    assert.equal(result.x,original.x)
    assert.equal(result.y,original.y)
  }
})
const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-8, `${actual} != ${expected}`)

function point({x,y,w,h,rotation}, corner) {
  const a = rotation*Math.PI/180
  const u = corner.endsWith('e') ? w/2 : -w/2
  const v = corner.startsWith('s') ? h/2 : -h/2
  return [x+w/2+u*Math.cos(a)-v*Math.sin(a),y+h/2+u*Math.sin(a)+v*Math.cos(a)]
}

for(let rotation=0;rotation<360;rotation+=45) {
  const start = {...piece,rotation}
  test(`rotation ${rotation}°: each corner follows the pointer and keeps its opposite fixed`,()=>{
    for(const [i,corner] of corners.entries()) {
      const opposite = corners[3-i]
      const [x,y] = point(start,corner)
      const [ax,ay] = point(start,opposite)
      for(const [dx,dy] of [[16,-9],[-16,9],[0,20],[20,0],[-750,500],[750,-500],[ax-x,ay-y]]) {
        const result = {...start,...resizePiece(start,corner,dx,dy)}
        const [fx,fy] = point(result,opposite)
        close(fx,ax)
        close(fy,ay)
        if(Math.hypot(dx,dy)<=20) {
          const [mx,my] = point(result,corner)
          close(mx,x+dx)
          close(my,y+dy)
        }
        assert.ok(result.w>=18 && result.h>=18)
        for(const c of corners) {
          const [px,py] = point(result,c)
          assert.ok(px>=-1e-8 && py>=-1e-8 && px<=start.roomW+1e-8 && py<=start.roomH+1e-8)
        }
      }
    }
  })
  test(`rotation ${rotation}°: hit testing at multiple zoom levels and movement to room edges`,()=>{
    const item = {...start,...fitPosition({...start,x:-200,y:-10},460,340)}
    const points = corners.map(c=>point(item,c))
    const xs = points.map(p=>p[0]), ys = points.map(p=>p[1])
    close(Math.min(...xs),0)
    close(Math.min(...ys),0)
    for(const zoom of [.42,1,1.55]) {
      const rect = {left:30,top:80,width:Math.max(...xs)*zoom,height:Math.max(...ys)*zoom}
      for(const [i,[x,y]] of points.entries()) {
        assert.equal(hitCorner(item,rect,30+x*zoom,80+y*zoom,zoom),corners[i])
      }
      assert.equal(hitCorner(item,rect,30+rect.width/2,80+rect.height/2,zoom),'move')
    }
  })
}

test('side wall opening stays centred on the wall while changing length',()=>{
  const opening = {...piece,x:-51,y:92,w:90,h:16,rotation:90,isWall:true}
  const result = resizePiece(opening,'se',32,24)
  assert.equal(result.w,114)
  assert.equal(result.h,16)
  assert.equal(result.x+result.w/2,-6)
  assert.equal(result.y+result.h/2-result.w/2,55)
  assert.equal(resizeCursor(opening,'se'),'ns-resize')
})

test('resize cursors rotate together with the grips',()=>{
  assert.equal(resizeCursor({...piece,rotation:45},'nw'),'ns-resize')
  assert.equal(resizeCursor({...piece,rotation:90},'nw'),'nesw-resize')
  assert.equal(resizeCursor({...piece,rotation:135},'se'),'ew-resize')
})

test('side grips resize only on their local axis and keep the opposite edge fixed',()=>{
  for(let rotation=0;rotation<360;rotation+=45) {
    const start = {...piece,rotation}
    const c = Math.cos(rotation*Math.PI/180), s = Math.sin(rotation*Math.PI/180)
    for (const side of ['e','s']) {
      const after = {...start,...resizePiece(start,side,12*c-8*s,12*s+8*c)}
      close(after.w,start.w+(side==='e'?12:0))
      close(after.h,start.h+(side==='s'?8:0))
      for (const corner of ['nw',side==='e'?'sw':'ne']) {
        const [x,y] = point(start,corner)
        const [mx,my] = point(after,corner)
        close(mx,x)
        close(my,y)
      }
    }
  }
  assert.equal(resizeCursor({...piece,rotation:90},'e'),'ns-resize')
  assert.equal(resizeCursor({...piece,rotation:90},'s'),'ew-resize')
})
