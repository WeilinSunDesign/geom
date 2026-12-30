import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import WallEditor from './WallEditor.jsx'
import RoomImport from './RoomImport.jsx'
import { area, arrange, contained, fitInPlan, handleLocations, makePlan, roomLimits, scaleOutline, snapOpening, validOutline } from './room-outline.js'
import { requestAdvice } from './chat-api.js'
import LayoutSuggestion from './LayoutSuggestion.jsx'
import { absoluteItem, layoutOptions } from './layout-options.js'
import { fitPosition, hitCorner, resizeCursor, resizePiece, rotatePiece, rotationGrip } from './plan-geometry.js'
import Trial, { useTrial } from './Trial.jsx'
import Furniture, { furnitureColor } from './Furniture.jsx'
import PlanFurniture,{itemTitle} from './PlanFurniture.jsx'
import './studio.css'

// ─── Constants ────────────────────────────────────────────────────────────────

const {minW:MIN_ROOM_W,minH:MIN_ROOM_H,maxW:MAX_ROOM_W,maxH:MAX_ROOM_H} = roomLimits
const GRID = 16
const PX_PER_CM = 1

const WALL_T = 14

const gripGlyphs = {nw:'↖︎',ne:'↗︎',sw:'↙︎',se:'↘︎',e:'⋮',w:'⋮',s:'⋯',n:'⋯'}

function FurnitureGrips({item, selected, active, vertical = false}) {
  const singleAxis = item.isWall || item.type==='iwall'
  const alongY = vertical || (item.type==='iwall' && item.h>item.w)
  const grips = singleAxis ? (alongY ? ['n','s'] : ['w','e']) : ['nw','ne','sw','se']
  // Leave the centre free for moving small pieces, even on touchscreens.
  if (!singleAxis) {
    if (item.h>=56 || active==='e') grips.push('e')
    if (item.w>=56 || active==='s') grips.push('s')
  }
  return grips.map(c=><i key={c} aria-hidden="true"
    className={'resize-handle grip '+c} data-corner={c}
    data-selected={selected || undefined} data-resizing={active===c || undefined}
    style={{cursor:vertical?'ns-resize':resizeCursor(item,c)}}>{gripGlyphs[c]}</i>)
}

const COLOR_PALETTE = [
  '#FF2D78','#FF5C5C','#FF8C33','#FFE134','#C8EC28','#3DD68C',
  '#2ECFBD','#38D5F0','#5B8EFF','#9B5DE5','#E8A0FF','#FFF0CC','#111111',
]

// Plan footprints in cm. Bed head faces left, wardrobe front faces left.
// The second dimension of an opening is only its drawing thickness.
const FURNITURE = [
  { type:'bed',      w:200, h:150 },
  { type:'desk',     w:120, h:60 },
  { type:'wardrobe', w:60,  h:120 },
  { type:'sofa',     w:160, h:85 },
  { type:'plant',    w:40,  h:40 },
  { type:'lamp',     w:30,  h:30 },
  { type:'mirror',   w:40,  h:50 },
  { type:'crystal',  w:18,  h:18 },
  { type:'jellycat', w:24,  h:24 },
  { type:'door',     w:90,  h:WALL_T+2, isWall:true },
  { type:'window',   w:150, h:WALL_T+2, isWall:true },
  { type:'iwall',    w:120, h:WALL_T },
].map(item=>({isWall:false,...item,color:furnitureColor(item.type)}))

const initialRoom = {w:460,h:340}
const initialItems = [
  { type:'bed',      x:0,   y:58 },
  { type:'desk',     x:330, y:0 },
  { type:'plant',    x:396, y:278 },
  { type:'wardrobe', x:400, y:112 },
  { type:'door',     x:220, y:-WALL_T,edge:0 },
  { type:'window',   x:176, y:initialRoom.h,edge:2 },
].map((place,index)=>({
  ...FURNITURE.find(f=>f.type===place.type), ...place, id:String(index+1), rotation:0,
}))

const SCREEN_ANGLES = [[315,0,45],[270,null,90],[225,180,135]]
const COMPASS_ZONES  = ['N','NE','E','SE','S','SW','W','NW']

const getZone = (xP, yP, na=0) => {
  const col=xP<33?0:xP<67?1:2, row=yP<33?0:yP<67?1:2
  if (col===1&&row===1) return 'C'
  const sa=SCREEN_ANGLES[row][col]
  return COMPASS_ZONES[Math.round((((na+sa)%360)+360)%360/45)%8]
}

// Pick the largest free span on a wall facing the preferred direction.
function placeOpening(item,items,plan) {
  const options=[]
  plan.edges.forEach((edge,index)=>{
    const occupied=items.filter(i=>i.isWall && !i.wallId && i.edge===index)
      .map(i=>({start:edge.vertical?i.y+(i.h-i.w)/2:i.x,w:i.w})).sort((a,b)=>a.start-b.start)
    let start=edge.lo
    for(const opening of [...occupied,{start:edge.lo+edge.length+10,w:0}]) {
      const width=opening.start-10-start
      if (width>=item.w) {
        const center=start+width/2
        const priority=edge.dx===(item.type==='window'?-1:1)?2:edge.vertical?0:1
        options.push({score:priority*1000+width,pos:snapOpening(item,edge.vertical?edge.line:center,
          edge.vertical?center:edge.line,plan,[],index)})
      }
      start=Math.max(start,opening.start+opening.w+10)
    }
  })
  return options.sort((a,b)=>b.score-a.score)[0]?.pos
}

const isDark = hex => {
  if (!hex || !hex.startsWith('#')) return false
  const v = parseInt(hex.replace('#',''), 16)
  const r=(v>>16)&255, g=(v>>8)&255, b=v&255
  return (r*299+g*587+b*114)/1000 < 128
}

const toCm  = px => Math.round(px * PX_PER_CM)
const toIn  = px => (px * PX_PER_CM / 2.54).toFixed(1)
const fmtUnit = (px, unit) => unit==='cm' ? `${toCm(px)} cm` : `${toIn(px)}"`

// ─── Translations ─────────────────────────────────────────────────────────────

