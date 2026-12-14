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
async function show(code){
 const gen=++generation
 main.replaceChildren();msg.textContent='Loading…';box.hidden=true
 try{
 const d=await api({code})
 if(gen!==generation)return
 box.hidden=false;msg.textContent=''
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
 if(d.alerts)preferences(student)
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
$('form').onsubmit=async e=>{
 e.preventDefault()
 const code=$('input').value.trim()
 if(!code)return
 $('input').value='';student=undefined;view='Credits';await show(code)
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

function preferences(sid){
 const panel=document.createElement('details')
 panel.innerHTML='<summary>LINE notifications</summary><p>For this child only. <a href="https://line.me/R/ti/p/@554qdsmy">Add Arcko on LINE</a> first.</p><label><input type="checkbox"> Class reminders, new photos, low credits and personal updates</label><label><input type="checkbox"> Also receive offers and links</label><button class="on">Save preferences</button><small role="status"></small>'
 main.querySelector('nav').before(panel)
 const [enabled,offers]=panel.querySelectorAll('input')
 for(const el of [enabled,offers]){
 el.style.cssText='width:20px;height:20px;min-height:0;vertical-align:middle;margin:10px 6px 10px 0'
 el.parentNode.style.display='block'
 }
 const save=panel.querySelector('button'),note=panel.querySelector('small')
 enabled.onchange=()=>{offers.disabled=!enabled.checked;if(!enabled.checked)offers.checked=false}
 async function sync(action){
 enabled.disabled=offers.disabled=save.disabled=true
 note.textContent=action==='clubOpt'?'Saving…':'Loading…'
 try{
 const d=await api({action,student:sid,enabled:enabled.checked,offers:offers.checked})
 if(typeof d.enabled!=='boolean')throw Error('Reopen Student Club.')
 enabled.checked=d.enabled;offers.checked=d.offers
 enabled.disabled=save.disabled=false;enabled.onchange()
 note.textContent=d.enabled?'LINE alerts on. You can turn them off here anytime.':'LINE alerts off.'
 }catch(e){note.textContent=e.message;panel.ontoggle=load}
 }
 function load(){if(panel.open){panel.ontoggle=null;sync('clubPrefs')}}
 panel.ontoggle=load
 save.onclick=()=>sync('clubOpt')
}
