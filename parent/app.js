const $=s=>document.querySelector(s),main=$('main'),msg=$('#msg'),escapeText=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
let token='',session='',student,view='Credits',generation=0
async function api(extra){
 const r=await fetch('/api/family',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,session,student,gallery:view==='Gallery',...extra})})
 const d=await r.json();if(!r.ok)throw Error(d.error);return d
}
async function show(code){
 const gen=++generation;main.replaceChildren();msg.textContent='Loading…'
 try{let d=await api({code})
 if(d.session){session=d.session;setTimeout(()=>location.reload(),1800000);d=await api({})}
 if(gen!==generation)return
 if(!d.children.length){msg.textContent='Enter an invitation to view your child’s classes.';$('details').open=true;return}
 student=d.sid;const s=d.children.find(x=>x.id===student)
 $('details').open=false;msg.textContent=''
 main.innerHTML='<h1>'+escapeText(s.name)+'</h1>'+(d.children.length>1?'<select aria-label="Child">'+d.children.map(x=>'<option value="'+x.id+'" '+(x.id===student?'selected':'')+'>'+escapeText(x.name)+'</option>').join('')+'</select>':'')+'<section class="hero"><small>Classes left</small><strong>'+(s.total-s.sessions_used)+'</strong> of '+s.total+'<div>'+s.sessions_used+' used · '+s.coins+' Arcko Coins</div></section><nav>'+['Credits','Gallery'].map(v=>'<button class="'+(v===view?'on':'')+'">'+v+'</button>').join('')+'</nav><section id="feed"></section>'
 if($('select'))$('select').onchange=e=>{student=+e.target.value;show()}
 main.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{view=b.textContent;show()})
 const feed=$('#feed')
 feed.innerHTML=view==='Credits'?'<h2>Classes attended</h2>':'<h2>Class photos</h2><small>Available for 3 days after class.</small>'
 let count=0
 for(const a of d.att.sort((a,b)=>b.lessons.date.localeCompare(a.lessons.date))){
 const l=a.lessons,pics=d.photos.filter(p=>p.lesson_id===a.lesson_id)
 if(view==='Gallery'&&!pics.length)continue
 count++;feed.insertAdjacentHTML('beforeend','<div class="row"><div>'+escapeText(l.subject)+'<small>'+escapeText(l.date)+' · '+escapeText(l.time)+'</small></div>'+(view==='Credits'?'−1 credit':'')+'</div>')
 if(view==='Gallery')for(const p of pics){
 const img=new Image();img.draggable=false;img.oncontextmenu=e=>e.preventDefault();img.style.cssText='-webkit-touch-callout:none;user-select:none;pointer-events:none';img.alt=l.subject+' class';feed.append(img)
 api({photo:p.id}).then(r=>{const ms=Date.parse(p.expires)-Date.now();if(ms>0&&r.image&&gen===generation){img.src=r.image;setTimeout(()=>img.remove(),ms)}else img.remove()}).catch(()=>img.remove())
 }}
 if(!count)feed.append(view==='Credits'?'No recorded attendance yet.':'No photos available right now.')
 }catch(e){msg.textContent=e.message;$('details').open=true}}
$('#temp').onclick=()=>{if(!$('input').value.trim()){msg.textContent='Enter your code first.';return}token='';student=undefined;showCode()}
function showCode(){const code=$('input').value.trim();if(!code)return;$('input').value='';student=undefined;show(code)}
$('#link').onclick=showCode
;(async()=>{try{const {liffId}=await (await fetch('/api/family')).json()
 if(liffId){await liff.init({liffId});if(!liff.isLoggedIn()){$('#link').textContent='Log in with LINE';$('#link').onclick=()=>liff.login();msg.textContent='Sign in first, then enter your invitation.';return}
 token=liff.getIDToken();if(!token)throw Error()}
 await show()}catch{msg.textContent='LINE unavailable. Use a one-time code.'}})()
