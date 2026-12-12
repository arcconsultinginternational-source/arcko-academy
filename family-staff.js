(()=>{
async function call(body){
 await syncChain
 if(pending||syncFailed)throw Error('Save pending changes first.')
 const session=(await sb.auth.getSession()).data.session
 const r=await fetch('/api/family',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify(body)})
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
}
const base=profile
profile=function(){return base()+(['owner','manager','admin'].includes(me.role)?'<section class="card pad"><h3>Parent access</h3><button onclick="inviteFamily()">Create invitation</button> <button onclick="inviteFamily(true)">Revoke all access</button></section>':'')}
window.inviteFamily=async revoke=>{
 try{if(!confirm(revoke?'Remove every parent link and code for this child?':'Create a code for this child’s verified guardian? This replaces unused codes only. Linked LINE accounts keep access.'))return
 const d=await call({action:revoke?'revoke':'invite',student:selected})
 if(d.code)prompt('Send privately to the verified guardian. Redeem once within 24 hours. Access continues until revoked.',d.code);else toast('Access revoked')
 }catch(e){alert(e.message)}
}
const detail=lessonDetail
lessonDetail=function(id){detail(id);const l=db.lessons.find(x=>x.id===id)
 const box=document.createElement('section')
 box.innerHTML='<h3>Gallery</h3><p>Save attendance first. Select only families permitted to see every photo in this upload. Photos expire 72 hours after class.</p>'+l.ids.filter(x=>db.attendance[id+'-'+x]==='Present').map(x=>'<label style="display:block"><input type="checkbox" value="'+x+'"> '+esc(student(x).name)+'</label>').join('')+'<input type="file" accept="image/*,.heic,.heif" multiple><button type="button">Publish photos</button><p role="status"></p><div></div>'
 $('#modal').append(box)
 const status=box.querySelector('p[role]'),button=box.querySelector('button'),list=box.querySelector('div')
 async function refresh(){
 try{const rows=await call({action:'photos',lesson:id});list.replaceChildren()
 for(const row of rows){const b=document.createElement('button');b.type='button';b.textContent='Remove photo · '+row.audience.map(x=>student(x).name).join(', ')+' · '+new Date(row.expires).toLocaleString()
 b.onclick=async()=>{if(confirm('Permanently delete this photo?'))try{await call({action:'remove',lesson:id,photo:row.id});refresh()}catch(e){status.textContent=e.message}};list.append(b)}
 }catch(e){status.textContent=e.message}}
 refresh()
 button.onclick=async()=>{
 const students=[...box.querySelectorAll(':checked')].map(x=>+x.value),input=box.querySelector('[type=file]')
 if(!students.length||!input.files.length){status.textContent='Select present students and photos.';return}
 button.disabled=true;let n=0
 try{for(const f of input.files){const img=await galleryBitmap(f),c=document.createElement('canvas')
 let image
 try{
 for(let edge=1800;edge>=300&&!image;edge=Math.floor(edge*.78)){
 const k=Math.min(1,edge/Math.max(img.width,img.height))
 c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k))
 c.getContext('2d').drawImage(img,0,0,c.width,c.height)
 let low=.5,high=.94
 for(let i=0;i<7;i++){
 const q=i?(low+high)/2:high
 const jpeg=c.toDataURL('image/jpeg',q)
 const size=(jpeg.length-23)*.75
 if(size>300000)high=q
 else{image=jpeg;low=q;if(size>=200000||!i)break}
 }
 }
 }finally{img.close()}
 if(!image)throw Error('Unable to compress photo.')
 await call({action:'upload',students,lesson:id,image});n++;status.textContent=n+' published'}
 input.value=''}catch(e){status.textContent=n+' published. '+e.message}finally{button.disabled=false;refresh()}}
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
