// Fixed-size catalogue symbols and the individual motifs used in decor groups.
const colors = {
  bed:'#c1b1e8', desk:'#87b6de', wardrobe:'#d2ad81', sofa:'#e3a28b',
  plant:'#80bc86', lamp:'#f1c45f', mirror:'#9ccee0', crystal:'#c498da', jellycat:'#e7b495',
  door:'#dca06d', window:'#65bfc3', iwall:'#8b9b90', custom:'#a1b7a5',
}

export function furnitureColor(type) { return colors[type] || colors.custom }

export default function Furniture({type, color = furnitureColor(type)}) {
  const tint = 'color-mix(in srgb, currentColor 38%, white)'
  const shade = 'color-mix(in srgb, currentColor 76%, #23352d)'
  const ink = 'color-mix(in srgb, currentColor 33%, #172b24)'
  const paper = '#fffefa'
  const views = { bed:'0 0 80 60', desk:'0 0 80 56', wardrobe:'0 0 52 80', sofa:'0 0 80 48',
    lamp:'0 0 60 60', mirror:'0 0 40 72', crystal:'0 0 60 60', door:'0 0 60 60',
    window:'0 0 72 32', iwall:'0 0 72 32' }
  const view = views[type] || '0 0 64 64'
  let art
  switch (type) {
    case 'bed':
      art = <>
        <rect x="1.5" y="1.5" width="77" height="57" rx="5" fill={tint}/>
        <path d="M8 2v56M72 2v56" stroke={shade}/>
        {[6,32].map(y=><rect key={y} x="7" y={y} width="17" height="22" rx="4" fill={paper}/>)}
        <path d="M27 3h46q4 0 4 4v46q0 4-4 4H27Z" fill="currentColor"/>
        <rect x="24" y="3" width="10" height="54" rx="3" fill={tint}/>
        <path d="M61 4v52m5-52v52" stroke={paper} opacity=".7"/>
      </>
      break
    case 'desk':
      art = <>
        <rect x="1.5" y="2" width="77" height="37" rx="4" fill={tint}/>
        <rect x="3" y="3" width="14" height="35" rx="2" fill="currentColor"/>
        <path d="M4 20h12m-8-4h4m-4 8h4"/>
        <rect x="26" y="7" width="30" height="8" rx="2" fill={shade}/>
        <path d="M41 15v4m-6 0h12"/>
        <rect x="29" y="23" width="24" height="7" rx="2" fill={paper}/>
        <circle cx="68" cy="11" r="5" fill="currentColor"/>
        <rect x="29" y="35" width="24" height="18" rx="7" fill="currentColor"/>
        <rect x="27" y="46" width="28" height="8" rx="4" fill={tint}/>
      </>
      break
    case 'wardrobe':
      art = <>
        <rect x="2" y="2" width="48" height="76" rx="4" fill="currentColor"/>
        {[6,42].map(y=><g key={y}><rect x="6" y={y} width="40" height="32" rx="2" fill={tint}/>
          <path d={`M11 ${y+4}v24m28-24v24M24 ${y+16}h5`}/></g>)}
        <path d="M21 33h10m-10 14h10" strokeWidth="3"/>
      </>
      break
    case 'sofa':
      art = <>
        <rect x="2" y="3" width="76" height="42" rx="10" fill="currentColor"/>
        {[11,40].map(x=><rect key={x} x={x} y="13" width="29" height="29" rx="5" fill={tint}/>)}
        <rect x="8" y="3" width="64" height="12" rx="6" fill="currentColor"/>
        {[2,67].map(x=><rect key={x} x={x} y="12" width="11" height="32" rx="5" fill="currentColor"/>)}
        <path d="M40 5v8"/>
      </>
      break
    case 'plant':
      art = <>
        <circle cx="32" cy="32" r="22" fill="#ead3b5"/>
        {[0,60,120,180,240,300].map((a,i)=><g key={a} transform={`rotate(${a} 32 32)`}>
          <path d="M32 34Q13 17 32 2Q49 16 32 34Z" fill={i%2 ? tint : 'currentColor'}/>
          <path d="M32 31V13" strokeWidth="1.4"/></g>)}
        <circle cx="32" cy="32" r="5" fill={shade}/>
      </>
      break
    case 'lamp':
      art = <>
        <circle cx="30" cy="30" r="27" fill={tint}/>
        {[0,45,90,135].map(a=><path key={a} transform={`rotate(${a} 30 30)`} d="M30 4v52" stroke={shade}/>)}
        <circle cx="30" cy="30" r="16" fill="currentColor"/>
        <circle cx="30" cy="30" r="7" fill={paper}/>
      </>
      break
    case 'mirror':
      art = <>
        <rect x="2" y="2" width="36" height="68" rx="18" fill="currentColor"/>
        <rect x="6" y="6" width="28" height="60" rx="14" fill={tint}/>
        <path d="m12 36 13-15M14 46l14-16" stroke="white" strokeWidth="4"/>
      </>
      break
    case 'jellycat':
      art = <g data-part="plush" strokeWidth="2.2">
        <ellipse cx="32" cy="44" rx="16" ry="16" fill="currentColor"/>
        <ellipse cx="32" cy="47" rx="10" ry="11" fill={paper} stroke="none"/>
        {[false,true].map(flip=><g key={String(flip)} transform={flip?'translate(64 0) scale(-1 1)':undefined}>
          <ellipse cx="17" cy="43" rx="6" ry="10" transform="rotate(21 17 43)" fill="currentColor"/>
          <ellipse cx="21" cy="55" rx="8" ry="7" fill={tint}/>
          <path d="M22 8C10 3 2 15 3 33C4 45 14 39 16 30L23 14Z" fill="currentColor"/>
          <path d="M12 17Q8 22 9 32" stroke="#ffded5" strokeWidth="4"/>
        </g>)}
        <path d="M12 23C12 10 21 4 32 4S52 10 52 23C52 34 43 39 32 39S12 34 12 23Z" fill={tint}/>
        <ellipse cx="32" cy="29" rx="10" ry="7" fill={paper} stroke="none"/>
        {[22,42].map(x=><circle key={x} cx={x} cy="21" r="2.5" stroke="none" fill="#39271f"/>)}
        <path d="M28 25Q32 23 36 25L32 29Z" fill="#9d655b" stroke="#9d655b" strokeWidth="1.5"/>
        <path d="M32 29V31Q29 34 27 31M32 31Q35 34 37 31" strokeWidth="1.6"/>
      </g>
      break
    case 'crystal':
      art = <>
        <path d="m22 52-14-9-5-22 16 5 9 21M35 52l15-7 7-24-16 6-10 20" fill="currentColor"/>
        <path d="M15 42V18L30 3l15 15v24L30 57Z" fill={tint}/>
        <path d="m15 18 15 5 15-5-15 39Zm15-15v20" fill="currentColor"/>
      </>
      break
    case 'door':
      art = <><path d="M6 54V6h7v48Z" fill="currentColor"/><path d="M13 6a44 44 0 0 1 41 44" fill="none" strokeDasharray="4 5"/><path d="M3 54h54" strokeWidth="5"/><circle cx="17" cy="15" r="2" fill={ink}/></>
      break
    case 'window':
      art = <><rect x="1" y="1" width="70" height="30" rx="2" fill={tint}/>
        <path d="M2 16h68M8 2v28M64 2v28M36 2v28" stroke={shade} strokeWidth="3"/></>
      break
    case 'iwall':
      art = <><path d="M2 2h68v28H2Z" fill={tint}/><path d="M2 16h68M19 2v14M52 2v14M36 16v14"/></>
      break
    default:
      art = <><rect x="3" y="3" width="58" height="58" rx="10" fill={tint} strokeDasharray="6 5"/><path d="M19 32h26M32 19v26" strokeWidth="4"/></>
  }
  return <svg aria-hidden="true" className="plan-symbol" viewBox={view}
    width="100%" height="100%" style={{color}} stroke={ink} strokeWidth="2.6"
    strokeLinejoin="round" strokeLinecap="round" fill="none">
    {art}
  </svg>
}
