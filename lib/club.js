const crypto=require('node:crypto')
const env=process.env
const fail=m=>{throw Error(m)}
const digest=s=>crypto.createHash('sha256').update(s).digest()
const key=()=>digest('club-recipient:'+env.SUPABASE_SERVICE_ROLE_KEY)
function seal(uid){
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(),iv)
 return Buffer.concat([iv,cipher.update(uid),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
function open(value){
 const b=Buffer.from(value,'base64'),cipher=crypto.createDecipheriv('aes-256-gcm',key(),b.subarray(0,12))
 cipher.setAuthTag(b.subarray(-16))
 return Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString()
}
const ready=()=>!!(env.LINE_CHANNEL_ACCESS_TOKEN&&env.LIFF_ID)
const auth=()=>({Authorization:'Bearer '+env.LINE_CHANNEL_ACCESS_TOKEN})
const fields=['photos','credits','reminder','custom']
const config=async(db,branch)=> (await db('club_settings?branch_id=eq.'+branch))[0]||{}
async function upsert(db,table,row){
 return db(table,'POST',row,'resolution=merge-duplicates,return=representation')
}
async function preference(db,link,uid,b){
 const where='club_preferences?select=offers&link=eq.'+link
 const [old]=await db(where)
 if(b.action==='clubOpt'){
   if(b.enabled===false){await db(where,'DELETE');return {enabled:false}}
   if(!ready()||b.enabled!==true||!/^U[0-9a-f]{32}$/i.test(uid))fail('LINE alerts are not available yet.')
   const profile=await fetch('https://api.line.me/v2/bot/profile/'+uid,{headers:auth()})
   if(!profile.ok)fail('Add Arcko on LINE and try again. If this continues, contact Arcko.')
   await upsert(db,'club_preferences',{link,recipient:seal(uid),offers:b.offers===true,...(!old?{started:new Date()}: {})})
   return {enabled:true,offers:b.offers===true}
 }
 return {enabled:!!old,offers:!!old?.offers}
}
async function push(db,event,link,text,promo=false){
 const [pref]=await db('club_preferences?select=recipient,offers&link=eq.'+link)
 if(!pref||(promo&&!pref.offers))return false
 const uid=open(pref.recipient)
 const [log]=await db('club_log?event=eq.'+encodeURIComponent(event))
 if(log?.accepted)return true
 if(log&&Date.now()-Date.parse(log.created)>20*3600000)return false
 if(!log)await db('club_log','POST',{event},'resolution=ignore-duplicates,return=representation')
 const retry=digest(event).subarray(0,16)
 retry[6]=(retry[6]&15)|64;retry[8]=(retry[8]&63)|128
 const retryKey=retry.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.*)$/,'$1-$2-$3-$4-$5')
 const r=await fetch('https://api.line.me/v2/bot/message/push',{
 method:'POST',headers:{...auth(),'Content-Type':'application/json','X-Line-Retry-Key':retryKey},
 body:JSON.stringify({to:uid,messages:[{type:'text',text}]}),signal:AbortSignal.timeout(8000)})
 if(!r.ok&&!(r.status===409&&r.headers.get('x-line-accepted-request-id')))return false
 await db('club_log?event=eq.'+encodeURIComponent(event),'PATCH',{accepted:true})
 return true
}
async function worker(db,secret){
 if(!secret||!ready())fail('Not configured')
 const [worker]=await db('club_worker?select=secret&id=eq.1')
 if(secret!==worker?.secret)fail('Denied')
 const rows=await db('club_due?order=moment&limit=40')
 let accepted=0
 for(let i=0;i<rows.length;i+=10){
 await Promise.allSettled(rows.slice(i,i+10).map(async row=>{
 const time=new Date(row.moment).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
 const text={photos:'New class photos are ready! Open Gallery within 72 hours of class.',credits:'You have 2 class credits left. Check your balance in Student Club.',reminder:'Your class is tomorrow, '+time+' (Bangkok time). See you soon!'}[row.kind]
 if(text&&await push(db,row.event,row.link,'Arcko · '+text+'\nhttps://liff.line.me/'+env.LIFF_ID))accepted++
 }))
 }
 return {accepted,total:rows.length}
}
async function staff(db,b,p,id){
 if(!['owner','manager','admin'].includes(p.role))fail('Admin access required')
 const branch=id(b.branch)
 if(p.role!=='owner'&&p.branch_id!==branch)fail('Wrong branch')
 if(b.action==='clubSettings'){
 if(b.values){
   if(fields.some(k=>typeof b.values[k]!=='boolean'))fail('Invalid settings')
   await upsert(db,'club_settings',{branch_id:branch,...Object.fromEntries(fields.map(k=>[k,b.values[k]]))})
 }
 return {settings:await config(db,branch),ready:ready()}
 }
 if(!ready()||!(await config(db,branch)).custom)fail('Enable custom LINE messages in branch settings first.')
 const sid=id(b.student)
 const [child]=await db('students?select=id&id=eq.'+sid+'&branch_id=eq.'+branch+'&status=eq.Active')
 if(!child)fail('Select an active student in this branch.')
 const promo=b.promo===true
 const links=await db('family_links?select=id,club_preferences!inner(offers)&line_id=not.is.null&student_id=eq.'+sid+(promo?'&club_preferences.offers=eq.true':'')+'&order=id')
 const text=String(b.message||'').trim(),url=String(b.url||'').trim()
 if(!text||text.length>1000||/https?:|www\./i.test(text))fail('Enter a message. Use the link field for URLs.')
 if(url&&(!promo||!/^https:\/\/[^\s]+$/i.test(url)||url.length>500||!URL.canParse(url)))fail('Use an HTTPS link and select promotion.')
 const message=text+(url?'\n'+url:'')
 const stamp=digest(JSON.stringify([p.id,branch,sid,promo,links,message])).toString('hex')
 if(b.action==='clubPreview')return {count:links.length,stamp,message}
 if(!links.length||stamp!==b.stamp||!/^[-a-f0-9]{36}$/.test(b.request||''))fail('Recipients or message changed. Preview again.')
 const sent=await Promise.allSettled(links.map(x=>push(db,x.id+':custom:'+b.request+':'+stamp,x.id,message,promo)))
 return {accepted:sent.filter(x=>x.value===true).length,total:links.length}
}
module.exports={staff,preference,worker,ready}
