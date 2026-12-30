import Furniture,{furnitureColor} from './Furniture.jsx'

const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i))
const tint='color-mix(in srgb,currentColor 38%,white)'
const shade='color-mix(in srgb,currentColor 76%,#23352d)'
const ink='color-mix(in srgb,currentColor 33%,#172b24)'
const white='#fffefa'

// In local centimetres, before the editor applies rotation or zoom.
// Bed pillows run along the left headboard. Sofa seats run horizontally.
export function modules({type,w,h}) {
  switch(type) {
    case 'bed': return h>=135?2:1
    case 'sofa': return w<120?1:w<190?2:Math.min(8,3+Math.floor((w-190)/70))
    case 'desk': return w>=180?2:1
    case 'wardrobe': return Math.max(1,Math.round(h/58))
    case 'window': return Math.max(1,Math.round(w/75))
    default: return 1
  }
}

export function itemTitle(item,zh,fallback) {
  const n=modules(item)
  switch(item.type) {
    case 'bed': return zh?(n===1?'单人床':'双人床'):(n===1?'Single bed':'Double bed')
    case 'sofa': return zh?(['单','双','三','四','五','六','七','八'][n-1]+'人沙发'):n+'-seat sofa'
    case 'desk': return n===2?(zh?'双人书桌':'Double desk'):fallback
    case 'wardrobe': return zh?n+' 门衣柜':n+'-door wardrobe'
    default:return fallback
  }
}

function Bed({w,h,n}) {
  const rail=Math.min(10,w*.07), slot=h/n
  const pillowH=Math.min(68,slot*.78,w*.39)
  const pillowW=Math.min(w*.21,pillowH*.68)
  const seam=rail+pillowW+Math.min(9,w*.06)
  const cuff=Math.min(21,w*.12)
  return <>
    <rect x="1" y="1" width={w-2} height={h-2} rx="6" fill={shade}/>
    <rect x={rail} y="2" width={w-rail-2} height={h-4} rx="5" fill={tint}/>
    {repeat(n,i=><rect key={i} data-part="pillow" x={rail+Math.min(5,w*.03)}
      y={(i+.5)*slot-pillowH/2} width={pillowW} height={pillowH} rx={Math.min(8,pillowW*.22)} fill={white}/>)}
    <rect x={seam} y="3" width={w-seam-3} height={h-6} rx="5" fill="currentColor"/>
    <rect x={seam} y="2" width={cuff} height={h-4} rx="4" fill={tint}/>
    {w>90&&<path d={'M'+(w-18)+' 5V'+(h-5)+'m7 0V5'} stroke={white}/>}
  </>
}

function Sofa({w,h,n}) {
  const arm=Math.min(16,w*.14,h*.2),back=Math.min(23,h*.29),seat=(w-arm*2)/n
  const r=Math.min(9,arm*.55)
  return <>
    <rect x="1" y="1" width={w-2} height={h-2} rx={r} fill={shade}/>
    {repeat(n,i=><g key={i} data-part="seat" transform={'translate('+(arm+i*seat)+' 0)'}>
      <rect x="1" y={back} width={seat-2} height={h-back-4} rx={r} fill={tint}/>
      <rect x="1" y="2" width={seat-2} height={back} rx={r} fill="currentColor"/>
      {seat>42&&h>52&&<path d={'M8 '+(h-10)+'h'+(seat-16)} stroke={white}/>}
    </g>)}
    {[1,w-arm].map(x=><rect key={x} x={x} y="3" width={arm-1} height={h-5} rx={r} fill="currentColor"/>)}
  </>
}

function Desk({w,h,n}) {
  const chair=Math.min(43,w/n*.6,h*.62),top=h-chair*.5
  const drawer=w>=105&&h>=42?Math.min(32,w*.19):0
  const unit=(w-drawer)/n
  const scale=Math.min(1,unit/72,top/43)
  return <>
    <rect x="1" y="1" width={w-2} height={top-2} rx="5" fill={tint}/>
    {drawer>0&&<g data-part="drawer">
      <rect x="3" y="3" width={drawer-3} height={top-6} rx="3" fill="currentColor"/>
      <path d={'M3 '+top/2+'H'+drawer+'M'+(drawer/2-3)+' '+(top/2-5)+'h8m-8 10h8'}/>
    </g>}
    {repeat(n,i=><g key={i} transform={'translate('+(drawer+unit*(i+.5))+' 0)'}>
      {scale>.42&&<g transform={'translate(0 '+(top*.45)+') scale('+scale+')'} strokeWidth={1.5/scale}>
        <rect x="-23" y="-15" width="46" height="9" rx="2" fill={shade}/>
        <path d="M0 -6v5m-6 0H6"/>
        {h>=45&&<rect x="-15" y="4" width="30" height="9" rx="2" fill={white}/>}
        {unit>80&&<circle cx="31" cy="-9" r="4" fill="currentColor"/>}
      </g>}
      <g data-part="chair" transform={'translate('+(-chair/2)+' '+(h-chair*.79-1)+')'}>
        <rect width={chair} height={chair*.74} rx={chair*.23} fill="currentColor"/>
        <rect y={chair*.52} width={chair} height={chair*.25} rx={chair*.11} fill={tint}/>
      </g>
    </g>)}
  </>
}

