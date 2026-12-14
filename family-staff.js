(()=>{
async function call(body){
 await syncChain
 if(pending||syncFailed)throw Error('Save pending changes first.')
 const session=(await sb.auth.getSession()).data.session
 const r=await fetch('/api/family',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(body)})
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
}
const oldSettings=settings
settings=function(){
 return oldSettings()+'<section class="card pad"><h3>Student Club</h3><button onclick="clubSettings()">LINE notification settings</button></section>'
}
function panel(title,html){
 const el=$('#modal')
 el.innerHTML='<button class="close" onclick="closeModal()" aria-label="Close">×</button><h2>'+esc(title)+'</h2>'+html+'<p role="status"></p>'
 el.showModal()
 return el.querySelector('[role=status]')
}
window.clubSettings=async()=>{
 const branch=activeBranch
 const labels={photos:'Gallery · once per class',reminder:'Class reminder · about 24 hours before',credits:'Balance drops to 2 credits',custom:'Custom messages from staff'}
 const note=panel('LINE notifications','<p>For '+esc(db.branchInfo.name)+' · Only parents who opt in receive alerts.</p>')
 note.textContent='Checking settings…'
 try{
 const d=await call({action:'clubSettings',branch})
 if(!note.isConnected)return
 const form=document.createElement('form')
 form.innerHTML=Object.entries(labels).map(([k,label])=>'<label style="display:block;padding:10px 0"><input type="checkbox" name="'+k+'" '+(d.settings[k]?'checked':'')+'> '+label+'</label>').join('')+'<button class="primary">Save settings</button>'
 note.before(form)
 note.textContent=d.ready?'':'LINE delivery is not configured yet.'
 form.onsubmit=async e=>{
 e.preventDefault()
 const values=Object.fromEntries(Object.keys(labels).map(k=>[k,form.elements[k].checked]))
 try{await call({action:'clubSettings',branch,values});note.textContent=d.ready?'Settings saved.':'Saved. LINE delivery is still off until setup is complete.'}catch(err){note.textContent=err.message}
 }
 }catch{note.textContent='Could not load settings. Check the Student Club database setup and your sign-in.'}
}
window.clubMessage=()=>{
 const branch=activeBranch,sid=selected
 const note=panel('Message · '+student(sid).name,
 '<p>Send to this student’s linked parents who opted in.</p><form id="lineDraft">'+
 '<label class="field">Template<select><option>Custom event</option><option>3D product shipped</option><option>Promotion</option></select></label>'+
 '<label class="field">Message<textarea required rows="5" maxlength="1000" placeholder="Write your message…"></textarea></label>'+
 '<label class="field">Optional link<input type="url" maxlength="500" placeholder="https://…"></label>'+
 '<label><input type="checkbox"> Includes a promotion or link · offers subscribers only</label>'+
 '<div class="formfoot"><button class="primary">Preview message</button></div></form>')
 const form=$('#lineDraft'),[template,message,url,promo,preview]=form.elements
 template.onchange=()=>{
 message.value=['','Hi! Your 3D print is on its way! We can’t wait for you to unbox your design. ✨','Hi! We have a special offer for you at Arcko.'][template.selectedIndex]
 promo.checked=template.selectedIndex===2||!!url.value
 }
 url.oninput=()=>{if(url.value)promo.checked=true}
 form.onsubmit=async e=>{
 e.preventDefault()
 const draft={branch,student:sid,message:message.value,url:url.value,promo:promo.checked}
 form.inert=true
 note.textContent='Checking recipients…'
 try{
 const d=await call({...draft,action:'clubPreview'})
 if(!d.count){note.textContent='No eligible parents. Check Student Club opt-in and offer preferences.';form.inert=false;return}
 form.hidden=true
 const card=document.createElement('div')
 card.innerHTML='<p style="white-space:pre-wrap;overflow-wrap:anywhere;background:#eef7e6;padding:16px;border-radius:14px"></p><button>Edit</button> <button class="primary">Send via LINE</button>'
 card.querySelector('p').textContent=d.message
 note.before(card)
 note.textContent=d.count+' linked parent account(s) · '+(draft.promo?'Promotion':'Student update')
 const [edit,send]=card.querySelectorAll('button')
 const request=crypto.randomUUID()
 edit.onclick=()=>{card.remove();form.hidden=form.inert=false;note.textContent=''}
 send.onclick=async()=>{
 send.disabled=edit.disabled=true
 note.textContent='Sending…'
 try{
 const r=await call({...draft,action:'clubSend',request,stamp:d.stamp})
 if(!r.total)throw Error('Session changed.')
 note.textContent='LINE accepted '+r.accepted+' of '+r.total+' messages. This is not a read receipt.'
 if(r.accepted===r.total){send.textContent='Submitted';return}
 }catch(err){note.textContent='Not confirmed. '+err.message}
 send.textContent='Retry same message'
 send.disabled=false
 }
 }catch(err){note.textContent=err.message;form.inert=false}
 }
}

const base=profile
profile=function(){return base()+(['owner','manager','admin'].includes(me.role)?'<section class="card pad"><h3>Parent access</h3><button onclick="inviteFamily()">Create invitation</button> <button onclick="inviteFamily(true)">Revoke all access</button> <button onclick="clubMessage()">Message parents</button> <button onclick="clubSettings()">LINE settings</button></section>':'')}
window.inviteFamily=async revoke=>{
 try{if(!confirm(revoke?'Remove every parent link and code for this child?':'Create a code for this child’s verified guardian? This replaces unused codes only. Linked LINE accounts keep access.'))return
 const d=await call({action:revoke?'revoke':'invite',student:selected})
 if(d.code)prompt('Send privately to the verified guardian. Redeem once within 24 hours. Access continues until revoked.',d.code);else toast('Access revoked')
 }catch(e){alert(e.message)}
}
const uploads=new Map()
function galleryAccess(lesson,box,refresh){
 const panel=document.createElement('section')
 panel.style.cssText='margin:16px 0;padding:14px;background:#f2f8ec;border-radius:16px'
 panel.innerHTML='<button type="button" aria-expanded="false">Manage Access</button><p role="status" style="margin:6px 0"></p><div hidden></div>'
 box.querySelector('h3').after(panel)
 const [toggle,note,body]=panel.children
 const lid=lesson.id
 function close(){
   body.hidden=true
   body.replaceChildren()
   toggle.setAttribute('aria-expanded','false')
   toggle.textContent='Manage Access'
 }
 toggle.onclick=async()=>{
   note.textContent=''
   if(!body.hidden){close();return}
   if(uploads.get(lid)?.busy){note.textContent='Wait for the upload to finish first.';return}
   toggle.disabled=true
   note.textContent='Checking photo access…'
   try{
     const rows=await call({action:'photos',lesson:lid})
     if(!rows.length){note.textContent='No unexpired photos for this class.';return}
     note.textContent=rows.length+' current photo'+(rows.length===1?'':'s')+' · Original expiry applies.'
     body.hidden=false
     toggle.textContent='Close access settings'
     toggle.setAttribute('aria-expanded','true')
     body.innerHTML='<p>Check a student to share all existing class photos with their linked parents. Uncheck to remove access. A dash means only some photos are shared.</p>'
     const present=new Set(lesson.ids.filter(x=>db.attendance[lid+'-'+x]==='Present').map(Number))
     const people=new Set([...present,...rows.flatMap(row=>row.audience)])
     const changes=new Map()
     const save=document.createElement('button')
     save.type='button'
     save.disabled=true
     save.textContent='Update access'
     for(const sid of people){
       const count=rows.filter(row=>row.audience.includes(sid)).length
       const label=document.createElement('label')
       label.style.cssText='display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #d5e2cf;cursor:pointer'
       const check=document.createElement('input')
       check.type='checkbox'
       check.style.cssText='width:20px;height:20px;flex:none'
       check.checked=count===rows.length
       check.indeterminate=count>0&&count<rows.length
       const name=student(sid).name
       const detail=document.createElement('small')
       detail.style.marginLeft='auto'
       detail.textContent=count+'/'+rows.length+(present.has(sid)?' shared':' assigned · not present')
       check.onchange=()=>{
         if(!present.has(sid)&&check.checked){
           check.checked=count===rows.length
           check.indeterminate=!check.checked
           changes.delete(sid)
         }else if(check.checked?count===rows.length:!count)changes.delete(sid)
         else changes.set(sid,check.checked)
         save.disabled=!changes.size
         detail.textContent=changes.has(sid)?(check.checked?'Share all':'Remove access'):count+'/'+rows.length+' assigned'
       }
       if(!present.has(sid)){check.indeterminate=false;check.checked=true}
       label.append(check,name,detail)
       body.append(label)
     }
     body.append(save)
     save.onclick=async()=>{
       const add=[],remove=[]
       for(const [sid,give] of changes)(give?add:remove).push(sid)
       const names=ids=>ids.map(x=>student(x).name).join(', ')
       const summary=[add.length?'Share all '+rows.length+' photos with the families of: '+names(add):'',
         remove.length?'Remove photo access for: '+names(remove):''].filter(Boolean).join('\n')
       if(!summary||!confirm(summary+'\n\nUpdate access for this class only?'))return
       toggle.disabled=save.disabled=true
       body.inert=true
       note.textContent='Updating access…'
       try{
         const result=await call({action:'galleryAccess',lesson:lid,add,remove,snapshot:rows.map(row=>[row.id,row.audience])})
         if(!result.ok)throw Error('Update not confirmed.')
         note.textContent='✓ Access updated. Parents can reopen Gallery to see changes.'
       }catch(e){note.textContent=e.message+' Reopen Manage Access to check current permissions.'}
       finally{close();body.inert=false;toggle.disabled=false;refresh()}
     }
   }catch(e){note.textContent=e.message}
   finally{toggle.disabled=false}
 }
}
const detail=lessonDetail
lessonDetail=function(id){detail(id);const l=db.lessons.find(x=>x.id===id)
 const box=document.createElement('section')
 box.innerHTML='<h3>Gallery</h3><p>Save attendance first. Select only families permitted to see every photo in this upload. Photos expire 72 hours after class.</p>'+l.ids.filter(x=>db.attendance[id+'-'+x]==='Present').map(x=>'<label style="display:block"><input type="checkbox" data-upload value="'+x+'"> '+esc(student(x).name)+'</label>').join('')+'<input type="file" accept="image/*,.heic,.heif" multiple><button type="button">Publish photos</button><p role="status"></p><div></div>'
 $('#modal').append(box)
 const status=box.querySelector('p[role]'),button=box.querySelector('button'),list=box.querySelector('div')
 const input=box.querySelector('[type=file]')
 const bar=document.createElement('progress')
 bar.style.cssText='display:block;width:100%;accent-color:#518014'
 bar.style.display='none'
 status.style.cssText='font-weight:700;padding:10px;overflow-wrap:anywhere'
 status.after(bar)
 const errors=document.createElement('p')
 list.before(errors)
 let version=0
 async function refresh(){
 const request=++version
 try{const rows=await call({action:'photos',lesson:id});if(request!==version)return;errors.textContent="";list.replaceChildren()
 for(const row of rows){const b=document.createElement('button');b.type='button';b.textContent='Remove photo · '+row.audience.map(x=>student(x).name).join(', ')+' · '+new Date(row.expires).toLocaleString()
 b.onclick=async()=>{if(confirm('Permanently delete this photo?'))try{await call({action:'remove',lesson:id,photo:row.id});refresh()}catch(e){errors.textContent=e.message}};list.append(b)}
 }catch(e){errors.textContent=e.message}}
 function renderUpload(state){
   const {busy,total,saved,message,failed}=state
   status.textContent=message
   status.style.background=failed?'#fff1d6':busy?'#e9f3ff':'#e6f6dc'
   bar.max=total
   bar.value=saved
   bar.style.display='block'
   for(const el of box.querySelectorAll('[data-upload],input[type=file]')){
     el.disabled=busy
   }
   button.disabled=busy
   button.textContent=busy?'Uploading…':'Publish photos'
 }
 galleryAccess(l,box,refresh)
 refresh()
 const previous=uploads.get(id)
 if(previous){
   previous.render=renderUpload
   previous.refresh=refresh
   renderUpload(previous)
 }
 input.onchange=()=>{
   status.textContent=input.files.length+' selected · Press Publish photos to start'
   bar.style.display='none'
 }
 button.onclick=async()=>{
   if(uploads.get(id)?.busy)return
   const students=[...box.querySelectorAll('[data-upload]:checked')].map(x=>+x.value)
   const files=Array.from(input.files)
   if(!students.length||!files.length){status.textContent='Select present students and photos.';return}
   const state={busy:true,total:files.length,saved:0,render:renderUpload,refresh}
   uploads.set(id,state)
   const failed=[],active=new Set(),start=performance.now()
   let prepared=0
   function show(){
     const elapsed=Math.floor((performance.now()-start)/1000)+'s'
     const stage=state.busy?(active.size?'Uploading':'Preparing photos'):(failed.length?'Upload incomplete':'✓ Upload complete')
     state.message=stage+' · '+state.saved+'/'+files.length+' saved · '+elapsed+
       (state.busy?' · '+prepared+' prepared. Keep this tab open.':failed.length?' · Check before retrying: '+failed.join('; '):'')
     state.failed=!state.busy&&failed.length>0
     state.render(state)
   }
   const timer=setInterval(show,1000)
   show()
   async function send(batch){
     try{
       const r=await call({action:'upload',students,lesson:id,images:batch.map(item=>item.image)})
       if(!r?.ok||r.saved!==batch.length)throw Error('Save not confirmed')
       state.saved+=r.saved
     }catch(e){failed.push(batch.map(item=>item.name).join(', ')+': '+e.message)}
   }
   let batch=[]
   for(const f of files){
     try{
       batch.push({name:f.name,image:await compress(f)})
       prepared++
     }catch(e){failed.push(f.name+': '+e.message)}
     if(batch.length===4||(f===files[files.length-1]&&batch.length)){
       if(active.size>=2)await Promise.race(active)
       const job=send(batch)
       active.add(job)
       job.then(()=>{active.delete(job);show()})
       batch=[]
     }
     show()
   }
   await Promise.all(active)
   clearInterval(timer)
   input.value=''
   state.busy=false
   show()
   if(!box.isConnected||!$('#modal').open)toast(state.message)
   state.refresh()
   state.render=null
   state.refresh=null
 }
}
async function compress(f){
const img=await (typeof galleryBitmap==='function'?galleryBitmap(f):createImageBitmap(f))
const c=document.createElement('canvas')
let image
try{
for(const [edge,q] of [[1440,.77],[1200,.7],[960,.65],[720,.6],[480,.55]]){
const k=Math.min(1,edge/Math.max(img.width,img.height))
c.width=Math.max(1,Math.round(img.width*k))
c.height=Math.max(1,Math.round(img.height*k))
c.getContext('2d').drawImage(img,0,0,c.width,c.height)
const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',q))
if(!blob||blob.size>300000)continue
const jpg=await new Promise((resolve,reject)=>{
 const reader=new FileReader()
 reader.onload=()=>resolve(reader.result)
 reader.onerror=()=>reject(reader.error)
 reader.readAsDataURL(blob)
})
if(jpg.startsWith('data:image/jpeg;base64,')&&jpg.length<=400023){
image=jpg
break
}
}
}finally{
img.close()
c.width=c.height=0
}
if(!image)throw Error('Compression failed')
return image
}
})()

async function galleryBitmap(file){
  try {
    return await createImageBitmap(file)
  } catch(e) {
    if(!/\.hei[cf]$/i.test(file.name)
      && !/^image\/hei[cf]/i.test(file.type)) throw e
    try {
      const {convert}=await import('./gallery-heic.mjs')
      const jpeg=await convert({
        blob:file,
        type:'image/jpeg',
        quality:.95
      })
      return await createImageBitmap(jpeg)
    } catch(err) {
      throw Error('Could not convert '+file.name+'. Please try another photo.')
    }
  }
}
