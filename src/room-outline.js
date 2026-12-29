// Clockwise in screen coordinates, measured at the inside face of each wall.
export const roomLimits = {minW:240,minH:160,maxW:640,maxH:480}
const between = (n,lo,hi)=>Math.max(lo,Math.min(n,hi))
const seq = values=>[...new Set(values)].sort((a,b)=>a-b)
export function bounds(points) {
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y)
  const x=Math.min(...xs), y=Math.min(...ys)
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y}
}
export function area(points) {
  return points.reduce((sum,a,i)=>{
    const b=points[(i+1)%points.length]
    return sum+a.x*b.y-a.y*b.x
  },0)/2
}
export function preset(kind,w,h) {
  const x=Math.round(w*.32), y=Math.round(h*.32)
  const route = kind==='L' ? [[0,0],[w,0],[w,h-y],[w-x,h-y],[w-x,h],[0,h]]
    : kind==='U' ? [[0,0],[x,0],[x,y],[w-x,y],[w-x,0],[w,0],[w,h],[0,h]]
    : [[0,0],[w,0],[w,h],[0,h]]
  return route.map(([x,y])=>({x,y}))
}
export function scaleOutline(points,w,h) {
  if (!points) return preset('rect',w,h)
  const b=bounds(points)
  return points.map(p=>({x:Math.round((p.x-b.x)*w/b.w),y:Math.round((p.y-b.y)*h/b.h)}))
}
export function walls(points) {
  return points.map((a,i)=>{
    const b=points[(i+1)%points.length], vertical=a.x===b.x
    const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y)
    return {a,b,vertical,dx,dy,length:Math.abs(b.x-a.x)+Math.abs(b.y-a.y),
      lo:vertical?Math.min(a.y,b.y):Math.min(a.x,b.x),line:vertical?a.x:a.y}
  })
}
export function validOutline(points) {
  const {w,h}=bounds(points), {minW,minH,maxW,maxH}=roomLimits
  if (w<minW || w>maxW || h<minH || h>maxH || points.length>32 || area(points)<=0) return false
  const edges=walls(points)
  // Keep a gap between non-adjacent edges, including at re-entrant corners.
  const boxes=edges.map(e=>bounds([e.a,e.b]))
  return edges.every((e,i)=>{
    if ((e.dx && e.dy) || e.length<32 || e.vertical===edges[(i+1)%edges.length].vertical) return false
    const a=boxes[i]
    return boxes.every((b,j)=>j<=i+1 || (i===0 && j===edges.length-1) ||
      Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h)>=32)
  })
}
export function shiftWall(points,index,delta) {
  const original=walls(points)
  const key=original[index].vertical?'x':'y'
  const next=points.map((p,i)=>i===index || i===(index+1)%points.length ? {...p,[key]:p[key]+delta} : p)
  if (!validOutline(next) || walls(next).some((e,i)=>e.dx!==original[i].dx || e.dy!==original[i].dy)) return null
  return next
}
export function insertBay(points,index,sign) {
  const e=walls(points)[index], inset=Math.round(e.length/3)
  const at=(d,depth)=>({x:e.a.x+e.dx*d-e.dy*depth,y:e.a.y+e.dy*d+e.dx*depth})
  for (const size of [80,60,40,32]) {
    const d=sign*size, r=e.length-inset
    const next=points.slice()
    next.splice(index+1,0,at(inset,0),at(inset,d),at(r,d),at(r,0))
    if (validOutline(next)) return next
  }
  return null
}

// Replace the highlighted clockwise corner with two short perpendicular edges.
export function cutCorner(points,index) {
  const edges=walls(points), end=(index+1)%points.length
  const before=edges[index], after=edges[end]
  if (before.dx*after.dy-before.dy*after.dx!==1) return null
  for (const size of [90,60,40,32]) {
    const {x,y}=before.b
    const a={x:x-before.dx*size,y:y-before.dy*size}
    const c={x:x+after.dx*size,y:y+after.dy*size}
    const next=points.slice()
    next.splice(end,1,a,{x:a.x+c.x-x,y:a.y+c.y-y},c)
    if (validOutline(next)) return next
  }
  return null
}

export function handleLocations(plan,w,h) {
  const longest=list=>list.reduce((a,b)=>a.length>b.length?a:b)
  const right=longest(plan.edges.filter(e=>e.vertical && e.line===w))
  const bottom=longest(plan.edges.filter(e=>!e.vertical && e.line===h))
  const corner=plan.points.reduce((a,b)=>a.x+a.y>b.x+b.y?a:b)
  return {rightY:right.lo+right.length/2,bottomX:bottom.lo+bottom.length/2,corner}
}