const T = {
  en: {
    appName: 'KANKAN',
    appSub: 'CYBER FENG SHUI ADVISOR',
    langBtn: '中文',
    birthYear: 'Birth Year',
    tabRoom: 'Room plan',
    unit: 'Unit',
    bagua: 'Bagua',
    add: 'Furniture',
    chatTitle: 'Ask Kankan',
    chatSub: 'ROOM INSIGHTS',
    hint: 'Click or drag to add · Drag corners to resize · Hover over the right or bottom wall to resize the room',
    mobileHint: 'Tap to add · Drag to move · Pull a corner to resize',
    resizeRoomWidth: 'Drag to change room width',
    resizeRoomHeight: 'Drag to change room height',
    resizeRoomBoth: 'Drag to change room width and height',
    placeholder: 'Ask about your space…',
    sendBtn: 'Send',
    initMsg: 'Hi, I’m Kankan. Arrange your room, then ask how your layout might support better sleep, work or relationships.',
    customBtn: '+ Custom',
    customTitle: 'Custom Furniture',
    iconLabel: 'Icon',
    nameLabel: 'Name',
    wLabel: 'W',
    hLabel: 'H',
    cancelBtn: 'Cancel',
    addBtn: 'Add to Room',
    namePlaceholder: 'e.g. Bookshelf',
    floor: 'Floor',
    storey: 'Storey',
    quick: ['Optimise my room and show a plan', 'Feng shui for relationships', 'Desk layout for career', 'Bedroom layout for sleep', 'Feng shui for prosperity'],
    zones: {
      NW:'Qián·Patrons', N:'Kǎn·Career', NE:'Gèn·Knowledge',
      W:'Duì·Creativity', C:'Centre·Health', E:'Zhèn·Family',
      SW:'Kūn·Love', S:'Lí·Fame', SE:'Xùn·Wealth',
    },
    compass: ['N','NE','E','SE','S','SW','W','NW'],
    furniture: { bed:'Bed', desk:'Desk', wardrobe:'Wardrobe', sofa:'Sofa', plant:'Plant', lamp:'Lamp', mirror:'Mirror', crystal:'Crystal', jellycat:'Jellycat', door:'Door', window:'Window', iwall:'Wall' },
    saveBtn: 'Save',
    renewBtn: 'Renew',
    layoutSaved: (isRenew) => isRenew ? 'Layout updated. I have synced your latest room.' : 'Layout saved. Ask me anything about your room.',
    errConn: '🔮 Connection issue, please try again~',
    errCrystal: '🔮 The crystal ball went dark, please try again~',
    errPhoto: '🔮 Photo analysis failed, please retry~',
  },
  zh: {
    appName: '看看',
    appSub: '赛博风水顾问',
    langBtn: 'EN',
    birthYear: '出生年份',
    tabRoom: '房间布局',
    unit: '单位',
    bagua: '八卦',
    add: '添加家具',
    chatTitle: '问问看看',
    chatSub: '空间灵感 · 即时对话',
    hint: '点击或拖入家具 · 拖动四角调整大小 · 悬停在右墙或底墙可调整房间',
    mobileHint: '点击添加家具 · 拖动移位 · 拉动四角调整大小',
    resizeRoomWidth: '拖动调整房间宽度',
    resizeRoomHeight: '拖动调整房间长度',
    resizeRoomBoth: '拖动调整房间宽度和长度',
    placeholder: '问问你的房间风水…',
    sendBtn: '发送',
    initMsg: '你好，我是看看。布置好房间后，来聊聊卧室风水、睡眠，或是书桌摆放与事业的关系。',
    customBtn: '+ 自定义',
    customTitle: '自定义家具',
    iconLabel: '图标',
    nameLabel: '名称',
    wLabel: '宽',
    hLabel: '高',
    cancelBtn: '取消',
    addBtn: '添加到房间',
    namePlaceholder: '如：书架',
    floor: '地板',
    storey: '楼层',
    quick: ['分析风水，给我一张优化布局图','卧室布局怎么看感情','书桌摆放与事业','卧室布局与睡眠','家里财位怎么布置'],
    zones: {
      NW:'乾·贵人', N:'坎·事业', NE:'艮·学识',
      W:'兑·创意', C:'中·健康', E:'震·家庭',
      SW:'坤·爱情', S:'离·名声', SE:'巽·财富',
    },
    compass: ['北','东北','东','东南','南','西南','西','西北'],
    furniture: { bed:'床', desk:'书桌', wardrobe:'衣柜', sofa:'沙发', plant:'绿植', lamp:'灯', mirror:'镜子', crystal:'水晶', jellycat:'Jellycat', door:'门', window:'窗', iwall:'墙' },
    saveBtn: '保存布局',
    renewBtn: '更新布局',
    layoutSaved: (isRenew) => isRenew ? '布局已更新，我已同步你的最新房间信息。' : '布局已保存，现在可以问我关于房间的问题了。',
    errConn: '🔮 连接出了问题，请稍后重试～',
    errCrystal: '🔮 水晶球没电了，请稍后再试～',
    errPhoto: '🔮 照片分析出了问题，请重试～',
  },
}

// ─── App ─────────────────────────────────────────────────────────────────────

