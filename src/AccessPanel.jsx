import { useEffect, useState } from 'react'
import { handleAuthCallback, login, logout, signup } from '@netlify/identity'

export function useAccess() {
  const [access, setAccess] = useState({ enabled: false, loading: true })
  const refresh = async () => {
    try {
      const response = await fetch('/api/usage', { credentials: 'same-origin' })
      if (!response.ok) throw new Error('usage unavailable')
      setAccess({ ...(await response.json()), loading: false })
    } catch { setAccess({ enabled: false, loading: false }) }
  }
  useEffect(() => {
    handleAuthCallback().catch(() => {}).finally(refresh)
  }, [])
  return { access, refresh }
}

export default function AccessPanel({ access, refresh, lang }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState('login')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  if (!access.enabled) return null

  const zh = lang === 'zh'
  const submit = async event => {
    event.preventDefault()
    setBusy(true); setNotice('')
    try {
      if (mode === 'signup') {
        await signup(email.trim(), password)
        setNotice(zh ? '请查收验证邮件，确认后再登录。' : 'Check your email to confirm your account, then log in.')
      } else {
        await login(email.trim(), password)
        await refresh()
        setNotice('')
      }
    } catch { setNotice(zh ? '操作失败，请检查邮箱和密码后重试。' : 'Could not sign in. Check your email and password.') }
    finally { setBusy(false) }
  }
  const redeem = async event => {
    event.preventDefault()
    setBusy(true); setNotice('')
    try {
      const response = await fetch('/api/redeem', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
      if (!response.ok) throw new Error('invalid code')
      setCode(''); await refresh()
      setNotice(zh ? '兑换成功，已增加 20 次提问。' : 'Code redeemed. 20 questions added.')
    } catch { setNotice(zh ? '试用码无效或已使用。' : 'Invalid or already used code.') }
    finally { setBusy(false) }
  }
  const field = { width:'100%',boxSizing:'border-box',padding:'9px 11px',border:'1px solid #dce6d8',borderRadius:10,fontFamily:'inherit',fontSize:12 }
  const button = { border:0,borderRadius:10,background:'#c8ec28',color:'#111',padding:'9px 12px',fontWeight:800,cursor:'pointer' }
  return <div style={{padding:'12px 16px',borderBottom:'1px solid #e8eee5',background:'#f8faf6',fontSize:12,color:'#243326'}}>
    {access.signedIn ? <>
      <div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}>
        <span style={{overflow:'hidden',textOverflow:'ellipsis'}}>{access.email}</span>
        <button onClick={async()=>{await logout();await refresh()}} style={{border:0,background:'transparent',cursor:'pointer',color:'#667466'}}>{zh?'退出':'Log out'}</button>
      </div>
      <div style={{fontWeight:800,margin:'7px 0'}}>{zh?'剩余提问':'Questions left'}：{access.totalRemaining ?? 0} <span style={{fontWeight:500,color:'#667466'}}>({zh?'免费':'free'} {access.freeRemaining ?? 0} · {zh?'试用码':'codes'} {access.bonusRemaining ?? 0})</span></div>
      <form onSubmit={redeem} style={{display:'flex',gap:6}}>
        <input value={code} onChange={e=>setCode(e.target.value)} placeholder={zh?'输入内测试用码':'Enter trial code'} style={{...field,flex:1,minWidth:0}} maxLength={40}/>
        <button disabled={busy||!code.trim()} style={button}>{zh?'兑换':'Redeem'}</button>
      </form>
    </> : <>
      <div style={{fontWeight:800,marginBottom:8}}>{zh?'登录后免费问 3 次':'Sign in for 3 free questions'}</div>
      <form onSubmit={submit} style={{display:'grid',gap:7}}>
        <input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={zh?'邮箱':'Email'} style={field}/>
        <input type="password" required minLength={8} autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder={zh?'密码（至少 8 位）':'Password (8+ characters)'} style={field}/>
        <button disabled={busy} style={button}>{mode==='signup'?(zh?'注册':'Sign up'):(zh?'登录':'Log in')}</button>
      </form>
      <button onClick={()=>{setMode(mode==='signup'?'login':'signup');setNotice('')}} style={{border:0,background:'transparent',padding:'8px 0 0',color:'#536555',cursor:'pointer'}}>{mode==='signup'?(zh?'已有账号？登录':'Already registered? Log in'):(zh?'没有账号？注册':'New here? Sign up')}</button>
    </>}
    {notice&&<div role="status" style={{marginTop:7,color:'#536555'}}>{notice}</div>}
  </div>
}