function Panels({type,w,h,n}) {
  if (type==='wardrobe') return <>
    <rect x="1" y="1" width={w-2} height={h-2} rx="4" fill="currentColor"/>
    {repeat(n,i=>{
      const y=h*i/n, size=h/n, handle=Math.min(16,w*.4)
      return <g key={i} data-part="panel">
        <rect x="4" y={y+3} width={w-8} height={size-6} rx="3" fill={tint}/>
        <path d={'M'+(w-handle)/2+' '+(y+(size<30?size/2:i%2?11:size-11))+'h'+handle} strokeWidth="3"/>
      </g>
    })}
  </>
  if (type==='mirror') {
    const r=Math.min(21,w*.45,h*.45), inset=Math.min(5,w*.12,h*.12)
    const len=Math.min(12,w*.19,h*.19)
    return <>
      <rect x="1" y="1" width={w-2} height={h-2} rx={r} fill="currentColor"/>
      <rect x={inset} y={inset} width={w-2*inset} height={h-2*inset} rx={r-inset} fill={tint}/>
      <path d="M-1 .4L.4 -1M-.4 1L1 -.4" transform={'translate('+w/2+' '+h/2+') scale('+len+')'}
        stroke={white} strokeWidth={Math.min(.32,3/len)}/>
    </>
  }
  if (type==='door'||type==='window') return <>
    <rect x="1" y="1" width={w-2} height={h-2} rx="2" fill={tint}/>
    <path d={'M5 2V'+(h-2)+'M'+(w-5)+' 2V'+(h-2)+'M5 7H'+(w-5)} stroke={shade} strokeWidth="2.5"/>
    {type==='door'?<circle cx={w-Math.min(15,w*.43)} cy={h-5} r="2.4" fill={ink}/>:
      repeat(n-1,i=><path key={i} d={'M'+w*(i+1)/n+' 2V'+(h-2)} strokeWidth="3"/>)}
  </>
  if (type==='iwall') {
    const count=Math.max(1,Math.round(Math.max(w,h)/34))
    return <>
      <rect width={w} height={h} fill={tint}/>
      {repeat(count-1,i=><path key={i} stroke={shade}
        d={w>=h?'M'+w*(i+1)/count+' 0V'+h:'M0 '+h*(i+1)/count+'H'+w}/>)}
    </>
  }
  return <rect x="2" y="2" width={w-4} height={h-4} rx="5" fill={tint} strokeDasharray="6 4"/>
}

function Decor({type,w,h,color}) {
  const short=Math.min(w,h),long=Math.max(w,h)
  const count=Math.min(8,Math.max(1,Math.floor(long/short+.25)))
  const step=long/count,size=Math.min(short,step)
  return <>
    {long>short*1.25&&<rect x="1" y="1" width={w-2} height={h-2} rx={short*.38} fill={tint}/>}
    {repeat(count,i=><svg key={i} x={(w>=h?step*(i+.5):w/2)-size/2} y={(w>=h?h/2:step*(i+.5))-size/2}
      width={size} height={size}><Furniture type={type} color={color}/></svg>)}
  </>
}

export default function PlanFurniture({item,vertical=false}) {
  const {type,w,h,color=furnitureColor(type)}=item
  const Component=type==='bed'?Bed:type==='desk'?Desk:type==='sofa'?Sofa:
    ['lamp','plant','crystal','jellycat'].includes(type)?Decor:Panels
  const view=vertical?[h,w]:[w,h]
  return <svg aria-hidden="true" className="plan-symbol" viewBox={'0 0 '+view.join(' ')}
    width="100%" height="100%" style={{color}} fill="none" stroke={ink}
    strokeWidth={Math.min(2,Math.max(1,Math.min(w,h)*.05))} strokeLinejoin="round" strokeLinecap="round">
    <g transform={vertical?'translate('+h+' 0) rotate(90)':undefined}>
      <Component type={type} w={w} h={h} n={modules(item)} color={color}/>
    </g>
  </svg>
}
