import {useEffect,useRef,useState} from 'react'
import {requestScan} from './chat-api.js'
import {importPlan} from './import-plan.js'
import {absoluteItem} from './layout-options.js'
import PlanFurniture from './PlanFurniture.jsx'
import './room-import.css'

async function prepare(file) {
  if(!file || file.size>15*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error()
  const bitmap=await createImageBitmap(file)
  try {
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')
    for(const limit of [1440,1100,850]) {
      const scale=Math.min(1,limit/Math.max(bitmap.width,bitmap.height))
      canvas.width=Math.round(bitmap.width*scale)
      canvas.height=Math.round(bitmap.height*scale)
      if(Math.min(canvas.width,canvas.height)<80) throw Error()
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const image=canvas.toDataURL('image/jpeg',.86)
      if(image.length<=850000) return image
    }
    throw Error()
  } finally {bitmap.close()}
}

export default function RoomImport({zh,access,refresh,onClose,onApply}) {
  const dialog=useRef(null),input=useRef(null)
  const [image,setImage]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [scan,setScan]=useState(null)
  const [width,setWidth]=useState(''),[height,setHeight]=useState('')
  const say=(cn,en)=>zh?cn:en
  const result=scan&&importPlan(scan,Number(width),Number(height))
  useEffect(()=>{
    const el=dialog.current
    el.showModal()
    return ()=>el.close()
  },[])
  async function choose(file) {
    if(!file||busy)return
    setBusy(true);setError('');setScan(null);setImage('')
    try {setImage(await prepare(file))}
    catch {setError(say('请使用清晰的 JPG、PNG 或 WebP 图片，最大 15 MB。','Choose a clear JPG, PNG or WebP up to 15 MB.'))}
    finally {setBusy(false)}
  }
  async function recognize() {
    if(busy||!image)return
    setBusy(true);setError('')
    try {
      const detected=await requestScan(image,zh?'zh':'en')
      setScan(detected);setWidth(detected.width);setHeight(detected.height)
      await refresh()
    } catch(err) {setError(err.message);await refresh()}
    finally {setBusy(false)}
  }
  return <dialog ref={dialog} className="room-import" aria-labelledby="import-heading"
    onCancel={e=>{e.preventDefault();onClose()}}
    onPaste={e=>choose(e.clipboardData.files[0])}
    onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();choose(e.dataTransfer.files[0])}}>
    <h2 id="import-heading">{say('识图导入','Import floor plan')}</h2>
    <p>{say('选择单个房间的俯视平面图或截图。请先裁掉地址、姓名等隐私信息。','Use a top-down plan of one room. Crop out names, addresses and private details.')}</p>
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp"
      onChange={e=>{choose(e.target.files[0]);e.target.value=''}}/>
    <div className="scan-images">
      <button className="scan-file" disabled={busy} onClick={()=>input.current.click()}>
        {image?<><img src={image} alt={say('原图','Source')}/>{say('更换图片','Change image')}</>:
          <><svg aria-hidden="true" viewBox="0 0 32 32" width="40" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="3" width="26" height="26" rx="5"/><circle cx="11" cy="11" r="3"/><path d="m4 24 7-6 4 3 6-8 8 10"/>
          </svg>{say('选择、拖入或粘贴图片','Choose, drop or paste a plan')}<small>JPG · PNG · WebP · 15 MB</small></>}
      </button>
      {result&&<figure>
        <svg className="scan-drawing" viewBox={[-22,-22,result.w+44,result.h+44].join(' ')}>
          <polygon points={result.points.map(p=>p.x+','+p.y).join(' ')} fill="#fffdf7" stroke="#6e8775" strokeWidth="10"/>
          {result.items.map(item=>{
            const {x,y,w,h,rotation}=absoluteItem(item,result.items)
            return <g key={item.id} transform={'translate('+x+' '+y+') rotate('+rotation+' '+w/2+' '+h/2+')'}>
              <svg width={w} height={h}><PlanFurniture item={item}/></svg>
            </g>
          })}
        </svg>
        <figcaption>{say('识别结果 · '+result.items.length+' 个物件',result.items.length+' objects detected')}</figcaption>
      </figure>}
    </div>
    {scan?<><div className="scan-size">
      <label>{say('宽度','Width')} <input type="number" min="240" max="640" value={width} onChange={e=>setWidth(e.target.value)}/> cm</label>
      <label>{say('长度','Depth')} <input type="number" min="160" max="480" value={height} onChange={e=>setHeight(e.target.value)}/> cm</label>
    </div>
    {!result?<p role="alert">{say('请填写整数，宽 240–640 cm，长 160–480 cm。','Enter whole cm. Width 240–640, depth 160–480.')}</p>:<>
      {result.simplified&&<p role="alert">{say('轮廓无法还原，暂用矩形，导入后请编辑墙体。','Outline simplified to a rectangle. Edit walls after import.')}</p>}
      {result.skipped>0&&<p role="alert">{say('有 '+result.skipped+' 个物件未能放入。',result.skipped+' objects omitted.')}</p>}
      <p>{scan.measured?say('请核对图上尺寸。','Verify the dimensions.'):say('尺寸为估算值，请按实测校正。','Dimensions are estimates. Please correct them.')}
        {say('导入将替换当前墙体和家具，请核对门窗、朝向与摆放。','Import replaces walls and furniture. Check openings, orientation and placement.')}</p>
    </>}</>:<p>{say('点击开始识别后，压缩图会发送至 AI 服务，可能产生模型调用费用。','Recognition sends the compressed image to the AI service and may incur API charges.')}
      {say('仅限成功识图一次，不占提问次数。','One successful scan, separate from chat turns.')}</p>}
    {error&&<p role="alert">{error}</p>}
    <footer><button onClick={onClose}>{say('取消','Cancel')}</button>
      <button className="scan-primary" disabled={busy||!image||!!scan&&!result||!scan&&(!access.active||!access.scans)}
        onClick={()=>scan?onApply(result):recognize()}>
        {busy?say('处理中…','Processing…'):scan?say('确认导入','Confirm import'):say('开始识别','Start recognition')}
      </button></footer>
  </dialog>
}
