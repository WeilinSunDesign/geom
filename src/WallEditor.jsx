import {useEffect,useRef,useState} from 'react'
import {area,arrange,bounds,cutCorner,insertBay,makePlan,preset,scaleOutline,shiftWall,validOutline,walls} from './room-outline.js'
import './wall-editor.css'
import PlanFurniture from './PlanFurniture.jsx'
import {absoluteItem} from './layout-options.js'

const pathOf=pts=>'M'+pts.map(p=>p.x+' '+p.y).join('L')+'Z'

export default function WallEditor({initial,items,zh,unit,onApply,onCancel}) {
  const [points,setPoints]=useState(initial)
  const [index,select]=useState(0)
  const [history,setHistory]=useState([])
  const [warning,warn]=useState('')
  const dialog=useRef(null), drag=useRef(null)
  const b=bounds(points), frame=drag.current?.frame||b
  const edges=walls(points), current=edges[index]
  const normalized=points.length===4?preset('rect',b.w,b.h):scaleOutline(points,b.w,b.h)
  const sameEdges=normalized.length===initial.length && walls(initial).every((e,i)=>e.dx===edges[i].dx&&e.dy===edges[i].dy)
  const fitted=arrange(items,makePlan(normalized),b,sameEdges)
  const fmt=n=>unit==='cm'?n+' cm':(n/2.54).toFixed(1)+'″'
  const say=(cn,en)=>zh?cn:en
  const metric=unit==='cm'
  const floorArea=(area(points)/(metric?10000:929.0304)).toFixed(2)+(metric?' m²':' ft²')
  const invalid=say('墙段太短、相交或超出房间尺寸范围','Too short, overlapping or outside size limits')
  const tooTight=say('有家具或门窗放不下，请调整墙体或先缩小物件','Some pieces will not fit. Adjust the walls or resize them first.')
  useEffect(()=>{
    const el=dialog.current
    el?.showModal()
    return ()=>el?.close()
  },[])

  function commit(next,i=index) {
    if (!next || !validOutline(next)) {warn(invalid); return}
    setHistory(h=>[...h.slice(-49),{points,index}])
    setPoints(next);select(i);warn('')
  }
  function undo() {
    const previous=history.at(-1)
    if (!previous) return
    setPoints(previous.points);select(previous.index);setHistory(history.slice(0,-1));warn('')
  }
  function start(e,i) {
    if (!e.isPrimary || e.button!==0 || drag.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const scale=e.currentTarget.ownerSVGElement.getScreenCTM().a
    drag.current={pointer:e.pointerId,frame:b,points,i,scale,x:e.clientX,y:e.clientY}
    select(i);warn('')
  }
  function move(e) {
    const d=drag.current
    if (!d || e.pointerId!==d.pointer) return
    const px=edges[d.i].vertical?e.clientX-d.x:e.clientY-d.y
    const delta=Math.round(px/d.scale)
    const next=shiftWall(d.points,d.i,delta)
    if (next) {setPoints(next);warn('')}
    else warn(invalid)
  }
  function finish(e) {
    const d=drag.current
    if (!d || e.pointerId!==d.pointer) return
    drag.current=null
    if (e.type==='pointercancel') setPoints(d.points)
    else if (points.some((p,i)=>p.x!==d.points[i].x || p.y!==d.points[i].y)) {
      setHistory(h=>[...h.slice(-49),{points:d.points,index:d.i}])
    }
    warn('')
  }
  function nudge(e,i) {
    const keys=edges[i].vertical?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown']
    const k=keys.indexOf(e.key)
    if (k<0) return
    e.preventDefault()
    commit(shiftWall(points,i,(k?1:-1)*(e.shiftKey?10:1)),i)
  }
  function flatten() {
    const n=points.length
    const ordered=points.map((_,j)=>points[(index-1+n+j)%n])
    const [a,,,d]=ordered
    if (current.vertical?a.x!==d.x:a.y!==d.y) {warn(invalid);return}
    commit(ordered.slice(4),n-5)
  }
  const canFlatten=points.length>=8 && edges[(index-2+points.length)%points.length].line===edges[(index+2)%points.length].line
  const cut=cutCorner(points,index)
  const radius=Math.max(13,b.w/27)
  return <dialog className="wall-editor" ref={dialog} aria-label={say('编辑墙体','Edit walls')}
    onCancel={e=>{e.preventDefault();onCancel()}}>
    <header>
      <div><h2>{say('编辑墙体','Edit walls')}</h2>
        <p>{fmt(b.w)} × {fmt(b.h)} · {floorArea}</p></div>
      <button type="button" onClick={undo} disabled={!history.length}>{say('↶ 撤销','↶ Undo')}</button>
    </header>
    <div className="wall-presets">
      {['rect','L','U'].map((kind,i)=><button key={kind} type="button" onClick={()=>{
        const next=preset(kind,b.w,b.h).map(p=>({x:p.x+b.x,y:p.y+b.y}))
        commit(next,i===1?2:i===2?2:0)
      }}>
        <svg viewBox="-12 -12 264 184" width="26" height="20" aria-hidden="true">
          <path d={pathOf(preset(kind,240,160))} stroke="currentColor" strokeWidth="15" fill="#deedce"/>
        </svg>{(zh?['矩形','L 形','凹形']:['Rectangle','L-shape','U-shape'])[i]}
      </button>)}
    </div>
    <svg className="wall-map" viewBox={[frame.x-46,frame.y-46,frame.w+92,frame.h+92].join(' ')}>
      <defs><pattern id="wall-grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M0 20V0H20" fill="none" stroke="#e0e8df" strokeWidth="1.25"/>
      </pattern></defs>
      <path d={pathOf(points)} fill="white" stroke="#c6d6ca" strokeWidth="16"/>
      <path d={pathOf(points)} fill="url(#wall-grid)"/>
      <g transform={fitted?'translate('+b.x+' '+b.y+')':undefined} pointerEvents="none">
        {(fitted||items).map(it=>absoluteItem(it,fitted||items)).sort((a,b)=>Number(a.isWall)-Number(b.isWall)).map(it=>
          <g key={it.id} opacity={it.isWall ? .8 : .44}
            transform={'rotate('+(it.rotation||0)+' '+(it.x+it.w/2)+' '+(it.y+it.h/2)+')'}>
            <svg x={it.x} y={it.y} width={it.w} height={it.h}><PlanFurniture item={it}/></svg>
          </g>)}
      </g>
      {edges.map(({a,b,vertical,length,dx,dy},i)=>{
        const x=(a.x+b.x)/2,y=(a.y+b.y)/2, chosen=i===index
        return <g key={i} role="button" tabIndex={0} aria-pressed={chosen}
          aria-label={say('墙段 ','Wall ')+(i+1)+' · '+fmt(length)}
          className="wall-edge" style={{cursor:vertical?'ew-resize':'ns-resize'}}
          onPointerDown={e=>start(e,i)} onPointerMove={move} onPointerUp={finish}
          onPointerCancel={finish} onLostPointerCapture={finish}
          onFocus={()=>select(i)} onKeyDown={e=>nudge(e,i)}>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={chosen?'#255843':'#799382'} strokeWidth={chosen?10:5}/>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="29"/>
          <g transform={'translate('+x+' '+y+') rotate('+(vertical?90:0)+')'}>
            <circle r={Math.min(length*.4,radius)} stroke="#274935" strokeWidth="2" fill={chosen?'#c8ec28':'white'}/>
            <path d="M-5 -3L0 -8L5 -3M0 -8V8M-5 3L0 8L5 3" fill="none" stroke="#214635" strokeWidth="2.3" strokeLinecap="round"/>
          </g>
          {length>=96&&<text x={x+dy*(radius+13)} y={y-dx*(radius+13)}
            textAnchor="middle" dominantBaseline="central" fontSize={radius*.94} fontWeight="700"
            stroke="#f6f9f4" strokeWidth="5" paintOrder="stroke" fill="#284636" pointerEvents="none"
            transform={vertical?'rotate(-90 '+(x+dy*(radius+13))+' '+y+')':undefined}>{fmt(length)}</text>}
        </g>
      })}
      {cut&&<circle cx={current.b.x} cy={current.b.y} r="7" fill="#c8ec28" stroke="#214635" strokeWidth="2" pointerEvents="none"/>}
    </svg>
    <div className="wall-operations">
      <strong>{say('墙长 ','Wall ')}{fmt(current.length)}</strong>
      <button onClick={()=>commit(insertBay(points,index,1),index+2)}>{say('内凹','Indent')}</button>
      <button onClick={()=>commit(insertBay(points,index,-1),index+2)}>{say('外凸','Extend')}</button>
      {cut&&<button onClick={()=>commit(cut,(index+1)%points.length)}>{say('切角','Cut corner')}</button>}
      {canFlatten&&<button onClick={flatten}>{say('拉平','Flatten')}</button>}
    </div>
    <p role="status" className={warning||!fitted?'wall-warning':''}>
      {warning||(!fitted?tooTight:cut?say('拖动墙段调整位置，切角会在绿点处形成直角缺口。','Drag a wall to move it. Cut a corner at the green dot.'):say('拖动墙段调整位置，或选中一面墙添加凹凸。','Drag a wall to move it, or select one to add a recess or extension.'))}
    </p>
    <footer>
      <button onClick={onCancel}>{say('取消','Cancel')}</button>
      <button className="apply-walls" disabled={!fitted} onClick={()=>onApply(normalized,b,fitted)}>{say('应用户型','Apply layout')}</button>
    </footer>
  </dialog>
}
