import {useState,useEffect,useCallback,useRef} from 'react'
import {createPortal} from 'react-dom'
import './trial.css'

async function request(body){
  const res=await fetch('/api/trial',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  return {...data,deadline:Date.now()+data.expiresAt-data.now}
}
export function useTrial(){
  const [access,set]=useState({loading:true})
  const refresh=useCallback(async body=>{
    try{set(await request(body))}
    catch(e){
      if(body)throw e
      set(old=>old.sessionId?old:{failed:true})
    }
  },[])
  useEffect(()=>{
    refresh()
    const sync=()=>refresh()
    window.addEventListener('focus',sync)
    return ()=>window.removeEventListener('focus',sync)
  },[refresh])
  useEffect(()=>{
    if(!access.active)return
    const timer=setTimeout(()=>{set(old=>({...old,active:false}));refresh()},Math.max(0,access.deadline-Date.now()+50))
    return ()=>clearTimeout(timer)
  },[access,refresh])
  return {access,refresh}
}

export default function Trial({access:a,refresh,zh,busy}){
  const t=(cn,en)=>zh?cn:en
  const ref=useRef()
  const [dismiss,setDismiss]=useState(false)
  const [ending,end]=useState(false)
  const [error,showError]=useState('')
  const [pending,wait]=useState(false)
  const [now,tick]=useState(Date.now)
  const [again,restart]=useState(false)
  const invite=!a.sessionId||again
  const open=invite||ending||(!a.active&&!dismiss&&!busy)
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[])
  useEffect(()=>{if(open)ref.current?.showModal()},[open])
  const left=Math.max(0,Math.ceil((a.deadline-now)/1000))
  function close(){end(false);setDismiss(!a.active);showError('')}
  async function submit(e){
    e.preventDefault()
    if(pending)return
    const fields=Object.fromEntries(new FormData(e.currentTarget))
    wait(true);showError('')
    try{
      await refresh(invite?{action:'activate',code:fields.code}:ending?{action:'end'}:{action:'feedback',...fields,accuracy:Number(fields.accuracy)})
      end(false);setDismiss(false)
      if(again)location.reload()
    }catch(err){
      showError(err.message==='INVALID_CODE'?t('邀请码无效或已用过，请核对。','Invalid or already used code.'):err.message==='TRIAL_BUSY'?t('有请求正在处理，请稍后重试。','A request is pending. Try again shortly.'):t('暂时无法提交，请重试。','Could not submit. Try again.'))
    }finally{wait(false)}
  }
  function choices(name,title,options){
    return <fieldset><legend>{title}</legend>{options.map(([value,label])=><label key={value}><input type="radio" name={name} value={value} required/><span>{label}</span></label>)}</fieldset>
  }
  return <>
    {a.sessionId&&<div className="trial-strip">
      {a.active?<><div><strong>{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</strong> · {t('剩余','Left')} {a.remaining} {t('轮','turns')}<br/>{t('识图','Scan')} {a.scans} · {t('优化','Plans')} {a.plans}</div>
        <button disabled={busy} onClick={()=>end(true)}>{t('结束体验并反馈','End & review')}</button></>:<>
        {t('本次体验已结束','Session ended')}
        <button onClick={()=>setDismiss(false)}>{a.submitted?t('已反馈','Reviewed'):t('填写反馈','Review')}</button></>}
    </div>}
    {open&&createPortal(<dialog className="trial-card" ref={ref} onCancel={e=>{e.preventDefault();if(!invite&&!pending)close()}}>
      <form onSubmit={submit} key={invite?'start':ending?'end':'review'}>
        <header><img src="/logo.svg" width="34" height="34" alt=""/> {t('看看 · 邀请内测','KANKAN · PRIVATE BETA')}</header>
        {a.loading?<p>{t('正在读取体验进度…','Loading…')}</p>:a.failed?<button type="button" onClick={()=>refresh()}>{t('连接失败，重新连接','Connection failed. Retry')}</button>:invite?<>
          <h2>{t('来看看你的房间','Explore your room')}</h2>
          <p>{t('一个邀请码开启一次完整对话，可连续追问。激活后开始计时，请在同一浏览器中使用。','One code, one conversation. Stay in this browser after activation.')}</p>
          <div className="benefits">{t('30 分钟 · 10 轮对话 · 1 次识图 · 2 次布局优化','30 min · 10 turns · 1 scan · 2 plans')}</div>
          <input name="code" aria-label={t('邀请码','Invitation code')} required autoComplete="off" placeholder={t('输入一次性邀请码','Enter invitation code')}/>
          <button disabled={pending}>{t('开始体验','Start session')}</button>
        </>:ending?<>
          <h2>{t('现在结束体验？','End your session?')}</h2>
          <p>{t('结束后可以查看对话并填写反馈，剩余次数将失效。','You can still read your chat and leave feedback. Unused turns will expire.')}</p>
          <button disabled={pending}>{t('确认结束并反馈','End & review')}</button>
          <button className="quiet" type="button" disabled={pending} onClick={close}>{t('继续对话','Keep chatting')}</button>
        </>:a.submitted?<>
          <h2>{t('谢谢你的反馈！','Thanks for your feedback!')}</h2>
          <button type="button" onClick={close}>{t('回看对话','Read chat')}</button>
          <button type="button" className="quiet" onClick={()=>restart(true)}>{t('使用新邀请码','Use another code')}</button>
        </>:<>
          <h2>{t('这次体验怎么样？','How was your session?')}</h2>
          <p>{t('本次对话已结束。反馈不会附带聊天内容或户型图。','Session ended. Feedback excludes chat and images.')}</p>
          {choices('accuracy',t('解读准吗？ 1 不准，5 很准','Accuracy · low to high'),[1,2,3,4,5].map(n=>[n,n]))}
          {choices('helpful',t('布局优化有帮助吗？','Was the plan helpful?'),[['yes',t('有','Yes')],['no',t('没有','No')],['unused',t('没试过','Didn’t try')]])}
          {choices('pay',t('你愿意为它付费吗？','Would you pay for this?'),[['yes',t('愿意','Yes')],['maybe',t('看价格','Depends')],['no',t('不愿意','No')]])}
          <textarea name="note" maxLength={1000} placeholder={t('最想让我们改进什么？（选填）','Any suggestions? (optional)')}/>
          <button disabled={pending}>{t('提交反馈','Send feedback')}</button>
          <button className="quiet" type="button" disabled={pending} onClick={close}>{t('先回看对话','Read chat first')}</button>
        </>}
        {error&&<p role="alert">{error}</p>}
      </form>
    </dialog>,document.body)}
  </>
}
