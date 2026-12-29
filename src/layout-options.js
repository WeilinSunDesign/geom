import { bounds, contained, footprint } from './room-outline.js'

// Resolve an opening attached to a partition into room coordinates for both
// the clearance checks and the drawing. Its stored position is parent-relative.
export function absoluteItem(item,items) {
  if (!item.wallId) return item
  const wall=items.find(w=>w.id===item.wallId)
  if (!wall) return item
  const vertical=wall.h>wall.w
  const along=item.wallOffset+item.w/2
  return {...item,rotation:vertical?90:0,
    x:wall.x+(vertical?wall.w/2:along)-item.w/2,
    y:wall.y+(vertical?along:wall.h/2)-item.h/2}
}

const overlap=(a,b,pad=0)=>a.x<b.x+b.w+pad-1e-6 && a.x+a.w>b.x-pad+1e-6 &&
  a.y<b.y+b.h+pad-1e-6 && a.y+a.h>b.y-pad+1e-6
const middle=r=>[r.x+r.w/2,r.y+r.h/2]
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const movable=item=>!item.isWall && item.type!=='iwall' && item.type!=='custom'

function obstacles(items) {
  const fixed=[],doors=[],windows=[]
  for (const item of items) {
    if (movable(item)) continue
    const box=footprint(absoluteItem(item,items))
    if (!item.isWall) {fixed.push(box);continue}
    const door=item.type==='door'
    const depth=door?item.w:15
    // Keep both sides of a partition clear. For perimeter walls one side is outside.
    const buffer=box.w>box.h ? {...box,y:box.y-depth,h:box.h+2*depth}
      : {...box,x:box.x-depth,w:box.w+2*depth}
    fixed.push(buffer)
    if (door) doors.push(box)
    else windows.push(box)
  }
  return {fixed,doors,windows}
}

function valid(item,plan,blocked) {
  const box=footprint(item)
  return contained(item,plan) && !blocked.some(other=>overlap(box,other))
}

// Additional working space in front of the chair and wardrobe. This is
// scored separately so a compact existing room can still be improved.
function accessBox(item) {
  if(item.type!=='desk' && item.type!=='wardrobe') return null
  const [cx,cy]=middle(item),angle=(item.rotation||0)*Math.PI/180
  const u=item.type==='desk'?0:-item.w/2-25
  const v=item.type==='desk'?item.h/2+25:0
  const w=item.type==='desk'?55:50, h=item.type==='desk'?50:item.h
  return footprint({x:cx+u*Math.cos(angle)-v*Math.sin(angle)-w/2,
    y:cy+u*Math.sin(angle)+v*Math.cos(angle)-h/2,w,h,rotation:item.rotation})
}

export function canPlaceLayout(items,plan) {
  const {fixed}=obstacles(items)
  for (const item of items.filter(movable)) {
    if (!valid(item,plan,fixed)) return false
    fixed.push(footprint(item))
  }
  return true
}

function wallDistance(point,edges) {
  let best=Infinity
  for (const {lo,line,length,vertical} of edges) {
    const [along,across]=vertical?[point[1],point[0]]:point
    best=Math.min(best,Math.hypot(across-line,Math.max(lo-along,along-lo-length,0)))
  }
  return best
}

// A smaller penalty favours doorway clearance, a solid headboard wall,
// daylight at the desk, and usable space along both sides of the bed.
function penalty(item,scene,others) {
  const {plan,doors,windows,center}=scene
  const p=footprint(item), c=middle(p),angle=(item.rotation||0)*Math.PI/180
  const at=(u,v)=>[c[0]+u*Math.cos(angle)-v*Math.sin(angle),c[1]+u*Math.sin(angle)+v*Math.cos(angle)]
  const light=Math.min(280,...windows.map(win=>distance(c,middle(win))))
  const nearestDoor=Math.min(330,...doors.map(door=>distance(c,middle(door))))
  const entry=doors.some(d=>d.w>d.h ? c[0]>=d.x && c[0]<=d.x+d.w : c[1]>=d.y && c[1]<=d.y+d.h)
  const nearCenter=Math.max(0,100-distance(c,center))
  const crowd=others.filter(o=>overlap(p,o,25)).length
  const edge=wallDistance(c,plan.edges)
  let cost=nearCenter*.36+crowd*12
  if (scene.clearances.some(space=>overlap(p,space))) cost+=160
  if (item.type==='bed') {
    const head=at(-item.w/2,0)
    cost+=wallDistance(head,plan.edges)*2.2+(entry?70:0)-nearestDoor*.16
    for(const sign of [-1,1]) {
      const [x,y]=at(0,sign*(item.h/2+25))
      const side={x:x-20,y:y-20,w:40,h:40}
      if(!contained(side,plan)||others.some(o=>overlap(side,o))) cost+=60
    }
    for(const win of windows) if(distance(head,middle(win))<Math.max(win.w,win.h)/2+45) cost+=65
  } else if (item.type==='desk') {
    cost+=light*.62+(entry?30:0)
  } else if(item.type==='sofa'||item.type==='wardrobe') {
    const back=item.type==='sofa'?at(0,-item.h/2):at(item.w/2,0)
    cost+=wallDistance(back,plan.edges)*1.8+(entry?55:0)
  } else if(item.type==='plant') cost+=light*.48+edge*.25
  else if(item.type==='lamp') cost+=Math.min(180,...scene.beds.map(b=>distance(c,b)))*.48+edge*.35
  else cost+=edge*.7+(entry?55:0)
  const access=accessBox(item)
  if (access && (!contained(access,plan)||others.some(o=>overlap(access,o)))) cost+=160
  return cost
}

