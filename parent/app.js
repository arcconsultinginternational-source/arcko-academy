const $=s=>document.querySelector(s),main=$('main'),msg=$('#msg'),box=$('details')
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
let student,view='Credits',generation=0
async function api(extra){
 const token=liff.getIDToken()
 if(!token)throw Error('Please reopen Student Club in LINE.')
 const r=await fetch('/api/family',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,student,gallery:view==='Gallery',...extra})})
 const d=await r.json()
 if(!r.ok)throw Error(d.error)
 return d
}
async function show(code,choice){
 const gen=++generation
 main.replaceChildren();msg.textContent='Loading…';box.hidden=true
 try{
 const d=await api({code})
 if(gen!==generation)return
 let initial
 msg.textContent=''
 if(code && choice && d.children.some(child=>child.id===d.sid)){
   msg.textContent='Child linked. Checking LINE notifications…'
   try{
     if(!d.alerts)throw Error()
     initial=await api(choice.enable
       ?{action:'clubOpt',student:d.sid,enabled:true,offers:choice.offers}
       :{action:'clubPrefs',student:d.sid})
     if(typeof initial.enabled!=='boolean'||(choice.enable&&!initial.enabled))throw Error()
     msg.textContent=initial.enabled?'Child linked. LINE notifications are on.':'Child linked. LINE notifications are off.'
   }catch{
     initial=undefined
     msg.textContent='Child linked. We couldn’t confirm LINE notifications. Add Arcko on LINE, then check LINE notifications in Student Club. You don’t need another code.'
   }
   if(gen!==generation)return
 }
 box.hidden=false
 if(!d.children.length){
 student=undefined;box.open=true;$('summary').textContent='Link your child'
 $('h1').textContent='Welcome!';$('#sub').textContent='See your child’s class credits and latest creations.'
 return
 }
 student=d.sid
 const s=d.children.find(x=>x.id===student)
 box.open=false;$('summary').textContent='Link another child'
 $('h1').textContent=s.name;$('#sub').textContent='Connected with LINE'
 main.innerHTML=(d.children.length>1?'<select aria-label="Switch child">'+d.children.map(x=>'<option value="'+x.id+'" '+(x.id===student?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>':'')+
 '<section class="balance"><div>Classes left<strong>'+(s.total-s.sessions_used)+'</strong><small>'+s.sessions_used+' of '+s.total+' used</small></div><div>Arcko Coins<strong>'+(s.coins||0)+'</strong></div></section><nav>'+['Credits','Gallery'].map(v=>'<button aria-pressed="'+(v===view)+'" class="'+(v===view?'on':'')+'">'+v+'</button>').join('')+'</nav><section id="feed"></section>'
 if($('select'))$('select').onchange=e=>{student=+e.target.value;show()}
 main.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{view=b.textContent;show()})
 if(d.alerts)preferences(student,s.name,choice,initial)
 const feed=$('#feed')
 feed.innerHTML=view==='Credits'?'<h2>Class history</h2>':'<h2>Class photos</h2><small>Photos are available for 72 hours after class.</small>'
 let count=0
 for(const a of d.att.sort((a,b)=>b.lessons.date.localeCompare(a.lessons.date))){
 const l=a.lessons,pics=d.photos.filter(p=>p.lesson_id===a.lesson_id)
 if(view==='Gallery'&&!pics.length)continue
 count++
 const date=new Date(l.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
 feed.insertAdjacentHTML('beforeend','<div class="row"><div>'+esc(l.subject)+'<small>'+date+' · '+esc(l.time.slice(0,5))+'</small></div>'+(view==='Credits'?'<span>−1 credit</span>':'')+'</div>')
 if(view==='Gallery')for(const p of pics){
 const img=new Image();img.alt=l.subject+' class';img.draggable=false;feed.append(img)
 api({photo:p.id}).then(r=>{const ms=Date.parse(p.expires)-Date.now();if(ms>0&&r.image&&gen===generation){img.src=r.image;setTimeout(()=>img.remove(),ms)}else img.remove()}).catch(()=>{img.replaceWith('Photo unavailable. Try reopening Gallery.')})
 }}
 if(!count)feed.append(view==='Credits'?'No classes recorded yet.':'No recent photos yet.')
 }catch(e){
 if(gen!==generation)return
 msg.textContent=e.message
 if(code&&/code|invitation/i.test(e.message)){box.hidden=false;box.open=true}
 retry()
 }}
function retry(){main.innerHTML='<button>Try again</button>';main.querySelector('button').onclick=()=>location.reload()}
const linkForm=box.querySelector('form')
linkForm.querySelector('button').outerHTML=`
 <p>Get class reminders, photo alerts, low credit alerts and personal updates for this child in Arcko’s LINE chat. You can turn them off anytime.</p>
 <label style="display:flex;align-items:center;gap:10px;margin:14px 0"><input type="checkbox" id="linkOffers" style="width:20px;height:20px;min-height:0;margin:0;flex:none">Also receive offers and links (optional)</label>
 <button type="submit" class="on" id="linkUpdates">Link child &amp; enable LINE notifications</button>
 <button type="submit" style="margin-top:10px">Link without notifications</button>`
let linking=false
$('#code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#linkUpdates').focus()}}
linkForm.onsubmit=async e=>{
 e.preventDefault()
 const code=$('#code').value.trim()
 if(!code||linking)return
 const enable=e.submitter===$('#linkUpdates')
 const choice={enable,offers:enable&&$('#linkOffers').checked}
 linking=true
 linkForm.reset();student=undefined;view='Credits'
 try{await show(code,choice)}finally{linking=false}
}
;(async()=>{try{
 const {liffId}=await (await fetch('/api/family')).json()
 if(!liffId)throw Error()
 await liff.init({liffId})
 if(!liff.isLoggedIn()){
 msg.textContent=''
 main.innerHTML='<section><h2>Open Student Club</h2><p>Use the same LINE account each time. New here? You’ll need your invitation code just once.</p><button class="on">Continue with LINE</button></section>'
 main.querySelector('button').onclick=()=>liff.login();return
 }
 await show()
 }catch{msg.textContent='Could not connect to LINE. Reopen Student Club from the Arcko chat.';retry()}})()

const answered=new Set()
function preferences(sid,name,choice,initial){
 const panel=document.createElement('details')
 panel.innerHTML='<summary>LINE notifications</summary><p>Get class reminders, photo alerts, low credit alerts and personal updates for <b></b> in Arcko’s LINE chat. You can change this anytime.</p><small>Already friends? You’re all set. Otherwise <a href="https://line.me/R/ti/p/@554qdsmy">add Arcko on LINE</a> first.</small><label><input type="checkbox"> Receive class and personal updates</label><label><input type="checkbox"> Also receive offers and links (optional)</label><button class="on">Save preferences</button><button style="margin-top:8px">Not now</button><small role="status"></small>'
 panel.querySelector('b').textContent=name
 main.querySelector('nav').before(panel)
 const [enabled,offers]=panel.querySelectorAll('input')
 const [save,skip]=panel.querySelectorAll('button')
 const title=panel.querySelector('summary'),note=panel.querySelector('small[role]')
 for(const el of [enabled,offers]){
   el.style.cssText='width:20px;height:20px;min-height:0;vertical-align:middle;margin:10px 6px 10px 0'
   el.parentNode.style.display='block'
 }
 let prompt=false,key,loaded=false
 function remember(){
   answered.add(key)
   try{localStorage.setItem(key,'1')}catch{}
 }
 function render(){
   enabled.parentNode.hidden=prompt
   enabled.parentNode.style.display=prompt?'none':'block'
   skip.hidden=!prompt
   save.textContent=prompt?'Allow LINE notifications':loaded?'Save preferences':'Try again'
   enabled.disabled=offers.disabled=!loaded
   offers.disabled=!loaded||(!prompt&&!enabled.checked)
   save.disabled=skip.disabled=false
 }
 enabled.onchange=()=>{if(!enabled.checked)offers.checked=false;render()}
 skip.onclick=()=>{
   remember();title.textContent='LINE notifications · Off';prompt=false;offers.checked=false;panel.open=false
   note.textContent='LINE alerts off.';render()
 }
 async function sync(write,result){
   enabled.disabled=offers.disabled=save.disabled=skip.disabled=true
   note.textContent=write?'Saving…':'Loading…'
   try{
     const d=result||await api(write?{action:'clubOpt',student:sid,enabled:prompt||enabled.checked,offers:offers.checked}:{action:'clubPrefs',student:sid})
     if(typeof d.enabled!=='boolean')throw Error('Reopen Student Club.')
     key='arcko:alerts:'+d.promptKey
     loaded=true
     enabled.checked=d.enabled;offers.checked=!!d.offers
     if(write||d.enabled||choice)remember()
     let seen=answered.has(key)
     try{seen=seen||!!localStorage.getItem(key)}catch{}
     prompt=!seen&&!d.enabled&&!!d.promptKey
     title.textContent=prompt?'Get updates on LINE?':'LINE notifications · '+(d.enabled?'On':'Off')
     if(prompt)panel.open=true
     note.textContent=prompt?'':d.enabled?'LINE alerts on. You can turn them off here anytime.':'LINE alerts off.'
   }catch(e){note.textContent=e.message}
   render()
 }
 save.onclick=()=>sync(loaded)
 skip.hidden=true
 sync(false,initial)
}
