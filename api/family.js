const club=require('../lib/club')
const crypto=require('node:crypto')
const hash=x=>crypto.createHash('sha256').update(x).digest('hex')
const fail=m=>{throw new Error(m)}
const id=x=>Number.isSafeInteger(+x)&&+x>0?+x:fail('Invalid record')
const env=process.env
async function db(path,method='GET',body,prefer='return=representation'){
 const key=env.SUPABASE_SERVICE_ROLE_KEY
 const r=await fetch(env.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:prefer},body:JSON.stringify(body)})
 if(!r.ok)fail('Database request failed. Check migration and connection.')
 return r.json()
}
async function storage(method,name,body){
 if(name&&!/^[a-f0-9-]{36}\.jpg$/.test(name))fail('Invalid photo')
 const key=env.SUPABASE_SERVICE_ROLE_KEY
 const r=await fetch(env.SUPABASE_URL+'/storage/v1/object/arcko-family'+(name?'/'+name:''),{
 method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':name?'image/jpeg':'application/json','cache-control':'0'},body})
 if(!r.ok)fail('Photo storage unavailable')
 if(method==='GET')return 'data:image/jpeg;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64')
}
async function storePhoto(row,url){
 const name=crypto.randomUUID()+'.jpg'
 const data=Buffer.from(url.slice(23),'base64')
 if(!data.length||(!row.id&&data.length>300000))fail('Choose a smaller JPEG.')
 await db('gallery_gc','POST',{name,due:new Date(Date.now()+600000)})
 await storage('POST',name,data)
 if(row.id){
 const saved=await db('family_images?id=eq.'+row.id+'&image=not.is.null&select=id','PATCH',{image:null,object_name:name})
 if(!saved.length)return
 }else await db('family_images?select=id','POST',{...row,object_name:name})
 await db('gallery_gc?name=eq.'+name+'&due=gt.'+new Date().toISOString(),'DELETE').catch(()=>{})
}
async function clean(secret){
 if(!/^[a-f0-9-]{36}$/.test(secret||''))fail('Denied')
 const [worker]=await db('gallery_worker?select=secret&id=eq.1')
 if(worker?.secret!==secret)fail('Denied')
 const pending=await db('gallery_gc?select=name&due=lte.'+new Date().toISOString()+'&order=due&limit=100')
 if(pending.length){
 const names=pending.map(x=>x.name)
 if(!names.every(n=>/^[a-f0-9-]{36}\.jpg$/.test(n)))fail('Invalid path')
 const live=await db('family_images?select=object_name&object_name=in.('+names.join(',')+')')
 const prefixes=names.filter(n=>!live.some(x=>x.object_name===n))
 if(prefixes.length){
 await storage('DELETE','',JSON.stringify({prefixes}))
 await db('gallery_gc?name=in.('+prefixes.join(',')+')','DELETE')
 }
 }
 const old=await db('family_images?select=id,image&image=not.is.null&expires=gt.'+new Date().toISOString()+'&limit=3')
 for(const row of old)await storePhoto(row,row.image)
}
const end=l=>Date.parse(l.date+'T'+(l.end_time||l.time)+'+07:00')+(l.end_time?0:5400000)
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 if(req.method==='GET')return res.json({liffId:env.LIFF_ID})
 if(req.method!=='POST')return res.status(405).end()
 try{
 const b=req.body||{},a=b.action,now=Date.now(),iso=new Date(now).toISOString()
 if(a==='clubWorker')return res.json(await club.worker(db,req.headers['x-club-worker']))
 if(a==='cleanup'){await clean(req.headers['x-gallery-worker']);return res.json({ok:true})}
 const token=req.headers.authorization||''
 const clubStaff=['clubSettings','clubPreview','clubSend'].includes(a)
 if(clubStaff||['invite','revoke','upload','remove','photos','galleryAccess'].includes(a)){
 const u=await fetch(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:token}})
 if(!u.ok)fail('Sign in to Arcko again.')
 const user=await u.json(),[p]=await db('profiles?select=id,role,branch_id&id=eq.'+encodeURIComponent(user.id))
 if(!p||!['owner','admin','manager','teacher'].includes(p.role))fail('Staff only')
 if(clubStaff)return res.json(await club.staff(db,b,p,id))
 const branch=r=>r&&(p.role==='owner'||p.branch_id===r.branch_id)
 if(['invite','revoke'].includes(a)){
 const sid=id(b.student),[s]=await db('students?select=id,branch_id&id=eq.'+sid)
 if(!branch(s)||p.role==='teacher')fail('Admin access required')
 const q='family_links?student_id=eq.'+sid
 await db(q+(a==='invite'?'&line_id=is.null':''),'DELETE')
 if(a==='revoke')return res.json({ok:true})
 const code=crypto.randomBytes(12).toString('hex')
 await db('family_links','POST',{student_id:sid,code_hash:hash(code),valid_until:new Date(now+86400000)})
 return res.json({code})
 }
 const lid=id(b.lesson),[l]=await db('lessons?select=id,date,time,end_time,branch_id,teacher_id&id=eq.'+lid)
 if(!branch(l)||(p.role==='teacher'&&l.teacher_id!==p.id))fail('Not assigned to this lesson')
 const q='family_images?lesson_id=eq.'+lid
 const active=q+'&select=id,audience,expires&expires=gt.'+iso+'&order=id'
 if(a==='photos')return res.json(await db(active))
 if(a==='galleryAccess'){
   const add=[...new Set(b.add.map(id))],remove=new Set(b.remove.map(id))
   if(add.some(x=>remove.has(x))||(!add.length&&!remove.size))fail('Choose an access change.')
   const rows=await db(active)
   const snapshot=rows.map(row=>[row.id,row.audience])
   if(!rows.length||JSON.stringify(snapshot)!==JSON.stringify(b.snapshot))
     fail('Photos or access changed. Reopen Manage Access and try again.')
   if(add.length){
     const present=await db('attendance?select=student_id&status=eq.Present&lesson_id=eq.'+lid)
     if(!add.every(x=>present.some(y=>y.student_id===x)))fail('Save attendance as Present first.')
   }
   // Only update reviewed photos that still have their original audience.
   const groups=new Map()
   for(const row of rows){
     const before=row.audience.map(id)
     const after=[...new Set([...before.filter(x=>!remove.has(x)),...add])]
     if(JSON.stringify(before)===JSON.stringify(after))continue
     const key=before.join(',')
     if(!groups.has(key))groups.set(key,{after,ids:[]})
     groups.get(key).ids.push(row.id)
   }
   for(const [before,{after,ids}] of groups){
     for(let i=0;i<ids.length;i+=60){
       const batch=ids.slice(i,i+60)
       const path=q+'&select=id&expires=gt.'+new Date().toISOString()+
         '&audience=eq.{'+before+'}&id=in.('+batch.join(',')+')'
       const updated=await db(path,'PATCH',{audience:after})
       if(updated.length!==batch.length)fail('Some photos changed. Recheck access.')
     }
   }
   return res.json({ok:true})
 }
 if(a==='remove'){await db(q+'&id=eq.'+encodeURIComponent(b.photo),'DELETE');return res.json({ok:true})}
 const expiry=end(l)+72*3600000
 if(!Number.isFinite(expiry)||expiry<=now+60000||now<Date.parse(l.date+'T'+l.time+'+07:00'))fail('Upload during or within 3 days of class.')
 const present=await db('attendance?select=student_id&status=eq.Present&lesson_id=eq.'+lid)
 const audience=b.students.map(id)
 if(!audience.length||!audience.every(x=>present.some(y=>y.student_id===x)))fail('Save attendance as Present first.')
 // Keep single-image clients working during rollout.
 const images=b.images===undefined?[b.image]:b.images
 if(!Array.isArray(images)||!images.length||images.length>4)fail('Send 1–4 photos.')
 const items=images.map(url=>{
   if(typeof url!=='string'||url.length>400023||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(url))fail('Choose a smaller JPEG.')
   return {name:crypto.randomUUID()+'.jpg',data:Buffer.from(url.slice(23),'base64')}
 })
 // Queue orphan cleanup before writing. Publish only after all storage writes succeed.
 const due=new Date(Date.now()+600000)
 await db('gallery_gc','POST',items.map(({name})=>({name,due})))
 const writes=await Promise.allSettled(items.map(({name,data})=>storage('POST',name,data)))
 if(writes.some(w=>w.status==='rejected'))fail('Storage failed. Batch was not published.')
 const saved=await db('family_images?select=id','POST',items.map(({name})=>({
   lesson_id:lid,audience,expires:new Date(expiry),object_name:name
 })))
 if(saved.length!==items.length)fail('Check the gallery before retrying.')
 await db('gallery_gc?name=in.('+items.map(x=>x.name).join(',')+')&due=gt.'+new Date().toISOString(),'DELETE').catch(()=>{})
 if(b.images!==undefined)return res.json({ok:true,saved:saved.length})
 return res.json({ok:true})
 }
 let line=null,links,uid
 const code=String(b.code||'').trim().toLowerCase()
 if(b.token){
 const r=await fetch('https://api.line.me/oauth2/v2.1/verify',{method:'POST',body:new URLSearchParams({id_token:b.token,client_id:env.LINE_CHANNEL_ID})})
 const v=await r.json()
 if(!r.ok||!v.sub||v.aud!==env.LINE_CHANNEL_ID)fail('Reopen this page from LINE.')
 uid=v.sub;line=hash(uid)
 }
 if(!line)fail('Please sign in with LINE to open Student Club.')
 let linkedSid
 if(code){
 if(!/^[a-f0-9]{24}$/.test(code))fail('Check your invitation code.')
 links=await db('family_links?line_id=is.null&code_hash=eq.'+hash(code)+'&valid_until=gt.'+iso,'PATCH',{line_id:line,code_hash:null,valid_until:null})
 if(!links.length)fail('Code expired or used. Ask Arcko for a new one.')
 linkedSid=links[0].student_id
 }
 links=await db('family_links?line_id=eq.'+line)
 if(!links?.length)return res.json({children:[]})
 const ids=links.map(x=>id(x.student_id))
 const children=await db('students?select=id,name,total,sessions_used,coins&status=eq.Active&id=in.('+ids.join(',')+')')
 const sid=linkedSid??(b.student?id(b.student):children[0]?.id)
 if(!children.some(s=>s.id===sid))return res.json({children:[]})
 if(a==='clubOpt'||a==='clubPrefs'){
   const link=links.find(x=>x.student_id===sid)
   if(!link)fail('Link this child first.')
   return res.json({...await club.preference(db,link.id,uid,b),promptKey:hash('prompt:'+line+':'+link.id)})
 }
 const rows=await db('attendance?select=lesson_id&status=eq.Present&student_id=eq.'+sid)
 const lessonIds=[...new Set(rows.map(r=>id(r.lesson_id)))]
 const att=[]
 for(let i=0;i<lessonIds.length;i+=80){
 const lessons=await db('lessons?select=id,date,subject,time&id=in.('+lessonIds.slice(i,i+80).join(',')+')')
 for(const lesson of lessons)att.push({lesson_id:lesson.id,lessons:lesson})
 }
 if(!b.gallery&&!b.photo)return res.json({children,sid,att,photos:[],alerts:club.ready()})
 const photos=await db('family_images?select=id,lesson_id,expires&expires=gt.'+iso+'&audience=cs.{'+sid+'}')
 const allowed=photos.filter(x=>att.some(y=>y.lesson_id===x.lesson_id))
 if(b.photo){
 if(!allowed.some(x=>x.id===b.photo))fail('Photo unavailable')
 const [pic]=await db('family_images?select=image,object_name,expires&id=eq.'+encodeURIComponent(b.photo)+'&audience=cs.{'+sid+'}&expires=gt.'+new Date().toISOString())
 if(!pic)fail('Photo unavailable')
 const image=pic.object_name?await storage('GET',pic.object_name):pic.image
 if(Date.parse(pic.expires)<=Date.now())fail('Photo expired')
 return res.json({image})
 }
 return res.json({children,sid,att,photos:allowed,alerts:club.ready()})
 }catch(e){res.status(400).json({error:e.message?.length<100?e.message:'Unable to complete request.'})}
}
