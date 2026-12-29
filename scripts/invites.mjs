import {randomBytes,createHash} from 'node:crypto'
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs'
const file='../.kankan-private/owner.txt'
const hash=value=>createHash('sha256').update(value).digest('hex')
if(process.argv[2]==='create'){
  mkdirSync('../.kankan-private',{recursive:true})
  const codes=Array.from({length:23},()=> 'KK-'+randomBytes(8).toString('hex').toUpperCase().match(/.{4}/g).join('-'))
  const secret=randomBytes(32).toString('hex')
  writeFileSync(file,[...codes.map((code,i)=>(i<20?'内测':'自测')+(i+1)+' '+code),'仅站主查看反馈 '+secret].join('\n'),{flag:'wx'})
  writeFileSync('lib/invites.js','export const invites = '+JSON.stringify(codes.map(hash),null,2)+'\nexport const owner = '+JSON.stringify(hash(secret))+'\n',{flag:'wx'})
}else{
  const url=new URL(process.argv[2]||'https://kankan-fs.netlify.app')
  if(!/^https:\/\/(?:[a-z0-9]+--)?kankan-fs\.netlify\.app$/.test(url.origin)) throw Error('Unexpected report host')
  const secret=readFileSync(file,'utf8').trim().split(' ').at(-1)
  const res=await fetch(url.origin+'/api/trial',{method:'POST',redirect:'error',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({action:'report',secret})})
  if(!res.ok)throw Error('Report unavailable '+res.status)
  const {rows}=await res.json()
  writeFileSync('../.kankan-private/feedback.json',JSON.stringify(rows,null,2))
  console.log('Saved ../.kankan-private/feedback.json',rows.length)
}