// Decompose the outline into horizontal strips. Intersect their free intervals
// to find all rectangles that can contain the rotated footprint of a piece.
export function makePlan(points) {
  const edges=walls(points), ys=seq(points.map(p=>p.y))
  const strips=ys.slice(1).map((bottom,i)=>{
    const top=ys[i], mid=(top+bottom)/2
    const cuts=seq(edges.filter(e=>e.vertical && e.lo<mid && mid<e.lo+e.length).map(e=>e.line))
    return {top,bottom,runs:cuts.filter((_,j)=>j%2===0).map((l,j)=>[l,cuts[j*2+1]])}
  })
  const boxes=[]
  for (let i=0;i<strips.length;i++) {
    let runs=strips[i].runs
    for (let j=i;j<strips.length && runs.length;j++) {
      if (i!==j) runs=runs.flatMap(([l,r])=>strips[j].runs.map(([a,b])=>[Math.max(l,a),Math.min(r,b)]).filter(([a,b])=>a<b))
      for (const [l,r] of runs) boxes.push({x:l,y:strips[i].top,w:r-l,h:strips[j].bottom-strips[i].top})
    }
  }
  return {points,edges,boxes,custom:points.length>4}
}
export function footprint(item) {
  const angle=(item.rotation||0)*Math.PI/180
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
  const w=c*item.w+s*item.h, h=s*item.w+c*item.h
  return {x:item.x+(item.w-w)/2,y:item.y+(item.h-h)/2,w,h}
}
export function contained(item,plan) {
  const p=footprint(item)
  return plan.boxes.some(b=>p.x>=b.x-1e-6 && p.y>=b.y-1e-6 && p.x+p.w<=b.x+b.w+1e-6 && p.y+p.h<=b.y+b.h+1e-6)
}
export function fitInPlan(item,plan) {
  if (contained(item,plan)) return item
  const p=footprint(item)
  let best=Infinity, result=null
  for (const b of plan.boxes) {
    const partition=item.type==='iwall'
    const w=partition && p.w>=p.h?Math.min(p.w,b.w):p.w
    const h=partition && p.h>p.w?Math.min(p.h,b.h):p.h
    if (w>b.w+1e-6 || h>b.h+1e-6) continue
    const dx=between(p.x,b.x,b.x+b.w-w)-p.x, dy=between(p.y,b.y,b.y+b.h-h)-p.y
    const cost=Math.hypot(dx,dy)+.15*(p.w-w+p.h-h)
    if (cost<best) {
      best=cost
      result={...item,x:item.x+dx,y:item.y+dy,...(partition?{w,h}:{})}
    }
  }
  return result
}

export function snapOpening(item,cx,cy,plan,partitions=[],preferred) {
  let best=Infinity, result=null
  const consider=(edge,index,wall)=>{
    const {vertical,lo,length,line,dx,dy}=edge
    if (length<item.w) return
    const middle=between(vertical?cy:cx,lo+item.w/2,lo+length-item.w/2)
    const distance=Math.hypot((vertical?cy:cx)-middle,(vertical?cx:cy)-line)
    const score=index===preferred ? -1 : distance
    if (score>=best) return
    best=score
    if (wall) {
      result={x:wall.x,y:wall.y,wallId:wall.id,wallOffset:middle-lo-item.w/2,rotation:0,edge:undefined,flip:false}
      return
    }
    const outside=vertical?dy>0:dx<0
    const pos=line+(outside?0:2-item.h)
    result={x:vertical?pos+item.h/2-item.w/2:middle-item.w/2,
      y:vertical?middle-item.h/2:pos,rotation:vertical?90:0,edge:index,
      wallId:undefined,wallOffset:undefined,flip:vertical?!outside:outside}
  }
  plan.edges.forEach((e,i)=>consider(e,i))
  for(const wall of partitions) {
    const vertical=wall.h>wall.w
    consider({vertical,lo:vertical?wall.y:wall.x,line:vertical?wall.x+wall.w/2:wall.y+wall.h/2,
      length:Math.max(wall.w,wall.h)},-2,wall)
  }
  return result
}

// Preserve object sizes. A failed fit is reported to the editor before committing.
export function arrange(items,plan,offset={x:0,y:0},keepEdges=false) {
  const next=items.map(item=>{
    if (item.wallId) return item
    const moved={...item,x:item.x-offset.x,y:item.y-offset.y}
    if (!item.isWall) return fitInPlan(moved,plan)
    const pos=snapOpening(item,moved.x+item.w/2,moved.y+item.h/2,plan,[],keepEdges?item.edge:undefined)
    return pos && {...item,...pos}
  })
  if (next.some(i=>!i)) return null
  for (const [index,item] of next.entries()) {
    if (!item.wallId) continue
    const wall=next.find(i=>i.id===item.wallId)
    if (!wall || Math.max(wall.w,wall.h)<item.w) return null
    next[index]={...item,x:wall.x,y:wall.y,wallOffset:Math.min(item.wallOffset,Math.max(wall.w,wall.h)-item.w)}
  }
  return next
}
