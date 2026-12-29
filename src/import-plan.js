import {area,bounds,fitInPlan,makePlan,preset,roomLimits,scaleOutline,snapOpening,validOutline} from './room-outline.js'

export function importPlan(scan,w,h) {
  const {minW,minH,maxW,maxH}=roomLimits
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<minW||w>maxW||h<minH||h>maxH) return null
  const raw=scan.outline.map(([x,y])=>({x,y}))
  if(raw[0].x===raw.at(-1).x && raw[0].y===raw.at(-1).y) raw.pop()
  // Straighten minor deviations in the detected wall endpoints.
  raw.forEach((p,i)=>{
    const q=raw[(i+1)%raw.length]
    if(Math.abs(q.x-p.x)<25) p.x=q.x=Math.round((p.x+q.x)/2)
    else if(Math.abs(q.y-p.y)<25) p.y=q.y=Math.round((p.y+q.y)/2)
  })
  if(area(raw)<0) raw.reverse()
  const b=bounds(raw)
  const scaled=b.w&&b.h?scaleOutline(raw,w,h):[]
  const simplified=scaled.length<4||!validOutline(scaled)
  const points=simplified||scaled.length===4?preset('rect',w,h):scaled
  const plan=makePlan(points),items=[]
  let skipped=scan.skipped
  for(const obj of scan.items.slice().sort((a,b)=>Number(b.type==='iwall')-Number(a.type==='iwall'))) {
    const {type,rotation,box:[l,t,r,b]}=obj
    const cx=(l+r)*w/2000,cy=(t+b)*h/2000
    const width=Math.max(18,Math.round((r-l)*w/1000)),height=Math.max(18,Math.round((b-t)*h/1000))
    const base={id:'scan-'+items.length,type,isWall:type==='door'||type==='window'}
    if(base.isWall) {
      const opening={...base,w:Math.max(width,height),h:16}
      const pos=snapOpening(opening,cx,cy,plan,items.filter(i=>i.type==='iwall'))
      if(pos) items.push({...opening,...pos})
      else skipped++
      continue
    }
    const wall=type==='iwall'
    const vertical=!wall && rotation%180===90
    const sw=wall&&width<height?14:vertical?height:width
    const sh=wall&&width>=height?14:vertical?width:height
    const item=fitInPlan({...base,x:cx-sw/2,y:cy-sh/2,w:sw,h:sh,rotation:wall?0:rotation},plan)
    if(item) items.push(item)
    else skipped++
  }
  return {points,items,w,h,simplified,skipped}
}