function choosePosition(item,scene,blocked) {
  const {plan,room}=scene
  const box=footprint(item)
  const xs=new Set([box.x]),ys=new Set([box.y])
  for (const {x,y} of plan.points) {
    xs.add(x);xs.add(x-box.w);ys.add(y);ys.add(y-box.h)
  }
  for(let x=0;x<=room.w-box.w;x+=15) xs.add(x)
  for(let y=0;y<=room.h-box.h;y+=15) ys.add(y)
  const fits=valid(item,plan,blocked)
  let best=fits?penalty(item,scene,blocked):Infinity
  let result=fits?item:null
  for (const x of xs) for(const y of ys) {
    const travel=Math.hypot(x-box.x,y-box.y)
    if (fits && travel<28) continue
    const target={...item,x:item.x+x-box.x,y:item.y+y-box.y}
    if (!valid(target,plan,blocked)) continue
    const score=penalty(target,scene,blocked)+travel*.06+8
    if(score<best) {best=score;result=target}
  }
  return result
}

// Only move existing objects. Model output can select a checked option, never
// supply coordinates, resize objects or modify doors, walls and windows.
export function layoutOptions(items,plan,question) {
  const pieces=items.filter(movable)
  if (!pieces.length || pieces.length>30 || /不要(移动|调整|改动|挪)|不挪|只.*文字|do not move|don.t move|text only/i.test(question)) return []
  const fixed=obstacles(items),room=bounds(plan.points)
  const blockedBy=(layout,item)=>fixed.fixed.concat(layout.filter(o=>movable(o)&&o.id!==item.id).map(footprint))
  const clearances=(layout,item)=>layout.filter(o=>o.id!==item.id).map(accessBox).filter(Boolean)
  const scene={...fixed,room,center:middle(room),plan,beds:pieces.filter(i=>i.type==='bed').map(middle)}
  const priority=/工作|事业|书桌|学习|desk|work|career|study/i.test(question)?'desk':
    /财|绿植|plant|wealth|money|prosper/i.test(question)?'plant':
    /床|睡|感情|婚|bed|sleep|love|relationship/i.test(question)?'bed':
    /沙发|sofa/i.test(question)?'sofa':/衣柜|wardrobe/i.test(question)?'wardrobe':'all'
  const scored=pieces.map(item=>{
    const blocked=blockedBy(items,item)
    const next=choosePosition(item,{...scene,clearances:clearances(items,item)},blocked)
    return {item,next,invalid:!valid(item,plan,blocked)}
  })
  const results=[]
  for(const focus of new Set([priority,'bed','desk','plant','all'])) {
    const ordered=scored.slice().sort((a,b)=>Number(b.invalid)-Number(a.invalid) ||
      Number(b.item.type===focus)-Number(a.item.type===focus))
    const next=items.slice(), changes=[]
    for(const row of ordered) {
      const {item}=row
      if (!row.invalid && focus!=='all' && item.type!==focus) continue
      const target=changes.length?choosePosition(item,{...scene,clearances:clearances(next,item),
        beds:next.filter(o=>o.type==='bed').map(middle)},blockedBy(next,item)):row.next
      if (!target || target===item) continue
      next[items.indexOf(item)]=target
      changes.push({from:item,to:target})
      if (changes.length===4) break
    }
    if (!changes.length || !canPlaceLayout(next,plan)) continue
    if (results.some(option=>next.every((p,i)=>p.x===option.items[i].x && p.y===option.items[i].y))) continue
    results.push({items:next,changes})
    if (results.length===3) break
  }
  return results
}
