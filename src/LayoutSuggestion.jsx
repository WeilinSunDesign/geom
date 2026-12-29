import {useRef,useState} from 'react'
import PlanFurniture from './PlanFurniture.jsx'
import {absoluteItem} from './layout-options.js'
import {bounds,footprint} from './room-outline.js'
import './layout-suggestion.css'

function Drawing({proposal,before,label}) {
  const {plan,original,items,changes,top}=proposal
  const shown=before?original:items
  const {w,h}=bounds(plan.points)
  const contour=plan.points.map(p=>p.x+','+p.y).join(' ')
  const radius=Math.max(w,h)*.03
  return <svg role="img" aria-label={label} className="option-drawing" viewBox={[-30,-45,w+60,h+70].join(' ')}>
    <text x={w/2} y="-23" fontSize="18" fill="#446254" textAnchor="middle" fontWeight="700">{top} ↑</text>
    <polygon points={contour} stroke="#314e42" strokeWidth="28" fill="#fffef9"/>
    <polygon points={contour} stroke="#d9e2d9" strokeWidth="22" fill="none"/>
    <polygon points={contour} stroke="#314e42" strokeWidth="2" fill="#fffef9"/>
    {shown.map(it=>absoluteItem(it,shown)).sort((a,b)=>Number(a.isWall)-Number(b.isWall)).map(it=>{
      const {x,y,w,h,rotation,id}=it
      const changed=changes.some(c=>c.to.id===id)
      return <g key={id} transform={'translate('+x+' '+y+') rotate('+(rotation||0)+' '+w/2+' '+h/2+')'}>
        {changed&&<rect x="-3" y="-3" width={w+6} height={h+6} rx="6"
          fill="none" stroke={before?'#728579':'#177349'} strokeWidth="3" strokeDasharray={before?'6 4':undefined}/>}
        {it.type==='door'&&!it.wallId&&<g transform={it.flip?'translate('+w+' '+h+') rotate(180)':undefined}>
          <path d={'M0 '+h+'v'+w} stroke="#ba7947" strokeWidth="4"/>
          <path d={'M0 '+(h+w)+'a'+w+' '+w+' 0 0 0 '+w+' -'+w} stroke="#ba7947" strokeWidth="2.5" strokeDasharray="7 5" fill="none"/>
        </g>}
        <svg width={w} height={h}><PlanFurniture item={it}/></svg>
      </g>
    })}
    {changes.map(({from,to},i)=>{
      const box=footprint(before?from:to)
      const x=box.x<radius?box.x+box.w:box.x
      const y=box.y<radius?box.y+box.h:box.y
      return <g key={to.id} transform={'translate('+x+' '+y+')'}>
        <circle r={radius} stroke="white" strokeWidth="2.5" fill={before?'#566c5d':'#123e2d'}/>
        <text textAnchor="middle" y={radius*.38} fontWeight="800" fontSize={radius*1.15} fill="white">{i+1}</text>
      </g>
    })}
  </svg>
}

export default function LayoutSuggestion({proposal,zh,status,onApply}) {
  const [before,setBefore]=useState(false)
  const dialog=useRef(null)
  const say=(cn,en)=>zh?cn:en
  const title=proposal.automatic?say('自动排布参考','Layout alternative'):say('看看推荐布局','Recommended layout')
  const label=before?say('原布局','Original'):say('建议布局','Proposed')
  const toggle=<div className="option-toggle">
    {[true,false].map(original=><button key={String(original)} aria-pressed={before===original}
      onClick={()=>setBefore(original)}>{original?say('原布局','Original'):say('建议布局','Proposed')}</button>)}
  </div>
  const graphic=<Drawing proposal={proposal} before={before} label={label}/>
  const summary=<ol className="option-changes">
    {proposal.changes.map(({to,summary},i)=><li key={to.id}><b>{i+1}</b>{summary}</li>)}
  </ol>
  const action=status==='stale'
    ? <small>{say('房间已修改，这张图仅供对比。','Room edited. This preview is read-only.')}</small>
    : <button className="option-apply" onClick={()=>{
        dialog.current?.close()
        onApply(proposal)
        setBefore(status==='applied')
      }}>{status==='applied'?say('已应用 · 撤销','Applied · Undo'):say('应用建议布局','Apply proposed layout')}</button>
  return <div className="layout-option">
    <div className="option-head"><strong>{title}</strong>{toggle}</div>
    <button className="option-thumbnail" aria-label={say('放大对比布局','Enlarge plan')} onClick={()=>dialog.current.showModal()}>
      {graphic}
      <svg className="option-expand" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 10V5h5m4 0h5v5m0 4v5h-5m-4 0H5v-5"/></svg>
    </button>
    {summary}{action}
    <dialog ref={dialog} className="option-dialog" aria-label={title}>
      <div className="option-head">{toggle}
        <button className="option-close" onClick={()=>dialog.current.close()}>{say('关闭','Close')}</button>
      </div>
      {graphic}{summary}{action}
    </dialog>
  </div>
}