export default function App() {
  const [lang, setLang] = useState(() => navigator.language.startsWith('zh') ? 'zh' : 'en')
  const zh = lang === 'zh'
  const t = T[lang]
  const { access, refresh: refreshAccess } = useTrial()

  const [roomW,      setRoomW]      = useState(initialRoom.w)
  const [roomH,      setRoomH]      = useState(initialRoom.h)
  const [outline,setOutline] = useState(null)
  const [editingWalls,setEditingWalls] = useState(false)
  const [importing,setImporting]=useState(false)
  const [previousPlan,setPreviousPlan]=useState(null)
  const [planNotice,setPlanNotice] = useState('')
  const plan=useMemo(()=>makePlan(scaleOutline(outline,roomW,roomH)),[outline,roomW,roomH])
  const contour=plan.points.map(p=>p.x+','+p.y).join(' ')
  const anchors=plan.custom && handleLocations(plan,roomW,roomH)
  const noSpace=zh?'空间不足，请先调整家具或墙体尺寸':'Not enough space. Adjust the furniture or wall dimensions.'
  useEffect(()=>{
    if (!planNotice) return
    const timer=setTimeout(()=>setPlanNotice(''),3000)
    return ()=>clearTimeout(timer)
  },[planNotice])
  const [northAngle, setNorthAngle] = useState(0)
  const [showBagua,  setShowBagua]  = useState(false)
  const [unit,       setUnit]       = useState('cm')
  const [selectedId, setSelectedId] = useState(null)
  const [floorColor, setFloorColor] = useState('#fffdf7')
  const [storey,     setStorey]     = useState('')
  const [roomResizing, setRoomResizing] = useState(false)

  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1000)

  const [colorPickId,    setColorPickId]    = useState(null)


  const [items, setItems] = useState(initialItems)

  const drag               = useRef(null)
  const roomResize         = useRef(null)
  const roomRef            = useRef(null)
  const canvasViewportRef  = useRef(null)
  const chatRef = useRef(null)
  const chatEndRef         = useRef(null)
  const dragFurnitureType  = useRef(null)
  const [roomDragOver, setRoomDragOver] = useState(false)
  const [canvasZoom, setCanvasZoom] = useState(1)

  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [movingId,        setMovingId]        = useState(null)
  const didDragRotation = useRef(false)
  const [showCustomModal, setShowCustomModal] = useState(false)
  const [customForm,      setCustomForm]      = useState({ name:'', w:60, h:60 })

  const [savedLayout, setSavedLayout] = useState(null)

  const [birthYear,  setBirthYear]  = useState('')
  const [editingDim, setEditingDim] = useState(null)
  const [dimInput,   setDimInput]   = useState('')
  const [inputValue, setInputValue] = useState('')
  const [loading,    setLoading]    = useState(false)
  const [messages,   setMessages]   = useState([{ role:'assistant', content: t.initMsg }])
  const [apiHistory, setApiHistory] = useState([])
  const [restored,restore]=useState(null)
  const sessionKey=access.sessionId && 'kankan-'+access.sessionId
  useEffect(()=>{
    if(!sessionKey)return
    try{
      const data=JSON.parse(sessionStorage.getItem(sessionKey))
      if(data){
        setRoomW(data.roomW);setRoomH(data.roomH);setOutline(data.outline)
        setItems(data.items);setNorthAngle(data.northAngle);setStorey(data.storey)
        setFloorColor(data.floorColor);setLang(data.lang);setUnit(data.unit)
        setMessages(data.messages);setApiHistory(data.apiHistory)
      }
    }catch{/* Storage disabled */}
    restore(sessionKey)
  },[sessionKey])
  useEffect(()=>{
    if(!sessionKey||restored!==sessionKey||movingId||roomResizing)return
    try{sessionStorage.setItem(sessionKey,JSON.stringify({roomW,roomH,outline,items,northAngle,storey,floorColor,lang,unit,messages,apiHistory}))}catch{/* Storage disabled */}
  },[restored,sessionKey,roomW,roomH,outline,items,northAngle,storey,floorColor,lang,unit,messages,apiHistory,movingId,roomResizing])

  useEffect(() => {
    const log = chatEndRef.current?.parentElement
    if (log) {
      const last=log.querySelector('.with-plan:nth-last-child(2)')
      log.scrollTop = last ? log.scrollTop+last.getBoundingClientRect().top-log.getBoundingClientRect().top-10 : log.scrollHeight
    }
  }, [messages, loading])
  useEffect(()=>{
    function escape(e) {
      if(e.key!=='Escape' || editingWalls || importing) return
      if(showCustomModal) setShowCustomModal(false)
      else if(colorPickId) setColorPickId(null)
      else {setSelectedId(null);setConfirmDeleteId(null)}
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[showCustomModal,colorPickId,editingWalls,importing])

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 1000)
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  useEffect(() => {
    const viewport = canvasViewportRef.current
    if (!viewport) return
    const updateZoom = () => {
      if (roomResizing) return

      const availableW = viewport.clientWidth - 4
      const availableH = viewport.clientHeight - 4
      const frameW = roomW + 2 * WALL_T + 2 * (WALL_T + 8)
      const frameH = roomH + 2 * WALL_T + 2 * (WALL_T + 8)
      setCanvasZoom(Math.max(0.42, Math.min(1.55, availableW / frameW, availableH / frameH)))
    }
    const observer = new ResizeObserver(updateZoom)
    observer.observe(viewport)
    updateZoom()
    return () => observer.disconnect()
  }, [isMobile, roomW, roomH, roomResizing])

  // ── Drag ─────────────────────────────────────────────────────────────────

  const startRoomResize = (e, axis) => {
    if (!e.isPrimary || e.button !== 0 || drag.current) return
    closeColorSwatch()
    e.preventDefault(); e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    roomResize.current = {pointerId:e.pointerId,axis,sx:e.clientX,sy:e.clientY,scale:canvasZoom,w:roomW,h:roomH}
    setSelectedId(null)
    setConfirmDeleteId(null)
    setRoomResizing(true)
  }

  const moveRoomResize = e => {
    const d = roomResize.current
    if (!d || d.pointerId !== e.pointerId) return
    e.preventDefault(); e.stopPropagation()
    resizeRoom(d.axis.includes('w')?clamp(Math.round(d.w+(e.clientX-d.sx)/d.scale),MIN_ROOM_W,MAX_ROOM_W):d.w,
      d.axis.includes('h')?clamp(Math.round(d.h+(e.clientY-d.sy)/d.scale),MIN_ROOM_H,MAX_ROOM_H):d.h)
  }

  const finishRoomResize = e => {
    if (roomResize.current?.pointerId !== e.pointerId) return
    roomResize.current = null
    setRoomResizing(false)
  }

  const nudgeRoomSize = (e, axis) => {
    const steps = {ArrowRight:['w',10],ArrowLeft:['w',-10],ArrowDown:['h',10],ArrowUp:['h',-10]}
    const step = steps[e.key]
    if (!step || !axis.includes(step[0])) return
    e.preventDefault()
    if (step[0] === 'w') resizeRoom(clamp(roomW+step[1],MIN_ROOM_W,MAX_ROOM_W),roomH)
    else resizeRoom(roomW,clamp(roomH+step[1],MIN_ROOM_H,MAX_ROOM_H))
  }

  const getCorner = (e, item) => e.target.dataset.corner ||
    hitCorner(item, e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY, canvasZoom)

  const itemPointerDown = (e, id) => {
    if (!e.isPrimary || e.button !== 0 || roomResize.current) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    closeColorSwatch()
    setSelectedId(id)
    setConfirmDeleteId(null)
    const it = items.find(i=>i.id===id)
    const wall = it.wallId ? items.find(w=>w.id===it.wallId) : null
    const vertical = wall && wall.h > wall.w
    const rendered = vertical ? {...it,w:it.h,h:it.w} : it
    const corner = e.pointerType === 'mouse' ? getCorner(e,rendered) : e.target.dataset.corner || 'move'
    drag.current = {
      mode: corner==='move' ? 'move' : `resize-${corner}`,
      id, pointerId:e.pointerId, sx:e.clientX, sy:e.clientY, scale:canvasZoom,
      orig:{ ...it, roomW, roomH },plan,
    }
  }

  const startRotation = e => {
    e.stopPropagation()
    if (!e.isPrimary || e.button!==0 || roomResize.current || drag.current) return
    didDragRotation.current = false
    closeColorSwatch()
    setConfirmDeleteId(null)
    if (selected.type==='iwall') return
    e.currentTarget.setPointerCapture(e.pointerId)
    const rect = roomRef.current.getBoundingClientRect()
    const cx = rect.left + (selected.x + selected.w/2)*canvasZoom
    const cy = rect.top + (selected.y + selected.h/2)*canvasZoom
    drag.current = {
      mode:'rotate', id:selected.id, pointerId:e.pointerId, sx:e.clientX, sy:e.clientY,
      cx,cy, startAngle:Math.atan2(e.clientY-cy,e.clientX-cx),
      orig:selected, roomW, roomH,plan,
    }
  }

  const onPointerMove = useCallback((e) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const dx=(e.clientX-d.sx)/(d.scale||1), dy=(e.clientY-d.sy)/(d.scale||1)
    if (d.id && !d.moved) {
      if (Math.hypot(dx,dy)<(d.mode==='rotate'?5:2)) return
      d.moved=true
      setMovingId(d.id)
    }


    if (d.mode==='rotate') {
      didDragRotation.current = true
      if (Math.hypot(e.clientX-d.cx,e.clientY-d.cy)<6) return
      const angle = Math.atan2(e.clientY-d.cy,e.clientX-d.cx)
      const change = rotatePiece(d.orig,(angle-d.startAngle)*180/Math.PI,d.roomW,d.roomH)
      if (d.lastRotation===change.rotation) return
      d.lastRotation = change.rotation
      const rotated={...d.orig,...change}
      const fitted=d.plan.custom?fitInPlan(rotated,d.plan):rotated
      if (fitted) setItems(prev=>prev.map(it=>it.id===d.id ? fitted : it))
      return
    }
    if (d.mode==='compass') {
      const currentAngle = Math.atan2(e.clientX-d.cx, -(e.clientY-d.cy)) * 180 / Math.PI
      const raw = ((d.startNorth - (currentAngle - d.startAngle)) % 360 + 360) % 360
      setNorthAngle(Math.round(raw / 45) * 45 % 360)
      return
    }
    if (d.mode==='move') {
      setItems(prev=>prev.map(it=>{
        if (it.id!==d.id) return it
        if (it.isWall) {
          const iwalls = prev.filter(i=>i.type==='iwall')
          const parent=iwalls.find(i=>i.id===d.orig.wallId)
          const along=(d.orig.wallOffset||0)+it.w/2
          const x=parent ? parent.x+(parent.h>parent.w?parent.w/2:along) : d.orig.x+it.w/2
          const y=parent ? parent.y+(parent.h>parent.w?along:parent.h/2) : d.orig.y+it.h/2
          return {...it,...snapOpening(it,x+dx,y+dy,d.plan,iwalls)}
        }
        const moved = {...d.orig,x:d.orig.x+dx,y:d.orig.y+dy}
        if (d.plan.custom) {
          const next=fitInPlan(moved,d.plan)
          return next && next.w===it.w && next.h===it.h ? {...it,x:next.x,y:next.y} : it
        }
        return {...it,...fitPosition(moved,d.orig.roomW,d.orig.roomH)}
      }))
    }
    else if (d.mode.startsWith('resize-')) {
      const corner = d.mode.slice(7)
      setItems(prev=>prev.map(it=>{
        if (it.id!==d.id) return it
        if (it.wallId) {
          // resize along parent wall axis (width only)
          const wall = prev.find(w=>w.id===it.wallId)
          if (!wall) return it
          const isVertWall = wall.h > wall.w
          const along = isVertWall ? dy : dx
          const end = isVertWall ? corner.startsWith('s') : corner.endsWith('e')
          const opening = {...d.orig,x:d.orig.wallOffset||0,y:0,rotation:0,roomW:Math.max(wall.w,wall.h)}
          const {x,w} = resizePiece(opening,end?'se':'sw',along,0)
          return {...it,w,wallOffset:x}
        }
        const resized={...it,...resizePiece(d.orig,corner,dx,dy)}
        if (!d.plan.custom) return resized
        if (it.isWall) {
          const edge=d.plan.edges[it.edge]
          const start=edge.vertical?resized.y+(it.h-resized.w)/2:resized.x
          return start>=edge.lo && start+resized.w<=edge.lo+edge.length ? resized : it
        }
        if (contained(resized,d.plan)) return resized
        let lo=0,hi=1,fit=it
        for (let i=0;i<12;i++) {
          const t=(lo+hi)/2
          const test={...it,...resizePiece(d.orig,corner,dx*t,dy*t)}
          if (contained(test,d.plan)) {lo=t;fit=test}
          else hi=t
        }
        return fit
      }))
    }
  }, [])

  const onPointerUp = useCallback(e=>{
    if (e.type !== 'blur' && drag.current?.pointerId !== e.pointerId) return
    drag.current = null
    setMovingId(null)
  },[])

  useEffect(()=>{
    window.addEventListener('pointermove',onPointerMove)
    const end = ['pointerup','pointercancel','blur']
    end.forEach(name=>window.addEventListener(name,onPointerUp))
    return ()=>{
      window.removeEventListener('pointermove',onPointerMove)
      end.forEach(name=>window.removeEventListener(name,onPointerUp))
    }
  },[onPointerMove,onPointerUp])

  function resizeRoom(w,h) {
    const points=scaleOutline(outline,w,h)
    const nextPlan=makePlan(points)
    const next=items.map(i=>{
      if (i.type!=='iwall' || plan.custom) return i
      return i.w>i.h ? {...i,w,x:0} : {...i,h,y:0}
    })
    const fitted=validOutline(points) && arrange(next,nextPlan,undefined,true)
    if (!fitted) {setPlanNotice(noSpace);return}
    setPlanNotice('')
    setItems(fitted)
    setRoomW(w)
    setRoomH(h)
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  const clamp = (v,lo,hi)=>Math.min(hi,Math.max(lo,v))


  const addToPlan = item => {
    const fitted=plan.custom && !item.isWall ? fitInPlan(item,plan) : item
    if (!fitted) {setPlanNotice(noSpace);return}
    const id = crypto.randomUUID()
    setItems(prev=>[...prev,{rotation:0,...fitted,id}])
    setSelectedId(id)
    setConfirmDeleteId(null)
    closeColorSwatch()
  }

  const compassDirAt = off => t.compass[Math.round(((northAngle+off)+360)%360/45)%8]

  const describeRoom = (layout=items) =>
    `top=${compassDirAt(0)}, ${toCm(roomW)}×${toCm(roomH)}cm, ` +
    (plan.custom ? 'floor area '+(area(plan.points)/10000).toFixed(2)+' m², clockwise inner wall vertices (cm from top left, x right y down) '+contour+', ' : '') +
    layout.map(item=>{
      const it=absoluteItem(item,layout)
      const xP=((it.x+it.w/2)/roomW)*100, yP=((it.y+it.h/2)/roomH)*100
      const size = it.isWall ? `width ${toCm(it.w)}cm` : `${toCm(it.w)}×${toCm(it.h)}cm`
      return `${it.customLabel||t.furniture[it.type]} (${size}, center ${Math.round(it.x+it.w/2)},${Math.round(it.y+it.h/2)} cm, ${it.rotation||0}°)→${t.zones[getZone(xP,yP,northAngle)]}`
    }).join(', ')

  // ── API ──────────────────────────────────────────────────────────────────

  const proposalStatus = suggestion => {
    const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)
    if (!same(suggestion.plan,plan) || suggestion.angle!==northAngle) return 'stale'
    if (same(suggestion.items,items)) return 'applied'
    return same(suggestion.original,items)?'ready':'stale'
  }
  const applySuggestion = suggestion => {
    const status=proposalStatus(suggestion)
    if (status==='stale' || drag.current || roomResize.current) return
    const undo=status==='applied'
    const next=undo?suggestion.original:suggestion.items
    clearSelection()
    setItems(next)
    if (savedLayout!==null) setSavedLayout(describeRoom(next))
    setPlanNotice(undo?(zh?'已恢复原布局':'Original layout restored'):(zh?'已应用建议布局':'Layout applied'))
    if (isMobile) canvasViewportRef.current?.scrollIntoView({behavior:'smooth',block:'center'})
  }

  function describeChange({from,to}) {
    const name=t.furniture[to.type]
    const dx=Math.round(to.x-from.x),dy=Math.round(to.y-from.y)
    const steps=[]
    if (dx) steps.push((zh?(dx>0?'向右':'向左'):(dx>0?'right ':'left '))+fmtUnit(Math.abs(dx),unit))
    if (dy) steps.push((zh?(dy>0?'向下':'向上'):(dy>0?'down ':'up '))+fmtUnit(Math.abs(dy),unit))
    const location=p=>Math.round(p.x+p.w/2)+','+Math.round(p.y+p.h/2)
    const zone=getZone((to.x+to.w/2)*100/roomW,(to.y+to.h/2)*100/roomH,northAngle)
    return {from,to,summary:name+' · '+steps.join(zh?'，':', '),
      description:name+' ('+location(from)+') → ('+location(to)+') '+t.zones[zone]}
  }

  const saveLayout = () => {
    const isRenew = savedLayout !== null
    const layout = describeRoom()
    setSavedLayout(layout)
    const notice = t.layoutSaved(isRenew)
    push('assistant', notice)
    if (isMobile) chatRef.current?.scrollIntoView({behavior:'smooth',block:'start'})
  }

  const sendMessage = async txt => {
    const msg=(txt||inputValue).trim(); if(!msg||loading) return
    if (!access.active) return
    setInputValue('')
    push('user',msg)
    setLoading(true)
    const hist=[...apiHistory.slice(-36),{role:'user',content:msg}]
    let options=[]
    const relevant=/房|床|风水|布局|摆|门|窗|睡|桌|财|工作|感情|事业|家具|优化|room|layout|desk|sleep|bed|feng|furniture|arrange|plan/i.test(msg)
    try {
      if(access.plans && (msg===t.quick[0] || /优化|方案|重新布置|重新摆|optimis|optimiz|rearrange|show.*plan/i.test(msg))) options=layoutOptions(items,plan,msg).map(option=>({...option,changes:option.changes.map(describeChange)}))
      const {text,layoutIndex}=await requestAdvice({
        max_tokens:1000,
        context:{language:lang,room:describeRoom(),birthYear:birthYear.length===4?birthYear:'',storey,
          layoutOptions:options.map(o=>o.changes.map(c=>c.description).join('; '))},
        messages:hist,
      },lang)
      const reply=cleanReply(text)
      const automatic=layoutIndex===undefined
      const option=automatic && relevant?options[0]:Number.isInteger(layoutIndex)?options[layoutIndex]:null
      const proposal=option && {...option,automatic,original:items,plan,angle:northAngle,top:compassDirAt(0)}
      const note=!proposal && msg===t.quick[0] && !options.length
        ? (zh?'目前没有找到能避开门窗和其他家具的更优摆法，保留原布局。':'No better placement found with the current clearances. Your plan is unchanged.'):''
      setMessages(previous=>[...previous,{role:'assistant',content:[reply,note].filter(Boolean).join('\n\n'),proposal}])
      setApiHistory([...hist,{role:'assistant',content:reply}])
    } catch (error) {
      push('assistant',error.message||t.errConn)
    } finally { await refreshAccess(); setLoading(false) }
  }

  const push = (role, content) => setMessages(p=>[...p,{role,content}])

  const cleanReply = text =>
    text
      .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}]/gu, '')
      .replace(/[*“”‘’「」『』—–]/g, '')
      .replace(/ {2,}/g, ' ')
      .trim()

  const addCustomItem = () => {
    if (!customForm.name.trim()) return
    const w = Math.max(18, Math.min(200, customForm.w))
    const h = Math.max(18, Math.min(200, customForm.h))
    addFurnitureFromPalette({type:'custom',customLabel:customForm.name.trim(),
      w,h,color:furnitureColor('custom'),isWall:false})
    setShowCustomModal(false)
    setCustomForm({ name:'', w:60, h:60 })
  }

  const addFurnitureFromPalette = f => {
    // Prefer the nearest open position so repeated taps don't stack identical items.
    let x = Math.max(0,(roomW-f.w)/2), y = Math.max(0,(roomH-f.h)/2)
    if (!f.isWall && f.type!=='iwall') {
      let best = Infinity
      for (let left=0;left<=roomW-f.w;left+=12) {
        for (let top=0;top<=roomH-f.h;top+=12) {
          const distance = Math.hypot(left-(roomW-f.w)/2,top-(roomH-f.h)/2)
          if (distance>=best || items.some(i=>left<i.x+i.w+5 && left+f.w+5>i.x && top<i.y+i.h+5 && top+f.h+5>i.y)) continue
          if (plan.custom && !contained({...f,x:left,y:top},plan)) continue
          x=left; y=top; best=distance
        }
      }
    }
    const pos = f.type==='iwall'
      ? { x:0, y:Math.round(roomH/2), w:roomW, h:WALL_T }
      : f.isWall
        ? placeOpening(f,items,plan)
        : { x, y }
    if (pos) addToPlan({...f,...pos})
    else setPlanNotice(noSpace)
  }

  // ── Color swatch picker ───────────────────────────────────────────────────

  const triggerColor = (e,id) => {
    e.stopPropagation()
    setSelectedId(id)
    setColorPickId(prev=>prev===id?null:id)
  }
  const closeColorSwatch = () => setColorPickId(null)

  const applyColor = col => {
    setItems(p => p.map(i => i.id===colorPickId ? {...i, color:col} : i))
    closeColorSwatch()
  }

  // ── Compass ───────────────────────────────────────────────────────────────

  const renderCompass = () => {
    const R=22, rad=northAngle*Math.PI/180
    const pt=(a,r)=>[R+2+Math.sin(a)*r, R+2-Math.cos(a)*r]
    return (
      <svg width={R*2+4} height={R*2+4}
        style={{cursor:'grab',display:'block',flexShrink:0,touchAction:'none'}}
        role="button" tabIndex={0} aria-label={zh?'旋转指南针':'Rotate compass'}
        onKeyDown={e=>{if (['Enter',' '].includes(e.key)) {e.preventDefault();setNorthAngle(v=>(v+45)%360)}}}
        onPointerDown={e=>{
          if(!e.isPrimary || e.button!==0) return
          e.stopPropagation()
          const rect = e.currentTarget.getBoundingClientRect()
          const cx = rect.left+R+2, cy = rect.top+R+2
          drag.current = { mode:'compass', pointerId:e.pointerId, cx, cy,
            startAngle: Math.atan2(e.clientX-cx, -(e.clientY-cy)) * 180 / Math.PI,
            startNorth: northAngle,
          }
        }}
      >
        <circle cx="24" cy="24" r="22" fill="#20382c"/>
        {[0,45,90,135,180,225,270,315].map(deg=>{
          const r=(deg-northAngle)*Math.PI/180, long=deg%90===0
          const [x1,y1]=pt(r,long?R-7:R-4), [x2,y2]=pt(r,R-2)
          return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke={long?'rgba(255,255,255,0.7)':'rgba(255,255,255,0.2)'} strokeWidth={long?1.5:1}/>
        })}
        <polygon points={`${pt(-rad,19)} ${pt(-rad+2.65,5)} ${pt(-rad-2.65,5)}`} fill="#c8ec28"/>
        <polygon points={`${pt(-rad+Math.PI,19)} ${pt(-rad+2.65,5)} ${pt(-rad-2.65,5)}`} fill="#fff"/>
        <text x={pt(-rad,13)[0]} y={pt(-rad,13)[1]+3.5} textAnchor="middle" fontSize={7} fontWeight="700" fill="#20382c" fontFamily="monospace">{t.compass[0]}</text>
        <rect x={R-2} y={R-2} width={8} height={8} rx={2} fill="#111" stroke="rgba(255,255,255,0.2)" strokeWidth={1}/>
      </svg>
    )
  }

  const floorIsDark = isDark(floorColor)

  const selected = items.find(item=>item.id===selectedId)
  const turn = selected && !selected.isWall && rotationGrip(selected,roomW,roomH,canvasZoom)
  const turnLabel = selected?.type==='iwall'
    ? (zh?'旋转隔墙 90°':'Rotate partition 90°')
    : (zh?'点击旋转 45°，或拖动调整方向':'Click to rotate 45° or drag to turn')
  const activeGrip = movingId && drag.current?.mode.startsWith('resize-') ? drag.current.mode.slice(7) : null
  const itemSize = item => item.isWall
    ? `${zh?'洞口宽':'Opening width'} ${fmtUnit(item.w,unit)}`
    : `${fmtUnit(item.w,unit)} × ${fmtUnit(item.h,unit)}`
  const clearSelection = () => {
    setSelectedId(null)
    setConfirmDeleteId(null)
    closeColorSwatch()
  }
  const rotateSelected = () => {
    const it = selected
    if (it.type!=='iwall') {
      const rotated={...it,...rotatePiece(it,45,roomW,roomH)}
      const fitted=plan.custom?fitInPlan(rotated,plan):rotated
      if (!fitted) {setPlanNotice(noSpace);return}
      setItems(prev=>prev.map(i=>i.id===it.id?fitted:i))
      return
    }
    setItems(prev=>{
      const iw=prev.find(i=>i.id===it.id); if(!iw) return prev
      const cx=iw.x+iw.w/2, cy=iw.y+iw.h/2
      const isHoriz=iw.w>=iw.h
      let newIwall
      if (isHoriz) {
        const nw=WALL_T, nh=Math.min(roomH,Math.max(iw.w,40))
        newIwall={...iw,w:nw,h:nh,x:clamp(cx-nw/2,0,roomW-nw),y:clamp(cy-nh/2,0,roomH-nh),rotation:0}
      } else {
        const nh=WALL_T, nw=Math.min(roomW,Math.max(iw.h,40))
        newIwall={...iw,w:nw,h:nh,x:clamp(cx-nw/2,0,roomW-nw),y:clamp(cy-nh/2,0,roomH-nh),rotation:0}
      }
      if (plan.custom) newIwall=fitInPlan(newIwall,plan)
      if (!newIwall || prev.some(ch=>ch.wallId===iw.id && ch.w>Math.max(newIwall.w,newIwall.h))) return prev
      const oldLen=isHoriz?iw.w:iw.h
      const newLen=isHoriz?newIwall.h:newIwall.w
      return prev.map(i=>{
        if (i.id===iw.id) return newIwall
        if (i.wallId===iw.id) {
          const ratio=oldLen>0?(i.wallOffset||0)/oldLen:0
          return {...i,wallOffset:clamp(Math.round(ratio*newLen),0,newLen-i.w)}
        }
        return i
      })
    })
  }

  const loadPlan = ({w,h,points,items:next,history=[],saved=null})=>{
    clearSelection()
    setOutline(points.length>4?points:null)
    setRoomW(w);setRoomH(h);setItems(next)
    setSavedLayout(saved);setApiHistory(history);setPlanNotice('')
  }

  const dimension = (key, size, setSize, min, max, label) => {
    if (editingDim!==key) return <button title={label} aria-label={label} onClick={()=>{
      setDimInput(String(unit==='cm'?toCm(size):toIn(size)))
      setEditingDim(key)
    }}>{fmtUnit(size,unit)}</button>
    return <input autoFocus type="number" step="any" aria-label={label} value={dimInput}
      onChange={e=>setDimInput(e.target.value)}
      onKeyDown={e=>{
        if(e.key==='Enter') e.currentTarget.blur()
        if(e.key==='Escape') setEditingDim(null)
      }}
      onBlur={()=>{
        if(Number(dimInput)>0) setSize(clamp(Math.round(Number(dimInput)*(unit==='cm'?1:2.54)),min,max))
        setEditingDim(null)
      }}/>
  }

  return (
    <div className="studio" lang={lang}>
      {importing&&<RoomImport zh={zh} access={access} refresh={refreshAccess}
        onClose={()=>setImporting(false)}
        onApply={result=>{
          const imported=result.items.map(item=>({...item,color:furnitureColor(item.type)}))
          setPreviousPlan({w:roomW,h:roomH,points:plan.points,items,imported,history:apiHistory,saved:savedLayout})
          loadPlan({...result,items:imported})
          setImporting(false)
        }}/>}
      {editingWalls&&<WallEditor initial={plan.points} items={items} zh={zh} unit={unit}
        onCancel={()=>setEditingWalls(false)}
        onApply={(points,b,fitted)=>{
          setOutline(points.length>4?points:null)
          setRoomW(b.w);setRoomH(b.h);setItems(fitted)
          clearSelection();setEditingWalls(false);setPlanNotice('')
        }}/>}

      {/* ── Custom furniture modal ── */}
      {showCustomModal&&(
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:300,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={()=>setShowCustomModal(false)}>
          <div style={{background:'#fff',borderRadius:22,padding:28,width:340,fontFamily:'inherit',boxShadow:'0 24px 64px rgba(0,0,0,0.3)'}}
            onClick={e=>e.stopPropagation()}>
            <h2 style={{margin:'0 0 20px',fontSize:16,fontWeight:700,color:'#111'}}>{t.customTitle}</h2>

            <div style={{marginBottom:14}}>
              <div style={{fontSize:10,fontWeight:700,color:'#999',letterSpacing:'1.5px',marginBottom:6,textTransform:'uppercase'}}>{t.nameLabel}</div>
              <input autoFocus aria-label={t.nameLabel} value={customForm.name} onChange={e=>setCustomForm(f=>({...f,name:e.target.value}))}
                placeholder={t.namePlaceholder} maxLength={12}
                onKeyDown={e=>e.key==='Enter'&&addCustomItem()}
                style={{width:'100%',padding:'10px 14px',border:'1.5px solid #eee',background:'#fff',color:'#111',fontFamily:'inherit',fontSize:13,outline:'none',borderRadius:10,boxSizing:'border-box'}}/>
            </div>

            <div style={{marginBottom:24,display:'flex',gap:10}}>
              {[['w',t.wLabel],['h',t.hLabel]].map(([k,lbl])=>(
                <div key={k} style={{flex:1}}>
                  <div style={{fontSize:10,fontWeight:700,color:'#999',letterSpacing:'1.5px',marginBottom:6,textTransform:'uppercase'}}>{lbl} (cm)</div>
                  <input type="number" aria-label={lbl} value={customForm[k]} min={18} max={200}
                    onChange={e=>setCustomForm(f=>({...f,[k]:e.target.value}))}
                    style={{width:'100%',padding:'10px 14px',border:'1.5px solid #eee',background:'#fff',color:'#111',fontFamily:'inherit',fontSize:13,outline:'none',borderRadius:10,boxSizing:'border-box'}}/>
                </div>
              ))}
            </div>

            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button onClick={()=>setShowCustomModal(false)}
                style={{padding:'10px 20px',border:'1.5px solid #eee',background:'transparent',color:'#111',fontFamily:'inherit',fontSize:13,fontWeight:600,cursor:'pointer',borderRadius:999}}>
                {t.cancelBtn}
              </button>
              <button onClick={addCustomItem} disabled={!customForm.name.trim()}
                style={{padding:'10px 20px',border:'none',background:customForm.name.trim()?'#111':'#eee',color:customForm.name.trim()?'#fff':'#aaa',fontFamily:'inherit',fontSize:13,fontWeight:600,cursor:customForm.name.trim()?'pointer':'not-allowed',borderRadius:999,transition:'all 0.15s'}}>
                {t.addBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="mast">
        <img src="/logo.svg" alt="" width="37" height="37"/>
        <h1>{t.appName}</h1>
        <span className="brand-sub">{t.appSub}</span>
        <label>{t.birthYear}
          <input value={birthYear} inputMode="numeric" maxLength={4} placeholder="2000"
            onChange={e=>setBirthYear(e.target.value.replace(/\D/g,''))}/>
        </label>
        <button onClick={()=>{
          const next=zh?'en':'zh'
          setLang(next)
          setMessages(prev=>prev.map((m,i)=>i===0?{...m,content:T[next].initMsg}:m))
        }}>{t.langBtn}</button>
      </header>

      <main className="workbench">
        <aside className="catalog panel">
          <h2>{t.add}</h2>
          <div className="catalog-items">
            {FURNITURE.map(f=><button key={f.type} draggable type="button"
              title={f.type==='iwall'?t.furniture[f.type]:t.furniture[f.type]+' · '+itemSize(f)}
              onClick={()=>addFurnitureFromPalette(f)}
              onDragStart={e=>{
                e.dataTransfer.effectAllowed='copy'
                e.dataTransfer.setData('text/plain',f.type)
                dragFurnitureType.current=f.type
              }}
              onDragEnd={()=>{dragFurnitureType.current=null;setRoomDragOver(false)}}>
              <Furniture type={f.type}/><span>{t.furniture[f.type]}</span>
            </button>)}
            <button className="custom" onClick={()=>setShowCustomModal(true)}>
              <Furniture type="custom"/><span>{zh?'自定义':'Custom'}</span>
            </button>
          </div>
        </aside>

        <section className="planner panel">
          <div className="tools">
            <h2>{t.tabRoom}</h2>
            <button className="edit-walls" disabled={loading||!access.active||!access.scans} onClick={()=>setImporting(true)}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.6" fill="none">
                <rect x="2" y="2" width="16" height="16" rx="3"/><path d="M2 15l5-5 3 3 4-5 4 5"/><circle cx="7" cy="6" r="1.5"/>
              </svg>{zh?'识图导入':'Import plan'}
            </button>
            <button className="edit-walls" onClick={()=>setEditingWalls(true)}>
              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.7" fill="none">
                <path d="M3 3h8v6h6v8H3Z" strokeLinejoin="round"/><path d="M1 3h4m10 14h4" strokeWidth="4"/>
              </svg>{zh?'编辑墙体':'Edit walls'}
            </button>
            <div className="segmented" role="group" aria-label={t.unit}>
              {['cm','inch'].map(u=><button key={u} aria-pressed={unit===u}
                onClick={()=>setUnit(u)}>{u==='cm'?'CM':'IN'}</button>)}
            </div>
            <div className="finishes">
              {t.floor}
              {['#fffdf7','#d9c7ab','#53615a'].map((col,i)=><button key={col}
                aria-label={(zh?['米白','浅木','深绿灰']:['Ivory','Oak','Slate'])[i]}
                style={{background:col}} aria-pressed={floorColor===col} onClick={()=>setFloorColor(col)}/>)}
            </div>
            <button className="bagua" aria-pressed={showBagua} onClick={()=>setShowBagua(v=>!v)}>
              <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M6 1h8l5 5v8l-5 5H6l-5-5V6Z"/><circle cx="10" cy="10" r="5"/><path d="M10 5c-4 0-4 5 0 5s4 5 0 5"/>
              </svg>{t.bagua}
            </button>
          </div>
          <div className="plan-meta">
            {renderCompass()}
              <label style={{display:'flex',alignItems:'center',gap:6,fontSize:11,fontWeight:800,color:'#59675b',whiteSpace:'nowrap'}}>
                {t.storey}
                <input type="number" inputMode="numeric" min="-20" max="200" step="1"
                  value={storey} placeholder="—" aria-label={t.storey}
                  onChange={e=>{if (/^-?\d{0,3}$/.test(e.target.value)) setStorey(e.target.value)}}
                  onBlur={()=>setStorey(value=>value === '' || value === '-' ? '' : String(clamp(Number(value),-20,200)))}
                  style={{width:isMobile?50:58,padding:'6px 7px',border:'1px solid #dce4d8',borderRadius:9,background:'#fff',color:'#142017',fontSize:12,fontWeight:700,fontFamily:'inherit',textAlign:'center',outline:'none'}}/>
              </label>
            <div className="dimensions">
              {dimension('w',roomW,w=>resizeRoom(w,roomH),MIN_ROOM_W,MAX_ROOM_W,zh?'房间宽度':'Room width')}
              <span>×</span>
              {dimension('h',roomH,h=>resizeRoom(roomW,h),MIN_ROOM_H,MAX_ROOM_H,zh?'房间长度':'Room length')}
            </div>
          </div>
          <div ref={canvasViewportRef} className="viewport" onClick={clearSelection}>
            <div style={{position:'relative',padding:`${WALL_T+8}px ${WALL_T+8}px`,margin:'auto',zoom:canvasZoom}}>
              {/* Direction labels */}
              {[
                {lbl:compassDirAt(0),   s:{top:6,           left:'50%',transform:'translateX(-50%)'}},
                {lbl:compassDirAt(180), s:{bottom:6,         left:'50%',transform:'translateX(-50%)'}},
                {lbl:compassDirAt(270), s:{top:'50%',        left:6,    transform:'translateY(-50%)'}},
                {lbl:compassDirAt(90),  s:{top:'50%',        right:6,   transform:'translateY(-50%)'}},
              ].map(({lbl,s},i)=>(
                <span key={i} className="direction" style={s}>{lbl}</span>
              ))}

              {/* ── Outer wall shell (double-line effect) ── */}
              <div className={plan.custom?'shell shaped':'shell'} style={{position:'relative', width:roomW+2*WALL_T, height:roomH+2*WALL_T}}>
                {/* Inner wall line */}
                {plan.custom ? <svg className="outline-wall" aria-hidden="true" width={roomW+2*WALL_T} height={roomH+2*WALL_T}>
                  <g transform={'translate('+WALL_T+' '+WALL_T+')'} fill="none">
                    <polygon points={contour} stroke="#344d40" strokeWidth={2*WALL_T}/>
                    <polygon points={contour} stroke="#e3e9df" strokeWidth={2*WALL_T-4}/>
                    <polygon points={contour} stroke="#344d40" strokeWidth="3"/>
                  </g>
                </svg> : <div style={{position:'absolute',inset:WALL_T-1,border:'1.5px solid #344d40',pointerEvents:'none',zIndex:2}}/>}

                {/* Inner floor (roomRef) — overflow:visible so wall items extend into wall zone */}
                <div ref={roomRef}
                  onDragOver={e=>{ e.preventDefault(); e.dataTransfer.dropEffect='copy'; setRoomDragOver(true) }}
                  onDragLeave={()=>setRoomDragOver(false)}
                  onDrop={e=>{
                    e.preventDefault()
                    setRoomDragOver(false)
                    const type = dragFurnitureType.current
                    if (!type) return
                    const f = FURNITURE.find(f=>f.type===type)
                    if (!f || !roomRef.current) return
                    const rect = roomRef.current.getBoundingClientRect()
                    const dropX = (e.clientX - rect.left) / canvasZoom
                    const dropY = (e.clientY - rect.top) / canvasZoom
                    let pos
                    if (f.type === 'iwall') {
                      const y = clamp(dropY - WALL_T/2, 0, roomH - WALL_T)
                      pos = { x:0, y, w:roomW, h:WALL_T }
                    } else if (f.isWall) {
                      const iwalls = items.filter(i=>i.type==='iwall')
                      pos = snapOpening(f,dropX,dropY,plan,iwalls)
                    } else {
                      pos = { x:clamp(dropX-f.w/2,0,roomW-f.w), y:clamp(dropY-f.h/2,0,roomH-f.h) }
                    }
                    if (pos) addToPlan({...f,...pos})
                    else setPlanNotice(noSpace)
                    dragFurnitureType.current = null
                  }}
                  style={{
                    position:'absolute', left:WALL_T, top:WALL_T,
                    width:roomW, height:roomH,
                    overflow:'visible', userSelect:'none',zIndex:1,
                  }}
                >
                <div className="floor-surface" style={{
                    position:'absolute',inset:0,pointerEvents:'none',
                    clipPath:plan.custom?'polygon('+plan.points.map(p=>p.x+'px '+p.y+'px').join(',')+')':undefined,
                    background: roomDragOver ? 'rgba(91,142,255,0.06)' : floorColor,
                    outline: roomDragOver ? '2px dashed #5B8EFF' : 'none',
                    backgroundImage:`linear-gradient(${floorIsDark?'rgba(255,255,255,0.06)':'rgba(0,0,0,0.04)'} 1px,transparent 1px),linear-gradient(90deg,${floorIsDark?'rgba(255,255,255,0.06)':'rgba(0,0,0,0.04)'} 1px,transparent 1px)`,
                    backgroundSize:`${GRID}px ${GRID}px`,
                  }}
                >
                {/* Bagua */}
                {showBagua&&[0,1,2].flatMap(row=>[0,1,2].map(col=>{
                  const sa=SCREEN_ANGLES[row][col]
                  const zoneKey=(col===1&&row===1)?'C':COMPASS_ZONES[Math.round((((northAngle+sa)%360)+360)%360/45)%8]
                  const label=t.zones[zoneKey]
                  return (
                    <div key={zoneKey} className="sector" style={{left:`${col*100/3}%`,top:`${row*100/3}%`,color:floorIsDark?'#fff':'#334d3c'}}>
                      <span>{label.replace('·','\n')}</span>
                    </div>
                  )
                }))}

                </div>
                {/* Furniture items */}
                {items.map(it=>{
                  if (it.wallId) return null  // rendered inside parent iwall
                  const isSel=selectedId===it.id
                  const isIwall=it.type==='iwall'
                  const isWallItem=it.isWall
                  const iwallChildren=isIwall?items.filter(ch=>ch.wallId===it.id):[]
                  const renderWallChild=ch=>{
                    const chSel=selectedId===ch.id
                    const isVertIwall=it.h>it.w
                    // For vertical iwalls: ch.w = opening size (now rendered vertically), ch.h = wall thickness
                    const cW=isVertIwall?ch.h:ch.w, cH=isVertIwall?ch.w:ch.h
                    const posStyle=isVertIwall
                      ?{left:-1,top:ch.wallOffset||0,width:cW,height:cH}
                      :{left:ch.wallOffset||0,top:-1,width:cW,height:cH}
                    return (
                      <div key={ch.id} className="piece" title={t.furniture[ch.type]}
                        onPointerDown={e=>itemPointerDown(e,ch.id)}
                        onClick={e=>e.stopPropagation()}
                        style={{position:'absolute',...posStyle,
                          display:'flex',alignItems:'center',justifyContent:'center',
                          zIndex:chSel?10:2,userSelect:'none',cursor:'grab',
                          outline:chSel?'2px solid #C8EC28':'none',
                        }}>
                        <PlanFurniture item={ch} vertical={isVertIwall}/>
                        <FurnitureGrips item={ch} selected={chSel} vertical={isVertIwall}
                          active={movingId===ch.id?activeGrip:null}/>
                      </div>
                    )
                  }
                  return (
                    <div key={it.id} className={`piece ${isIwall?'partition':''} ${isSel?'chosen':''}`}
                      title={it.customLabel||t.furniture[it.type]} onPointerDown={e=>itemPointerDown(e,it.id)}
                      role="button" tabIndex={0} aria-label={it.customLabel||t.furniture[it.type]}
                      onKeyDown={e=>{
                        if (e.key==='Enter'||e.key===' ') {
                          e.preventDefault();clearSelection();setSelectedId(it.id)
                        }
                      }}
                      onDoubleClick={e=>isWallItem||isIwall?null:triggerColor(e,it.id)}
                      onClick={e=>e.stopPropagation()}
                      onMouseMove={e=>{ if(drag.current) return; e.currentTarget.style.cursor=resizeCursor(it,getCorner(e,it)) }}
                      style={{
                        position:'absolute',left:it.x,top:it.y,width:it.w,height:it.h,
                        cursor:movingId===it.id?'grabbing':'grab',
                        display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',
                        zIndex:isSel?50:isWallItem?3:1,
                        userSelect:'none',overflow:'visible',
                        transform:`rotate(${it.rotation||0}deg)`,transformOrigin:'center center',

                      }}
                    >
                      {it.type==='door'&&<svg className="door-swing" aria-hidden="true" viewBox="0 0 64 64"
                        style={{transform:it.flip?'rotate(180deg)':'none'}}>
                        <path d="M3 60A57 57 0 0 0 60 3" fill="none" stroke="#ad7549" strokeWidth="1.5" strokeDasharray="4 3"/>
                        <path d="M3 3v57" stroke={it.color} strokeWidth="5"/>
                      </svg>}
                      <PlanFurniture item={it}/>
                      {it.customLabel&&<span className="custom-name">{it.customLabel}</span>}
                      <FurnitureGrips item={it} selected={isSel} active={movingId===it.id?activeGrip:null}/>
                      {iwallChildren.map(ch=>renderWallChild(ch))}
                    </div>
                  )
                })}

                {turn && <button type="button" className="rotation-handle"
                  title={turnLabel} aria-label={turnLabel}
                  data-turning={movingId===selected.id && drag.current?.mode==='rotate' || undefined}
                  style={{left:turn.x,top:turn.y,width:turn.size,height:turn.size,
                    '--reach':turn.gap+'px','--radius':turn.size/2+'px','--angle':turn.angle+'deg'}}
                  onPointerDown={startRotation}
                  onDoubleClick={e=>e.stopPropagation()}
                  onClick={e=>{
                    e.stopPropagation()
                    if (e.detail===0 || !didDragRotation.current) rotateSelected()
                    didDragRotation.current=false
                  }}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 10a8.3 8.3 0 1 0-.9 6M20 4v6h-6"/>
                  </svg>
                </button>}

              </div>{/* /inner floor (roomRef) */}
              {[
                {axis:'w',label:t.resizeRoomWidth,glyph:'⋮',style:{right:-12,top:anchors?anchors.rightY+WALL_T:'30%',transform:'translateY(-50%)',width:24,height:48,cursor:'ew-resize'}},
                {axis:'h',label:t.resizeRoomHeight,glyph:'⋯',style:{bottom:-12,left:anchors?anchors.bottomX+WALL_T:'25%',transform:'translateX(-50%)',width:48,height:24,cursor:'ns-resize'}},
                {axis:'wh',label:t.resizeRoomBoth,glyph:'↘',style:{right:anchors?roomW-anchors.corner.x-14:-14,bottom:anchors?roomH-anchors.corner.y-14:-14,width:30,height:30,cursor:'nwse-resize'}},
              ].map(handle=>(
                <button key={handle.axis} type="button" className="resize-handle room-resize-handle"
                  data-resizing={roomResizing && roomResize.current?.axis===handle.axis ? 'true' : undefined}
                  title={handle.label} aria-label={handle.label}
                  onPointerDown={e=>startRoomResize(e,handle.axis)}
                  onPointerMove={moveRoomResize}
                  onPointerUp={finishRoomResize}
                  onPointerCancel={finishRoomResize}
                  onLostPointerCapture={finishRoomResize}
                  onKeyDown={e=>nudgeRoomSize(e,handle.axis)}
                  style={handle.style}>{handle.glyph}</button>
              ))}
              </div>{/* /outer wall shell */}
            </div>{/* /padding wrapper */}
          </div>{/* /canvas scroll area */}

          <div className="plan-actions">
            {previousPlan?.imported===items&&!selected&&<button className="edit-walls" onClick={()=>{
              loadPlan(previousPlan);setPreviousPlan(null)
            }}>{zh?'撤销导入':'Undo import'}</button>}
            {planNotice&&<span role="status" className="plan-notice">{planNotice}</span>}
            {selected ? <div className="selection">
              <div className="selection-name">
                <strong>{selected.customLabel||itemTitle(selected,zh,t.furniture[selected.type])}</strong>
                <small>{itemSize(selected)}</small>
              </div>
              {confirmDeleteId===selected.id ? <>
                <button className="danger" onClick={()=>{
                  setItems(prev=>prev.filter(i=>i.id!==selected.id&&i.wallId!==selected.id))
                  clearSelection()
                }}>{zh?'确认删除':'Delete?'}</button>
                <button onClick={()=>setConfirmDeleteId(null)}>{t.cancelBtn}</button>
              </> : <>
                {!selected.isWall&&selected.type!=='iwall'&&<button aria-expanded={!!colorPickId}
                  onClick={e=>triggerColor(e,selected.id)}><i style={{background:selected.color}}/>{zh?'换色':'Colour'}</button>}
                <button className="danger" onClick={()=>{closeColorSwatch();setConfirmDeleteId(selected.id)}}>{zh?'删除':'Delete'}</button>
                <button onClick={clearSelection}>{zh?'完成':'Done'}</button>
              </>}
              {colorPickId===selected.id&&<div className="swatches">
                {[furnitureColor(selected.type),...COLOR_PALETTE].map(col=>
                  <button key={col} aria-label={col} aria-pressed={col===selected.color}
                    style={{background:col}} onClick={()=>applyColor(col)}/>)}
              </div>}
            </div> : <p>{isMobile?t.mobileHint:t.hint}</p>}
            <button className="save" onClick={()=>{saveLayout();clearSelection()}}>
              <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true">
                <path d="M3 10l5 5 9-10"/>
              </svg>{savedLayout?t.renewBtn:t.saveBtn}
            </button>
          </div>
        </section>

        <section className="advisor panel" ref={chatRef}>
          <div className="chat-heading">
            <img src="/logo.svg" alt="" width="34" height="34"/>
            <div><h2>{t.chatTitle}</h2><small>{t.chatSub}</small></div>
          </div>
          <Trial access={access} refresh={refreshAccess} zh={zh} busy={loading||importing}/>

          {/* Messages */}
          <div className="conversation" role="log" aria-live="polite">
            {messages.map((msg,i)=>(
              <div key={i} className={i===0?'welcome':msg.role==='user'?'question':msg.proposal?'reply with-plan':'reply'}>
                {i===0 && <span className="welcome-art" aria-hidden="true">
                  <svg viewBox="0 0 108 92" fill="none" stroke="currentColor" strokeWidth="1.3">
                    <circle cx="54" cy="46" r="39" strokeDasharray="2 4"/>
                    <path d="M41 14h26l19 19v26L67 78H41L22 59V33Z"/>
                    <path d="M32 46Q54 19 76 46Q54 73 32 46Z" fill="#fcfff0"/>
                    <circle cx="54" cy="46" r="10" fill="currentColor"/>
                    <circle cx="57" cy="43" r="3" fill="#fcfff0"/>
                    <path d="M54 1v18m0 54v18M6 46h19m58 0h19" />
                  </svg>
                </span>}
                {msg.proposal ? <>
                  <LayoutSuggestion proposal={msg.proposal} zh={zh} status={proposalStatus(msg.proposal)} onApply={applySuggestion}/>
                  <span className="reply-text">{msg.content}</span>
                </> : msg.content}
              </div>
            ))}
            {loading&&(
              <div style={{display:'flex',gap:8,alignItems:'flex-start'}}>
                <div style={{width:28,height:28,borderRadius:'50%',background:'#111',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <img src="/logo.svg" style={{width:19,height:19,objectFit:'contain'}} alt=""/>
                </div>
                <div style={{padding:'12px 16px',borderRadius:'18px 18px 18px 4px',background:'#f5f5f5',display:'flex',gap:5,alignItems:'center'}}>
                  {[0,1,2].map(n=><div key={n} style={{width:6,height:6,background:'#ccc',borderRadius:'50%',animation:`bounce 1.2s ease-in-out ${n*0.2}s infinite`}}/>)}
                </div>
              </div>
            )}
            <div ref={chatEndRef}/>
          </div>

          <div className="suggestions">
            {t.quick.map((p,i)=><button key={p} disabled={loading||!access.active||(!i&&!access.plans)} onClick={()=>sendMessage(p)}>
              <span>{p}</span>{i===0&&<span aria-hidden="true">↗</span>}
            </button>)}
          </div>
          <form className="composer" onSubmit={e=>{e.preventDefault();sendMessage()}}>
            <input disabled={!access.active} value={inputValue} onChange={e=>setInputValue(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault()}}
              aria-label={t.placeholder} placeholder={t.placeholder}/>
            <button disabled={loading||!access.active||!inputValue.trim()} aria-label={t.sendBtn} title={t.sendBtn}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M10 17V3m-6 6 6-6 6 6"/>
              </svg>
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}
