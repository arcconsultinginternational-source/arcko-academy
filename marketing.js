(function(){
'use strict'
function check(ok,message){if(!ok)throw Error(message)}
const sum=(rows,k)=>rows.reduce((n,r)=>n+r[k],0)
const day=n=>new Date(n*86400000).toISOString().slice(0,10)
const num=d=>Date.parse(d)/86400000
const today=()=>day(Math.floor((Date.now()+25200000)/86400000))
function date(s,format){
 s=String(s||'').trim()
 if(/^\d{5}$/.test(s))s=day(+s-25569)
 let m=s.match(/^(\d{4})[-/](\d\d?)[-/](\d\d?)$/)
 if(!m){
  const a=s.match(/^(\d\d?)[-/](\d\d?)[-/](\d{4})$/)
  check(a&&format,'Use YYYY-MM-DD or choose the file’s day/month order.')
  m=[0,a[3],a[format==='DMY'?2:1],a[format==='DMY'?1:2]]
 }
 const d=[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-')
 check(Number.isFinite(num(d))&&day(num(d))===d&&d>='2004-01-01'&&d<=today(),'Invalid or future date: '+d)
 return d
}
function csv(raw){
 const s=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
 const sep=[',',';','\t'].sort((a,b)=>s.split('\n',1)[0].split(b).length-s.split('\n',1)[0].split(a).length)[0]
 const rows=[];let row=[],v='',q=false,closed=false
 for(let i=0;i<=s.length;i++){
  const c=s[i]??'\n'
  if(q){if(c!=='"')v+=c;else if(s[i+1]==='"'){v+='"';i++}else{q=false;closed=true}}
  else if(c===sep||c==='\n'){
   row.push(v.trim());v='';closed=false
   if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
  }else if(c==='"'&&!v&&!closed)q=true
  else {check(!closed&&c!=='"','Malformed quoted CSV. Export again.');v+=c}
 }
 check(!q,'Unclosed CSV quote.');return rows
}
const norm=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ')
function parse(rows,format,thb){
 check(rows.length>1&&rows.length<=15001,'Use 1–15,000 ad rows per import.')
 const h=Array.from(rows[0],norm)
 function col(...names){
  const ix=h.flatMap((n,i)=>names.includes(n)?[i]:[])
  check(ix.length<2,'Duplicate column: '+names[0]);return ix[0]
 }
 const id=col('ad id','รหัสโฆษณา','ไอดีโฆษณา'),label=col('ad name','ชื่อโฆษณา'),campaign=col('campaign name','ชื่อแคมเปญ')
 const daily=col('day','date','วัน','วันที่'),start=col('reporting starts','reporting start','เริ่มรายงาน','การรายงานเริ่มต้น','วันที่เริ่มรายงาน'),end=col('reporting ends','reporting end','สิ้นสุดรายงาน','การรายงานสิ้นสุด','วันที่สิ้นสุดรายงาน')
 const cost=col('amount spent (thb)','amount spent','จำนวนเงินที่ใช้จ่ายไป (thb)','จำนวนเงินที่ใช้จ่าย (thb)','จำนวนเงินที่ใช้ไป (thb)','ยอดเงินที่ใช้จ่าย (thb)','spend (thb)'),currency=col('currency','account currency','สกุลเงิน')
 const imp=col('impressions','อิมเพรสชัน','การแสดงผล'),click=col('link clicks','การคลิกลิงก์','คลิกลิงก์'),lead=col('leads','ลูกค้าเป้าหมาย','จำนวนลูกค้าเป้าหมาย')
 check(id!=null&&cost!=null&&(daily!=null||start!=null&&end!=null),'Missing Ad ID, Amount spent (THB), or dates. Export at Ads level with Day or Reporting starts and Reporting ends.')
 check(h[cost].includes('thb')||currency!=null||thb,'Confirm that the spend column is Thai baht.')
 check(!h.some(n=>/^(age|gender|region|placement|country|publisher platform|device platform|platform|อายุ|เพศ|ตำแหน่งการจัดวาง)$/.test(n)),'Remove audience and placement breakdowns before importing.')
 return rows.slice(1).map((row,i)=>{
  try{
   check(row.length<=h.length,'More fields than headings.')
   const val=j=>String(row[j]??'').trim()
   const ad=val(id).replace(/^'/,'')
   check(/^[1-9]\d{0,29}$/.test(ad),'Missing or rounded Ad ID. Use the original CSV, without totals or scientific notation.')
   check(currency==null||val(currency).toUpperCase()==='THB','Only THB reports are supported.')
   const start_day=date(val(daily??start),format),end_day=daily!=null?start_day:date(val(end),format)
   check(start_day<=end_day,'End precedes start.')
   function metric(j,money=false){
    let v=val(j)
    if(!money&&(!v||/^(—|--?|\u2013)$/.test(v)))return null
    if(money)v=v.replace(/^฿\s*/,'')
    check(/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v),'Invalid '+h[j]+'. Use a decimal point and no abbreviations.')
    const n=Number(v.replaceAll(',',''))
    check(n<=1e9&&(money||Number.isInteger(n)),'Check '+h[j]);return money?Math.round(n*100):n
   }
   const name=val(label)||ad,camp=val(campaign)
   check(name.length<=300&&camp.length<=300,'Name over 300 characters.')
   const setup={}
   for(const k of ['Ad set name','Ad set ID','Interests','Languages','Locations','Age range','Age min','Age max','Gender targeting','Detailed targeting','Objective']){
    const v=val(h.indexOf(norm(k)));if(v)setup[k]=v.slice(0,600)
   }
   return {...(Object.keys(setup).length?{setup}:{}),ad,label:name,campaign:camp,start_day,end_day,spend:metric(cost,true),impressions:metric(imp),clicks:metric(click),enquiries:metric(lead)}
  }catch(e){throw Error('Row '+(i+2)+': '+e.message)}
 })
}

function plan(old,rows){
 const raw=new Map(), consumed=new Set(), detailed=[]
 for(const r of rows)if(r.start_day===r.end_day){
  if(!raw.has(r.ad))raw.set(r.ad,[])
  raw.get(r.ad).push(r)
 }
 for(const p of old){
  if(p.start_day===p.end_day)continue
  const parts=(raw.get(p.ad)||[]).filter(r=>r.start_day>=p.start_day&&r.start_day<=p.end_day)
  if(!parts.length)continue
  check(new Set(parts.map(r=>r.start_day)).size===parts.length,'Duplicate daily rows.')
  check(sum(parts,'spend')===p.spend,'Daily spend differs from saved total for ad '+p.ad+'. Include the full interval '+p.start_day+' to '+p.end_day+'.')
  parts.forEach(r=>consumed.add(r))
  detailed.push({...p,setup:{...parts[0].setup,...p.setup},days_spent:Object.fromEntries(parts.map(r=>[r.start_day,r.spend]))})
 }
 rows=rows.filter(r=>!consumed.has(r)).concat(detailed)
 const key=r=>[r.ad,r.start_day,r.end_day].join('/')
 const index=new Map(old.map(r=>[key(r),r])),seen=new Set(),changes=[]
 let updates=0
 for(const r of rows){
  const k=key(r),p=index.get(k)
  check(!seen.has(k),'Duplicate ad and dates: '+k+'. Remove breakdowns or totals.')
  seen.add(k)
  if(p){
   r.setup={...p.setup,...r.setup}
   if(!r.days_spent)r.days_spent=p.spend===r.spend?p.days_spent:null
   if(Object.keys(r).every(f=>JSON.stringify(r[f]??null)===JSON.stringify(p[f]??null)))continue
  }
  r.setup=r.setup||{};r.days_spent=r.days_spent||null
  if(p)updates++
  changes.push(r);index.set(k,r)
 }
 let prev
 for(const r of [...index.values()].sort((a,b)=>a.ad.localeCompare(b.ad)||a.start_day.localeCompare(b.start_day))){
  check(!prev||prev.ad!==r.ad||prev.end_day<r.start_day,'Overlapping reports for '+r.ad+' on '+r.start_day+'. Use the same date intervals or only new dates.')
  prev=r
 }
 return {changes,updates}
}
async function readFile(f){
 check(f&&f.size<=12000000,'Select a CSV or XLSX under 12 MB.')
 const bytes=new Uint8Array(await f.arrayBuffer())
 if(!/\.xlsx$/i.test(f.name)){
  check(/\.(csv|txt|tsv)$/i.test(f.name),'Export as CSV or XLSX.')
  return csv(new TextDecoder(bytes[0]===255?'utf-16le':'utf-8',{fatal:true}).decode(bytes))
 }
 const view=new DataView(bytes.buffer),u=i=>view.getUint16(i,true),n=i=>view.getUint32(i,true)
 let pos=bytes.length-22
 while(pos>=0&&n(pos)!==0x06054b50)pos--
 check(pos>=0,'Invalid XLSX.')
 const entries=new Map(),decode=b=>new TextDecoder().decode(b)
 let z=n(pos+16),budget=30000000
 for(let i=0;i<u(pos+10);i++){
  check(n(z)===0x02014b50,'Invalid workbook directory.')
  const path=decode(bytes.slice(z+46,z+46+u(z+28)))
  entries.set(path,{offset:n(z+42),size:n(z+20),method:u(z+10)})
  z+=46+u(z+28)+u(z+30)+u(z+32)
 }
 async function xml(path){
  check(entries.has(path),'Use a standard workbook or save the report as CSV.')
  const {offset:o,size,method}=entries.get(path),p=o+30+u(o+26)+u(o+28)
  let stream=new Blob([bytes.slice(p,p+size)]).stream()
  if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
  const parts=[]
  for await(const part of stream){budget-=part.length;check(budget>=0,'Workbook too large. Use CSV.');parts.push(part)}
  const str=await new Blob(parts).text()
  check(!/<!DOCTYPE/i.test(str),'Unsupported XML.')
  const doc=new DOMParser().parseFromString(str,'application/xml')
  check(!doc.querySelector('parsererror'),'Unreadable sheet.')
  return doc
 }
 const strings=entries.has('xl/sharedStrings.xml')?[...(await xml('xl/sharedStrings.xml')).querySelectorAll('si')].map(el=>el.textContent):[]
 const sheet=await xml('xl/worksheets/sheet1.xml')
 check(!sheet.querySelector('f'),'Use an original Meta export without formulas.')
 const rows=[]
 for(const row of sheet.querySelectorAll('row')){
  const a=[]
  for(const cell of row.querySelectorAll('c')){
   const j=[...cell.getAttribute('r').match(/^[A-Z]+/)[0]].reduce((v,x)=>v*26+x.charCodeAt(0)-64,0)-1
   check(j<500,'Too many columns.')
   const t=cell.getAttribute('t'),v=cell.querySelector('v')?.textContent??''
   if((!t||t==='n')&&/^\d{16,}$/.test(v))throw Error('Excel can round long numbers. Use the original CSV or text IDs.')
   a[j]=t==='s'?strings[+v]:t==='inlineStr'?cell.textContent:v
  }
  if(a.some(Boolean))rows.push(a)
 }
 return rows
}

function analyze(rows,people,invoices,from,to,target){
 const inRange=d=>d>=from&&d<=to
 const groups=new Map(),byStudent=new Map(),byDay=new Map()
 let partial=0,paid=0,firsts=0,allSpend=0,linked=0,missing=0
 for(const r of rows){
  if(r.end_day<from||r.start_day>to)continue
  if(!inRange(r.start_day)||!inRange(r.end_day)){partial++;continue}
  if(!groups.has(r.ad))groups.set(r.ad,{...r,rows:[],leads:0,buyers:0,sales:0,booked:0,attended:0})
  const g=groups.get(r.ad);g.rows.push(r);allSpend+=r.spend
  if(r.days_spent)for(const [d,n] of Object.entries(r.days_spent))byDay.set(d,(byDay.get(d)||0)+n)
  else if(r.start_day===r.end_day)byDay.set(r.start_day,(byDay.get(r.start_day)||0)+r.spend)
 }
 for(const i of invoices){
  if(i.status!=='Paid'||!i.date)continue
  const amount=Math.round(Number(i.amount)*100)
  check(Number.isSafeInteger(amount),'Check CRM invoice amounts.')
  if(inRange(i.date))paid+=amount
  if(!byStudent.has(i.student))byStudent.set(i.student,[])
  byStudent.get(i.student).push({date:i.date,amount})
 }
 for(const list of byStudent.values()){
  list.sort((a,b)=>a.date.localeCompare(b.date))
  if(inRange(list.find(x=>x.amount>0)?.date))firsts++
 }
 const counted=new Set()
 for(const p of people){
  if(!inRange(p.date))continue
  const g=groups.get(p.ad)
  if(!g||!g.rows.some(r=>p.date>=r.start_day&&p.date<=r.end_day)){if(p.ad)missing++;continue}
  if(p.sid&&counted.has(p.sid))continue
  counted.add(p.sid);linked++
  if(p.lid){g.leads++;g.booked+=+p.booked;g.attended+=+p.attended}
  const list=byStudent.get(p.sid)||[],first=list.find(x=>x.amount>0)
  if(!first||first.date<p.date||num(first.date)-num(p.date)>=30)continue
  g.buyers++;g.sales+=sum(list.filter(x=>x.date>=p.date&&num(x.date)-num(p.date)<30),'amount')
 }
 const ads=[...groups.values()]
 for(const g of ads){
  for(const k of ['spend','clicks','impressions','enquiries'])g[k]=g.rows.some(r=>r[k]==null)?null:sum(g.rows,k)
  g.roas=g.spend?g.sales/g.spend:null;g.cac=g.buyers?g.spend/g.buyers:null
  g.ctr=g.impressions&&g.clicks!=null?100*g.clicks/g.impressions:null
  g.cpl=g.enquiries?g.spend/g.enquiries:null
  const end=g.rows.reduce((d,r)=>d>r.end_day?d:r.end_day,'')
  g.action=!g.spend?'Check zero spend':!g.buyers?'Check source links':g.buyers<5?'Small sample':num(today())-num(end)<29?'Wait for sales':!target?'Set a cost target':g.cac>target?'Review cost':g.roas<=1?'Review revenue':'Test a small increase'
 }
 ads.sort((a,b)=>(b.roas??-1)-(a.roas??-1)||b.sales-a.sales)
 return {ads,partial,paid,firsts,allSpend,linked,missing,byDay,buyers:sum(ads,'buyers'),sales:sum(ads,'sales')}
}
function coach(m){
 const groups=new Map()
 for(const a of m.ads){
  if(!a.spend)continue
  const names=new Set(a.rows.map(r=>r.campaign))
  const name=names.size===1?a.rows[0].campaign:''
  const key=name?'campaign:'+name:'ad:'+a.ad
  if(!groups.has(key))groups.set(key,{name:name||'Unassigned ad '+a.ad,named:!!name,ads:[]})
  groups.get(key).ads.push(a)
 }
 function stats(ads){
  const rows=ads.flatMap(a=>a.rows),spend=sum(ads,'spend'),sales=sum(ads,'sales'),buyers=sum(ads,'buyers')
  const leads=rows.reduce((n,r)=>n+(r.enquiries??0),0)
  return {spend,sales,buyers,leads,missing:rows.some(r=>r.spend&&r.enquiries==null),mature:num(today())-num(rows.reduce((end,r)=>r.end_day>end?r.end_day:end,''))>=29,returnRate:sales/spend,cost:leads?spend/leads:null}
 }
 const list=[...groups.values()].map(c=>({...c,...stats(c.ads)}))
 const mode=m.buyers?'sales':'leads'
 const eligible=c=>mode==='sales'?c.mature&&c.buyers>=5:c.leads>=5
 const score=c=>mode==='sales'?c.returnRate:c.leads/c.spend
 const rank=(a,b)=>score(b)-score(a)||b.spend-a.spend
 list.sort(rank)
 const candidates=list.filter(c=>c.named&&eligible(c))
 const best=m.partial?null:candidates[0]
 const tied=best&&candidates.length>1&&Math.abs(score(best)-score(candidates[1]))<1e-10
 for(const c of list){
  const choices=c.ads.map(a=>({...stats([a]),label:a.label,ad:a.ad})).filter(a=>mode==='sales'?a.mature&&a.buyers>=3:a.leads>=3).sort(rank)
  c.pick=choices.length&&(!choices[1]||score(choices[0])-score(choices[1])>1e-10)?choices[0]:null
 }
 return {list,mode,best:tied?null:best,tied,count:candidates.length}
}
if(typeof document==='undefined'){module.exports={coach,parse,csv,plan,analyze,date};return}
const base=operations
navGroups[0][1].push(['Marketing','chart'])
ADMIN_BLOCKED.push('Marketing')
operations=function(){
 if(page!=='Marketing')return base()
 if(!allowed('Invoices & payments'))return ''
 queueMicrotask(()=>{const root=document.getElementById('adsCoach');if(root)mount(root)})
 return '<div id="adsCoach" aria-live="polite">Loading marketing data…</div>'
}
const original=convertLead
convertLead=function(id){
 const l=db.leads.find(x=>x.id===id)
 if(!l)return
 const before=new Set(db.students.map(s=>s.id)),old=linkedStudent(l)
 original(id)
 const s=old||db.students.find(x=>!before.has(x.id))
 if(!s||db.leads.includes(l))return
 const history=db.extras['Marketing origin']??=[]
 if(!history.some(x=>x.name===String(s.id)))history.push({id:Date.now()+1000000,name:String(s.id),date:l.contactDay||today(),details:JSON.stringify([l.id,l.source||''])})
}
const cash=n=>n==null?'—':'฿'+(n/100).toLocaleString('en-US',{maximumFractionDigits:2})
const ratio=n=>n==null?'—':n.toFixed(2)+'×'
const pct=n=>n==null?'—':n.toFixed(2)+'%'

const span=rows=>rows.reduce(([a,b],r)=>[r.start_day<a?r.start_day:a,r.end_day>b?r.end_day:b],['9999',''])
const amount=k=>Number.isFinite(k)?k:'—'
const options=items=>items.map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join('')
async function mount(root){
 const bid=activeBranch,uid=me.id,branch=db.branchInfo?.name
 const current=()=>root.isConnected&&activeBranch===bid&&me?.id===uid&&allowed('Invoices & payments')&&db.branchInfo?.id==bid
 if(!current()){root.textContent='Refresh this branch before opening Marketing.';return}
 const el=s=>root.querySelector(s);const tokens=new WeakMap()
 async function read(t,fields,order){
  const list=[]
  for(let i=0;;i+=1000){
   let q=sb.from(t).select(fields).eq('branch_id',bid)
   for(const k of order)q=q.order(k)
   const {data,error}=await q.range(i,i+999)
   if(error)throw Error('Could not read '+t+'. Refresh and check branch access.')
   list.push(...data);if(data.length<1000)return list
  }
 }
 let sources,rows,links,from,to,tab,model,people,report,filter='',search='',draft,busy=false,notice=''
 const pref='coach:'+uid+':'+bid
 let target=0
 try{target=+localStorage.getItem(pref)||0}catch{}
 async function refresh(range){
  const results=await Promise.allSettled([read('marketing_ads','*',['start_day','ad','end_day']),read('marketing_matches','*',['record_key']),read('marketing_sources','student_id',['student_id'])])
  for(const r of results)if(r.status==='rejected')throw r.reason
  if(!current())return
  ;[rows,links,sources]=results.map(r=>r.value)
  const bounds=rows.length?span(rows):[day(num(today())-29),today()]
  ;[from,to]=range||bounds
  tab=!range&&titles.includes('FB + IG')?'FB + IG':rows.length?'Overview':'Import';filter='';draft=null
  draw()
 }
 function contacts(){
  const matches=new Map(links.map(m=>[m.record_key,m]))
  
  const origins=new Map(),trial=new Map()
  for(const x of db.extras['Marketing origin']||[]){
   try{const [id,source]=JSON.parse(x.details);origins.set(+x.name,{id,source,date:x.date})}catch{}
  }
  for(const l of db.lessons)for(const t of l.trials||[])if(t.leadId)trial.set(+t.leadId,trial.get(+t.leadId)||t.status==='Present')
  const known=new Set(rows.map(r=>r.ad))
  function person(name,sid,lid,source,d,sub){
   const key=lid?'l'+lid:'s'+sid,m=matches.get(key)
   const tag=String(source).trim().match(/^(?:meta:)?([1-9]\d{5,29})$/i)?.[1]
   const ad=m?.ad||(known.has(tag)?tag:'')
   return {key,name,sid,lid,sub,source,date:m?.contact_day||d,ad,manual:!!m,booked:trial.has(lid),attended:trial.get(lid)===true}
  }
  const out=db.leads.map(l=>person(l.child||l.name,null,l.id,l.source,l.contactDay,l.subject))
  for(const s of db.students){
   const x=origins.get(s.id)
   out.push(person(s.name,s.id,x?.id,x?.source,x?.date,s.subject))
  }
  return out
 }
 function grid(head,body){
  return '<div class="acscroll"><table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 }
 function card(label,v,hint){return `<div class="acbox"><small>${label}</small><strong>${v}</strong><small>${hint}</small></div>`}
 function calendar(d){
 const byDate=new Map(d.daily.map(x=>[x.date,x]))
 d.daily=[]
 for(let i=Date.parse(d.since);i<=Date.parse(d.until);i+=86400000){
 const date=new Date(i).toISOString().slice(0,10)
 d.daily.push(byDate.get(date)||{date,cost:0})
 }
 return d
}
 function paidView(data){
 const {total:t,platforms,campaigns,months,daily}=data
 const fmt=n=>Number(n).toLocaleString('en-US'), money=n=>'฿'+Number(n).toLocaleString('en-US',{maximumFractionDigits:2}),per=(n,d)=>d?money(n/d):'—',pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—'
 const metrics=r=>[money(r.cost),fmt(r.reach),fmt(r.impressions),fmt(r.clicks),pct(r.clicks,r.impressions),fmt(r.leads),per(r.cost,r.leads)]
 const tile=(label,val)=>'<div><small>'+label+'</small><b>'+val+'</b></div>'
 const table=(label,key,list)=>'<div class="scroll"><table><thead><tr>'+[label,'Spend','Reach','Impressions','All clicks','CTR','Leads','Cost / lead'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+list.map(r=>'<tr>'+[esc(r[key]),...metrics(r)].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const best=campaigns.filter(x=>x.leads>=5).sort((a,b)=>a.cost/a.leads-b.cost/b.leads)[0]
 const peak=Math.max(1,...daily.map(x=>x.cost))
 return `<section class="paid">
 <div class="paidBanner"><small>ARCKO &nbsp; / &nbsp; PAID SOCIAL &nbsp; · &nbsp; ${data.since} – ${data.until}</small>
 <h2>${fmt(t.leads)} Meta leads</h2>${money(t.cost)} spent &nbsp; · &nbsp; ${per(t.cost,t.leads)} per lead &nbsp; · &nbsp; ${fmt(t.reach)} people reached</div>
 <div class="tiles">${tile('Impressions',fmt(t.impressions))+tile('All clicks',fmt(t.clicks))+tile('Click rate',pct(t.clicks,t.impressions))+tile('Cost / click',per(t.cost,t.clicks))+tile('CPM',per(t.cost*1000,t.impressions))}</div>
 <div class="pair">${['facebook','instagram'].map((p,i)=>{
 const r=platforms.find(x=>x.publisherPlatform===p)
 return '<article style="--brand:'+(i?'#ce427a':'#1674dd')+'"><h3>'+ (i?'Instagram':'Facebook')+'</h3>'+(r?'<strong>'+money(r.cost)+'</strong> · '+pct(r.cost,t.cost)+' of spend<progress max="'+Math.max(1,t.cost)+'" value="'+r.cost+'"></progress><div class="tiles">'+tile('Reach',fmt(r.reach))+tile('Clicks',fmt(r.clicks))+tile('Leads',fmt(r.leads))+tile('Cost / lead',per(r.cost,r.leads))+'</div>':'No delivery reported')+'</article>'
 }).join('')}</div>
 <small>${platforms.filter(x=>!['facebook','instagram'].includes(x.publisherPlatform)).map(x=>esc(x.publisherPlatform)+': '+money(x.cost)).join(' · ')} &nbsp; Reach overlaps across platforms. </small>
 <article><h3>Daily spend · THB</h3><div class="bars">${daily.map(x=>'<span title="'+x.date+' · '+money(x.cost)+'" style="height:'+100*x.cost/peak+'%"></span>').join('')}</div><small>${data.since} → ${data.until} · Peak ${daily.length?money(Math.max(...daily.map(x=>x.cost))):'—'}</small></article>
 <article><h3>Monthly spend</h3>${table('Month','month',months)}</article>
 <article><h3>Campaign performance</h3>${best?'<p><b>'+esc(best.campaignName)+'</b> had the lowest cost per lead among campaigns with at least five leads ('+per(best.cost,best.leads)+'). Check paid enrolments before scaling.</p>':''}${table('Campaign','campaignName',campaigns.slice().sort((a,b)=>b.cost-a.cost))}</article>
 <small>Meta leads are not confirmed students. Clicks include all ad interactions counted as clicks. Months cover selected dates only.</small></section>`
}
 let lastPaid
 function savedSocial(){
  if(!rows.length)return '<p>No saved ad reports yet. Use Import Meta report or refresh from Meta above.</p>'
  const [start,end]=span(rows)
  const total=rows.reduce((acc,r)=>acc+r.spend,0)
  return `<section class="paid"><div class="paidBanner"><small>SAVED CRM REPORTS · ALL CAMPAIGNS · ${esc(start)} – ${esc(end)}</small><h2>${cash(total)} spent</h2>Refresh from Meta for separate Facebook and Instagram figures.</div>
  <p>Saved results below cover ${esc(from)} – ${esc(to)}${filter?' · '+esc(filter):''}. Use Overview to change the saved report dates.</p>
  ${monthly()}${recommendations(model)}</section>`
 }
 function social(){
  return `<details><summary>Change dates or refresh from Meta</summary><form id="socialForm" class="acbar"><label>From<input type="date" required name="since" value="${lastPaid?.since||day(num(today())-29)}"></label><label>Through<input type="date" required name="until" max="${today()}" value="${lastPaid?.until||today()}"></label><label>Meta token · ads_read only<input autocomplete="off" type="password" placeholder="Optional if configured" name="access"></label><button class="chosen">Refresh from Meta</button></form></details><div role="status" id="socialStatus">${lastPaid?.saved?"Saved Meta report · through "+esc(lastPaid.until):""}</div><div id="socialData">${lastPaid?paidView(lastPaid):savedSocial()}</div>`
 }
 function setupSocial(){
  const f=el('#socialForm'),msg=el('#socialStatus'),out=el('#socialData'),btn=f.querySelector('button')
  f.onsubmit=async e=>{
   e.preventDefault()
   if(btn.disabled||!current())return
   const {since,until,access}=f.elements
   const body=JSON.stringify({branch:bid,dashboard:true,since:since.value,until:until.value,token:access.value.trim()})
   access.value='';btn.disabled=true;msg.textContent='Loading Facebook and Instagram…'
   try{
    const {data:{session}}=await sb.auth.getSession()
    if(!current()||!f.isConnected)return
    const r=await fetch('/api/meta-report',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(35000)})
    const d=await r.json()
    if(!current()||!f.isConnected)return
    check(r.ok&&d.total,d.error||'Refresh unavailable.')
    lastPaid=calendar(d);out.innerHTML=paidView(lastPaid)
    msg.textContent='Updated '+new Date().toLocaleString('en-GB',{timeZone:'Asia/Bangkok'})+' Bangkok'
   }catch(err){msg.textContent=(lastPaid?'Showing previous results. ':'Live refresh unavailable. ')+err.message}
   finally{btn.disabled=false}
  }
  if(!lastPaid){
   msg.textContent='Loading saved Facebook and Instagram results…'
   sb.from('arcko_meta_snapshots').select('report').eq('branch_id',bid).maybeSingle().then(({data})=>{
    if(!current()||!f.isConnected||btn.disabled||lastPaid)return
    if(!data?.report){f.requestSubmit();return}
    lastPaid=calendar({...data.report,saved:true})
    out.innerHTML=paidView(lastPaid)
    msg.textContent='Saved Meta report · through '+lastPaid.until
    if(!f.closest('details').open){
     f.elements.since.value=lastPaid.since
     f.elements.until.value=lastPaid.until
    }
   }).catch(()=>{if(current()&&f.isConnected&&!lastPaid)f.requestSubmit()})
  }
 }
 const titles=[...(me.role==='owner'&&bid==3?['FB + IG']:[]),'Overview','Ad report','Daily activity','Match sales','Budget','Import']
 function button(t,action,cls=''){return `<button type="button" class="${cls}" data-act="${action}">${esc(t)}</button>`}
 function draw(){
  if(!current())return
  people=contacts()
  report=filter?rows.filter(r=>r.campaign===filter):rows
  model=analyze(report,people,db.invoices,from,to,target)
  const campaigns=[...new Set(rows.map(r=>r.campaign).filter(Boolean))].sort()
  root.innerHTML=style+`
  <div class="acbar"><div><small>MARKETING &nbsp; / &nbsp; ${esc(branch)}</small><h1>${tab==='FB + IG'?'Marketing Dashboard':'Ads Coach'}</h1></div>${button('Import Meta report','Import','primary')}</div>
  <div class="acbar links">${titles.map(t=>button(t,t,t===tab?'chosen':'')).join('')}</div>
  <div id="acnotice" role="status">${esc(notice)}</div>
  ${['Overview','Ad report','Daily activity','Budget'].includes(tab)?`
   <form class="acbar" id="range"><label>From<input required type="date" name="from" value="${from}"></label><label>Through<input required type="date" name="to" max="${today()}" value="${to}"></label><label>Campaign<select name="campaign">${options([['','All campaigns'],...campaigns.map(c=>[c,c])])}</select></label>
   <button class="chosen">Apply</button></form><div class="acbar links">${['7 days','30 days','Last month','All history','Export CSV'].map(x=>button(x,x)).join('')}</div>
   ${model.partial?'<p class="warning">'+model.partial+' report rows cross these dates and were excluded. Choose All history for complete intervals. Recommendations paused.</p>':''}
   ${!model.ads.length?'<p class="warning">No complete ad rows in this selection. Try All history or import a report.</p>':''}`:''}
  <div id="content"></div>`
  if(el('#range')){
   el('#range').elements.campaign.value=filter
   el('#range').onsubmit=e=>{e.preventDefault();const f=e.target.elements;if(f.from.value>f.to.value)return warn('Start must be before end.');from=f.from.value;to=f.to.value;filter=f.campaign.value;draw()}
  }
  el('#content').innerHTML=({'FB + IG':social,'Overview':overview,'Daily activity':daily,'Ad report':ranking,'Budget':budget,'Match sales':match,'Import':upload})[tab]()
  if(tab==='FB + IG')setupSocial()
  if(tab==='Match sales')setupMatch()
  if(tab==='Import')setupImport()
  if(tab==='Budget')setupBudget()
 }
 function warn(s){if(current()){el('#acnotice').textContent=s;el('#acnotice').scrollIntoView({block:'nearest'})}}
 function advice(g){
  if(g.action==='Test a small increase'&&g.buyers<10)return 'Verify more sales'
  if(model.partial)return 'Expand dates'
  if(!g.buyers&&g.clicks>=50&&g.enquiries===0)return 'Check form and tracking'
  if(!g.buyers&&g.booked>=5&&g.attended*2<g.booked)return 'Review trial attendance'
  return g.action
 }
 function recommendations(m){
  if(m.partial||!m.allSpend)return ''
  const {list,mode,best,tied,count}=coach(m),sales=mode==='sales'
  const title=tied?'Top campaigns are tied':!best?'No campaign pick yet':(count===1?'Only qualifying campaign: ':sales?'Best linked return: ':'Lowest cost per reported lead: ')+esc(best.name)
  const reason=!best?(sales?'Check sales links and allow 30 days for new enquiries to convert.':'Check lead tracking or import more history.'):(sales?
   best.buyers+' new paying students · '+cash(best.sales)+' linked revenue · '+ratio(best.returnRate)+' per baht spent. '+(best.returnRate<=1?'Review revenue before spending more.':!target?'Set a cost target in Budget.':best.spend/best.buyers>target?'Cost per student exceeds your target. Review before increasing spend.':best.buyers<10||count<2?'Collect more sales before increasing spend.':'Check margins and seats, then test a small increase.'):
   best.leads+' reported leads from '+cash(best.spend)+' spend · '+cash(best.cost)+' per reported lead. No linked sales yet. Match sales before increasing spend.')
  function pick(c){
   const a=c.pick
   return a?esc(a.label)+' <small>ID '+a.ad+' · '+(sales?a.buyers+' buyers · '+ratio(a.returnRate):a.leads+' leads · '+cash(a.cost)+' each')+'</small>':'No clear ad yet'
  }
  return `<section class="acbox hero"><small>${sales?'CONFIRMED CRM SALES':'EARLY SIGNAL · META LEADS'} · ${count} qualifying campaigns</small>
  <h2>${title}</h2><p>${reason}</p>
  ${best?'<p><b>Ad to review:</b> '+pick(best)+'</p>':''}
  ${button('Match sales','Match sales')} ${button('Compare ads','Ad report')}</section>
  <h2>Campaign comparison</h2>
  <p>${sales?'Ranked by linked revenue per baht. Picks require 5 new buyers per campaign, 3 per ad and a complete 30-day sales window.':'Ranked by spend per reported lead. Picks require 5 leads per campaign and 3 per ad. Clicks and messages do not count as leads.'} Campaigns grouped by exact name. Only imported spend is included.</p>
  ${grid(['Campaign','Spend','Reported leads','Cost / lead','New buyers','Linked return','Ad to review'],list.map(c=>[esc(c.name),cash(c.spend),c.leads||c.missing?((c.leads||'—')+(c.missing?' *':'')):0,cash(c.cost),c.buyers,c.buyers?ratio(c.returnRate):'—',pick(c)]))}
  ${list.some(c=>c.missing)?'<p>* Some lead counts are missing. Costs include all spend, so rankings may change with complete data.</p>':''}
  <p>These are observed results, not proof that an ad caused a sale. Check missing matches and compare similar goals before changing budgets.</p>`
 }
 function monthly(){
  const totals=new Map(),pending=new Map()
  function add(map,k,n){map.set(k,(map.get(k)||0)+n)}
  for(const r of report){
   if(r.end_day<from||r.start_day>to)continue
   if(r.days_spent){for(const [d,n] of Object.entries(r.days_spent))if(d>=from&&d<=to)add(totals,d.slice(0,7),n)}
   else if(r.start_day>=from&&r.end_day<=to&&r.start_day.slice(0,7)===r.end_day.slice(0,7))add(totals,r.start_day.slice(0,7),r.spend)
   else if(r.spend)add(pending,r.start_day+' – '+r.end_day,r.spend)
  }
  return '<h2>Monthly ad spend</h2>'+grid(['Month','Spend assigned to month'],[...totals].sort().map(([k,v])=>[k,cash(v)]))+
   (pending.size?'<p class="warning">Incomplete months. These full report totals cannot be split by date: '+[...pending].map(([k,v])=>k+': '+cash(v)).join('; ')+'. Import the original periods with Breakdown → Day. Matching totals add daily detail without double counting.</p>':'<p>Imported dates only · selected campaigns</p>')
 }
 function setupView(g){
  const fields=[...new Set(g.rows.map(r=>Object.entries(r.setup||{}).map(([k,v])=>esc(k)+': '+esc(String(v))).join('<br>')).filter(Boolean))]
  return '<details><summary>Ad setup</summary>'+(fields.join('<hr>')||'No setup imported')+'<p>Missing fields are unknown. Add targeting notes for this ad (all dates).</p><button type="button" data-act="notes" data-ad="'+g.ad+'">Edit targeting notes</button></details>'
 }
 function attribution(){
  const ids=new Set(sources.map(s=>String(s.student_id)))
  const exact=new Set(people.filter(p=>p.sid&&p.ad).map(p=>String(p.sid)))
  const paid=new Map()
  for(const i of db.invoices)if(i.student&&i.status==='Paid'&&i.amount>0&&i.date>=from&&i.date<=to){
   const id=String(i.student);paid.set(id,(paid.get(id)||0)+Math.round(i.amount*100))
  }
  const meta=[...paid.keys()].filter(id=>ids.has(id)||exact.has(id))
  return '<section class="acbox"><h2>Where paying students came from</h2><p>Whole branch · by paid invoice date, including repeat purchases. Independent of the campaign filter.</p><div class="acgrid">'+card('Meta ads · paying students',meta.length+' / '+paid.size,'Recorded sources only')+card('Meta student payments',meta.length?cash(meta.reduce((n,id)=>n+paid.get(id),0)):'—','Not campaign return')+card('Meta · ad unknown',meta.filter(id=>!exact.has(id)).length,'Source confirmed by staff')+'</div><p>'+ (paid.size-meta.length)+' paying students without a recorded Meta link. This does not mean they came from other channels.</p>'+button('Review sources','Match sales')+'</section>'
 }
 function overview(){
  const m=model,local=d=>d>=from&&d<=to
  const leads=people.filter(p=>p.lid&&local(p.date)),book=leads.filter(p=>p.booked)

  const prior=analyze(report,people,db.invoices,day(2*num(from)-num(to)-1),day(num(from)-1),target)
  const days=num(to)-num(from)+1,compare=prior.byDay.size===days&&m.byDay.size===days&&!m.partial&&!prior.partial&&prior.allSpend
  const hint=compare?((m.allSpend/prior.allSpend-1)*100).toFixed(1)+'% vs previous '+days+' days':'Imported rows only'
  return `<div class="acgrid">${card('Ad spend',cash(m.allSpend),hint)}
  ${!m.linked?card('New paying students · branch',m.firsts,'All sources')+card('Paid invoices · branch',cash(m.paid),'All sources')+card('Exact ad matches',0,'No ad attribution yet'):''}
  ${m.linked?card('New paying students',m.buyers,'Linked to selected ads')+card('Cost per new student',cash(m.buyers?m.allSpend/m.buyers:null),'Spend ÷ linked buyers')+card('Linked revenue',cash(m.sales),'First 30 days')+card('Revenue per ฿1',ratio(m.allSpend?m.sales/m.allSpend:null),'Revenue, not profit')+card('Exact ad matches',m.linked,'Leads or students'):''}</div>
  ${!m.linked?'<section class="acbox"><b>No exact ad matches for these dates</b><p>Cost per student, linked revenue and return are unknown. Choose a student, their first enquiry date and the confirmed ad.</p>'+button('Match sales','Match sales')+'</section>':''}
  ${attribution()}${monthly()}
  ${recommendations(m)}
  <h2>Whole branch · same dates</h2><p>All sources, including referrals and walk-ins. These are not ad conversions.</p>
  <div class="acgrid">${card('Recorded enquiries',leads.length,'Bangkok contact date')}${card('Booked a trial',book.length,'From those enquiries')}${card('Attended a trial',book.filter(p=>p.attended).length,'Marked present')}${card('First paid invoice',m.firsts,'Unique students')}${card('All paid invoices',cash(m.paid),'By invoice date')}</div>
  <p>Older converted leads may no longer exist. Trial outcomes include later lessons. Branch totals and linked revenue use different date windows.</p>
  ${rules()}`
 }
 function daily(){
  const records=new Map()
  function at(d){
   if(!records.has(d))records.set(d,{spend:model.byDay.get(d),leads:0,booked:0,attended:0,paid:0,buyers:0})
   return records.get(d)
  }
  const inside=d=>d>=from&&d<=to
  for(const d of model.byDay.keys())at(d)
  for(const p of people)if(p.lid&&inside(p.date))at(p.date).leads++
  for(const lesson of db.lessons)if(inside(lesson.date))for(const guest of lesson.trials||[]){
   at(lesson.date).booked++;if(guest.status==='Present')at(lesson.date).attended++
  }
  const first=new Map()
  for(const i of db.invoices)if(i.status==='Paid'&&i.date){
   if(inside(i.date))at(i.date).paid+=Math.round(i.amount*100)
   if(i.amount>0&&(!first.has(i.student)||i.date<first.get(i.student)))first.set(i.student,i.date)
  }
  for(const d of first.values())if(inside(d))at(d).buyers++
  const periods=model.ads.some(g=>g.rows.some(r=>r.start_day!==r.end_day))
  const lines=[...records.keys()].sort().reverse().map(d=>{
   const v=at(d)
   return [d,cash(v.spend),v.leads,v.booked,v.attended,v.buyers,cash(v.paid)]
  })
  return '<h2>Daily activity</h2><p>Selected ad spend alongside whole-branch CRM activity. Only dates with records are shown. A dash means no daily spend row. Trial counts are guest visits on lesson dates.</p>'+
   (periods?'<p class="warning">Multi-day totals are excluded from this view. They cannot be divided accurately by day.</p>':'')+
   grid(['Date','Daily spend','Enquiries','Trial places','Present','First buyers','Paid invoices'],lines)
 }
 function rules(){return `<details class="acbox"><summary>How to read these results</summary><p>We use a staff-confirmed ad and first contact date, or an exact Ad ID in the lead source. Dates, names and social channels alone never assign a sale. First positive paid invoice must fall on days 0–29 after contact. We include paid invoices within those 30 days, even after the report ends. Invoice date is not payment time. A returning student is not a new buyer.</p><p>Missing links understate returns. No linked sales does not prove failure. Fewer than 5 buyers is a small sample; recent reports may still convert. These are review rules, not statistical proof. Meta Leads can differ from CRM enquiries. A dash means unavailable.</p></details>`}
 function ranking(){
  return '<h2>Ads by linked return</h2><p>Compare only after confirming your sales. Scroll sideways for click and lead details.</p>'+grid(['Ad / campaign','Next step','Spend','New buyers','Cost / buyer','Linked revenue','Return','CRM leads','Trials attended / booked','Meta leads','Cost / Meta lead','Link clicks','Impressions','Click rate'],model.ads.map(g=>[
   '<b>'+esc(g.label)+'</b><small>'+esc(g.campaign)+' · '+g.ad+'</small>'+setupView(g),advice(g),cash(g.spend),g.buyers,cash(g.cac),cash(g.sales),ratio(g.roas),g.leads,g.attended+' / '+g.booked,amount(g.enquiries),cash(g.cpl),amount(g.clicks),amount(g.impressions),pct(g.ctr)]))+
   '<p>Review high costs against your target. If clicks are high but leads are missing, test the form or LINE link. Check trial attendance before increasing spend.</p>'+rules()
 }
 function budget(){return `<form class="acbox" id="planner"><h2>Plan your next month</h2><p>Enter how much you can afford to spend to gain one new paying student. Use your margin after teaching and materials.</p>
 <label>Target cost per student (฿)<input required type="number" min="1" name="goal" value="${target?target/100:''}"></label>
 <label>Available seats to fill<input type="number" min="1" required name="seats"></label>
 <label>Monthly budget (฿)<input required type="number" min="1" name="funds"></label>
 <button class="primary">Calculate</button><p id="forecast"></p></form>`}
 function setupBudget(){el('#planner').onsubmit=e=>{
  e.preventDefault();const f=e.target.elements;target=+f.goal.value*100
  try{localStorage.setItem(pref,target)}catch{}
  const m=model,cost=m.allSpend/m.buyers
  el('#forecast').textContent='Budget at your target: '+cash(target*f.seats.value)+'. '+(m.partial||!cost||m.buyers<5||m.ads.some(g=>g.action==='Wait for sales'||num(today())-num(span(g.rows)[1])<29)?'Too little mature data to project from ads.':'At the observed '+cash(cost)+' per linked buyer, this budget could fill about '+Math.min(+f.seats.value,Math.floor(f.funds.value*100/cost))+' seats if results repeat. Verify attribution first.')+' Target saved for this browser.'
 }}
 function match(){return `<section class="acbox"><h2>Which ad brought this family?</h2>
 <p>Use a confirmed ad reference from a message, form or lead record. If you’re unsure, leave it unmatched. For a past enrolment, choose the student and enter the original enquiry date.</p>
 <label>Find a lead or student<input id="finder" placeholder="Name or subject"></label><label>CRM record<select id="person"></select></label>
 <p id="info"></p><button type="button" id="markMeta" hidden></button><p>For students, confirm Facebook or Instagram advertising even without an ad ID. This records the source only. Use the form below for an exact match.</p><form id="pair"><label>First contact date<input name="contact" type="date" max="${today()}" required></label><label>Ad running that day<select required name="ad"></select></label>
 <button class="primary">Confirm match</button> <button type="button" id="unlink">Remove manual match</button></form></section>`}
 function setupMatch(){
  const f=el('#pair'),pick=el('#person'),d=f.elements.contact,ad=f.elements.ad
  let person
  function ads(){
   const choices=new Map(rows.filter(r=>d.value>=r.start_day&&d.value<=r.end_day).map(r=>[r.ad,r.label+' · '+r.campaign+' · '+r.ad]))
   ad.innerHTML=options([['',choices.size?'Choose an ad':'No imported ads for this date'],...choices])
   if(person?.ad&&choices.has(person.ad))ad.value=person.ad
  }
  function choose(){
   person=people.find(p=>p.key===pick.value);
   const mark=el('#markMeta'),sid=person?.sid,known=sources.some(s=>s.student_id==sid)
   mark.hidden=!sid||(!known&&!!person.ad)
   mark.textContent=known?'Remove Meta source tag':'Confirm Meta ads · exact ad unknown'
   mark.onclick=()=>run(async()=>{
    const q=sb.from('marketing_sources')
    const {error}=await (known?q.delete().eq('branch_id',bid).eq('student_id',sid):q.insert({branch_id:bid,student_id:sid}))
    check(!error,'Could not update source. Refresh and retry.')
    sources=known?sources.filter(s=>s.student_id!=sid):sources.concat({student_id:sid});choose();el('#acnotice').textContent='Source updated.'
   });f.hidden=!person
   el('#info').textContent=person?'Source: '+(person.source||'Unknown')+' · '+(person.ad?'Ad '+person.ad:'Unmatched'):'No records found.'
   if(!person)return
   if(person.sid){const first=db.invoices.filter(i=>i.student===person.sid&&i.status==='Paid'&&i.amount>0).map(i=>i.date).sort()[0];el('#info').textContent+=' · First paid invoice: '+(first||'None')}
   d.value=person.date||'';el('#unlink').hidden=!person.manual;ads()
  }
  function list(){
   pick.innerHTML=options(people.filter(p=>norm(p.name+' '+p.sub).includes(norm(el('#finder').value))).map(p=>[p.key,(p.sid?'Student':'Lead')+' · '+p.name+' · '+p.sub+' · '+p.key+(p.ad?' ✓':'')]))
   choose()
  }
  el('#finder').oninput=list;pick.onchange=choose;d.onchange=ads;list()
  function save(remove){
   const key=person.key,contact_day=d.value,selected=ad.value
   run(async()=>{
    const q=sb.from('marketing_matches')
    const {error}=await (remove?q.delete().eq('branch_id',bid).eq('record_key',key):q.upsert({branch_id:bid,record_key:key,contact_day,ad:selected},{onConflict:'branch_id,record_key'}))
    check(!error,'Match not saved. Check branch access and ad dates.')
    notice=remove?'Manual match removed.':'Match saved. Select the contact date range to see results.'
    await refresh([from,to]);tab='Match sales';draw()
   })
  }
  f.onsubmit=e=>{e.preventDefault();save(false)};el('#unlink').onclick=()=>save(true)
 }
 const verifyKey='meta-last-check:'+uid+':'+bid
 function previousCheck(){try{return sessionStorage.getItem(verifyKey)||'Not checked in this session.'}catch{return 'Not checked in this session.'}}
 function showCheck(message){
  if(me?.id!==uid||activeBranch!==bid||page!=='Marketing')return
  const result=message+' · '+new Date().toLocaleTimeString()
  try{sessionStorage.setItem(verifyKey,result)}catch{}
  if(current()){el('#br').textContent=result;el('#acnotice').textContent=result}
  window.alert(result)
 }
 function buildPanel(){return '<section class="acbox"><h2>Prepare paused Meta campaign</h2><p>Ploenchit · 1087082917115551. Creates three paused objects for you to edit in Ads Manager. Website traffic · link clicks · Thailand · adults 18+. Choose an existing website ad creative.</p><label>Temporary Meta token (ads_management)<input id="bt" type="text" autocomplete="off" spellcheck="false" placeholder="Click here and paste Meta token"></label>'+button('Check account and load creatives','bcheck')+'<p role="status" id="br">'+esc(previousCheck())+'</p><label>Creative<select id="bc"><option value="">Check account first</option></select></label><label>Campaign name<input id="bn" maxlength="120"></label><label>Daily budget in THB if you later activate<input id="bb" type="number" min="1" max="10000"></label>'+button('Create paused campaign, ad set and ad','bmake')+'</section>'}
 function upload(){return `${me.role==='owner'&&bid==3?buildPanel():''}${me.role==='owner'&&bid==3?'<section class="acbox"><h2>Meta · Ploenchit · read only</h2><p>Account 1087082917115551 · only use for Ploenchit campaigns. No publishing or budget changes. Use a temporary user token with ads_read only. The connector does not save it.</p><label>From<input id="ms" type="date" value="'+from+'"></label><label>Through<input id="mu" type="date" value="'+to+'"></label><label>Meta access token<input id="mt" type="text" autocomplete="off" spellcheck="false" placeholder="Click here and paste Meta token"></label>'+button('Preview Meta data','meta')+'</section>':''}<section class="acbox"><h2>Bring in a Meta Ads report</h2>
 <p>1. In Ads Manager, choose <b>Ads</b>, select any past dates and filter to <b>${esc(branch)}</b> only. Use Bangkok time and THB.</p>
 <p>2. Include Ad ID, Ad name, Campaign name, Amount spent (THB), Impressions, Link clicks and Leads. Choose Day for daily analysis, or Reporting starts and Reporting ends for totals. Remove summary rows and other breakdowns.</p>
 <p>3. Export the original CSV (recommended) or XLSX, first sheet. Keep long IDs as text. Optional: Ad set name, Interests, Age range, Languages, Locations, Objective. Use English column names if a heading isn’t recognised.</p>
 <form id="importForm"><label>Report<input type="file" name="file" required accept=".csv,.tsv,.txt,.xlsx"></label>
 <label>Date format<select name="format"><option value="">YYYY-MM-DD / Excel dates</option><option value="DMY">Day / month / year</option><option value="MDY">Month / day / year</option></select></label>
 <label><input type="checkbox" name="thb" required> I checked the branch, Bangkok dates and THB currency.</label>
 <button class="primary">Preview report</button></form><div id="review"></div></section>
 <h2>Saved history</h2><p>${rows.length?rows.length+' ad periods · '+span(rows).join(' to ')+' · '+cash(sum(rows,'spend')):'No imports yet.'} Exact dates and Ad IDs update existing figures. Other overlapping periods are blocked.</p>`}
 function setupImport(){
  for(const field of [el('#bt'),el('#mt')].filter(Boolean)){
   field.onbeforeinput=e=>e.preventDefault();field.oninput=()=>{field.value=''};field.onpaste=e=>{e.preventDefault();const t=e.clipboardData?.getData('text/plain')?.trim();if(!t)return;tokens.set(field,t);field.placeholder='Token received · ready to check'}
  }
  const form=el('#importForm')
  form.onchange=()=>{draft=null;el('#review').replaceChildren()}
  form.onsubmit=e=>{
   e.preventDefault();draft=null;el('#review').replaceChildren()
   run(async()=>{
    const f=form.elements
    const data=parse(await readFile(f.file.files[0]),f.format.value,f.thb.checked)
    preview(data)
   })
  }
 }
 function preview(data){
    const p=plan(rows,data)
    if(!current())return
    draft={...p,range:span(data)}
    el('#review').innerHTML=`<h2>Review · ${esc(branch)}</h2><p>${draft.range.join(' to ')} · ${cash(sum(data,'spend'))} · ${new Set(data.map(r=>r.ad)).size} ads</p>
    <p>${p.changes.length-p.updates} new · ${p.updates} replacements · ${data.length-p.changes.length} unchanged</p>
    ${grid(['First rows','Ad ID','From','Through','Spend'],data.slice(0,5).map(r=>[esc(r.label),r.ad,r.start_day,r.end_day,cash(r.spend)]))}
    ${p.changes.length?button('Save to '+branch+(p.updates?' & replace matching rows':''),'commit','primary'):'Already imported. No changes.'}`
 }
 async function run(fn){
  if(busy||!current())return
  busy=true;root.inert=true;el('#acnotice').textContent='Working…'
  try{await fn();if(current()&&el('#acnotice').textContent==='Working…')el('#acnotice').textContent=''}
  catch(e){warn(e.message||'Could not finish. Refresh and try again.')}
  finally{busy=false;root.inert=false}
 }
 root.onclick=e=>{
  const act=e.target.closest('[data-act]')?.dataset.act
  if(!act||busy||!current())return
  notice=''
  if(act==='bcheck'||act==='bmake'){
   const prepare=act==='bmake',name=el('#bn').value.trim(),budget=Number(el('#bb').value),creative=el('#bc').value
   if(prepare&&(!name||!creative||!Number.isInteger(budget)||budget<1||budget>10000))return warn('Select a creative and enter a campaign name and daily budget.')
   if(prepare&&!confirm('Create PAUSED objects in Ploenchit: '+name+' · ฿'+budget+'/day if activated later · Thailand adults · creative '+creative+'?'))return
   run(async()=>{try{
    el('#br').textContent=prepare?'Preparing paused objects…':'Checking Meta account…';
    if(!prepare)el('#bc').innerHTML=options([['','Checking account…']]);
    const token=tokens.get(el('#bt'))||''
    const {data:{session}}=await Promise.race([sb.auth.getSession(),new Promise((_,reject)=>setTimeout(()=>reject(Error('CRM sign-in timed out. Sign in again.')),12000))])
    check(token&&session,'Enter the token and sign in as the owner.')
    if(prepare){tokens.delete(el('#bt'));el('#bt').placeholder='Paste Meta token'}
    const r=await fetch('/api/meta-prepare',{signal:AbortSignal.timeout(prepare?60000:30000),method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({token,action:prepare?'prepare':'check',branch:bid,name,budget,creative})})
    const j=await r.json().catch(()=>({error:'CRM server returned HTTP '+r.status}));check(r.ok&&!j.error,j.error)
    if(!prepare){check(Array.isArray(j.creatives),'Unexpected Meta response.');showCheck('Account verified: Ploenchit 1087082917115551. '+j.creatives.length+' creatives loaded.')}
    if(!current())return
    if(!prepare)el('#bc').innerHTML=options([['','Choose existing creative'],...j.creatives.map(x=>[x.id,(x.name||'Creative')+' · '+x.id])])
    el('#br').textContent=prepare?'Created paused. Campaign, ad set, ad: '+j.created.join(' / '):'Account verified · Ploenchit 1087082917115551 · '+j.creatives.length+' creatives returned.'
    }catch(e){if(!prepare)showCheck('Account not verified: '+(e.message||'Request timed out.'));if(current()){el('#br').textContent=(prepare?'Preparation failed: ':'Account not verified: ')+(e.message||'Request failed.');if(!prepare)el('#bc').innerHTML=options([['','Check account again']]);el('#acnotice').textContent='See the result under Check account and load creatives.'}}
   });return
  }
  if(act==='meta'){
   draft=null;el('#review').replaceChildren()
   run(async()=>{
    const token=tokens.get(el('#mt'))||'',since=el('#ms').value,until=el('#mu').value
    tokens.delete(el('#mt'));el('#mt').placeholder='Paste Meta token'
    const {data:{session}}=await sb.auth.getSession()
    check(session&&token,'Sign in and supply a read-only token.')
    const r=await fetch('/api/meta-report',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({branch:bid,token,since,until})})
    const j=await r.json();check(r.ok,j.error)
    if(current())preview(parse([['Ad ID','Ad name','Ad set name','Campaign name','Amount spent (THB)','Impressions','Link clicks','Leads','Reporting starts','Reporting ends'],...j.rows],'',true))
   });return
  }
  if(act==='notes'){
   const ad=e.target.closest('[data-ad]').dataset.ad
   const list=rows.filter(r=>r.ad===ad)
   const notes=prompt('Interests, age range, languages and locations · ad '+ad+' · all dates',list[0]?.setup?.Notes||'')
   if(notes===null||!list.length)return
   run(async()=>{
    const {error}=await sb.from('marketing_ads').upsert(list.map(r=>({...r,setup:{...r.setup,Notes:notes.trim()}})),{onConflict:'branch_id,ad,start_day,end_day'})
    check(!error,'Could not save targeting notes.')
    list.forEach(r=>r.setup={...r.setup,Notes:notes.trim()});notice='Targeting notes saved.';draw()
   });return
  }
  if(act==='commit'&&draft){
   run(async()=>{
    const {changes,range}=draft
    const {error}=await sb.from('marketing_ads').upsert(changes.map(r=>({...r,branch_id:bid})),{onConflict:'branch_id,ad,start_day,end_day'})
    check(!error,'Could not confirm import. Refresh and preview again. Check overlapping dates and branch access.')
    notice='Saved '+changes.length+' ad periods for '+branch+'. Showing the imported dates.'
    await refresh(range)
   });return
  }
  if(act==='Export CSV'){
   downloadCsv('Arcko-ads-'+bid+'-'+from+'-'+to+'.csv',[['Branch','From','Through','Ad ID','Ad','Campaign','THB spend','New buyers','Linked THB','ROAS','Cost per buyer','Next action','Partial range'],...model.ads.map(g=>[branch,from,to,"'"+g.ad,g.label,g.campaign,g.spend/100,g.buyers,g.sales/100,g.roas,g.cac==null?'':g.cac/100,advice(g),model.partial?'Yes':'No'])]);return
  }
  if(titles.includes(act))tab=act
  else if(act==='All history'){filter='';if(rows.length)[from,to]=span(rows)}
  else if(act==='Last month'){to=day(num(today().slice(0,8)+'01')-1);from=to.slice(0,8)+'01'}
  else{to=today();from=day(num(to)-parseInt(act)+1)}
  draw()
 }
 try{await refresh()}catch(e){if(current())root.textContent=e.message}
}
const style=`<style>.paid{background:#eff7fc;padding:clamp(10px,2vw,24px);border-radius:20px;color:#142e42;font:15px/1.55 Arial,sans-serif}#adsCoach .paid .paidBanner{background:linear-gradient(115deg,#04649c,#0879a6);color:white;padding:25px;border-radius:17px}#adsCoach .paid .paidBanner h2{font:bold 38px Arial;margin:12px 0;color:white}.paid .tiles,.paid .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:14px 0}.paid .pair{grid-template-columns:repeat(auto-fit,minmax(min(310px,100%),1fr))}.paid article,.paid .tiles>div{background:white;border-radius:14px;padding:16px;min-width:0;box-shadow:0 4px 14px #145b8410}.paid article{margin:12px 0}.paid article .tiles>div{background:#f4f9fc;box-shadow:none}.paid h3{color:var(--brand,#142e42);margin:0 0 12px}.paid b,.paid strong{display:block;font-size:21px}.paid progress{display:block;width:100%;height:10px;accent-color:var(--brand)}.paid .scroll{overflow:auto}.paid table{width:100%;border-collapse:collapse}.paid td,.paid th{text-align:right;padding:12px;white-space:nowrap;border-bottom:1px solid #e3edf2}.paid td:first-child,.paid th:first-child{text-align:left}.paid .bars{display:flex;gap:3px;align-items:end;height:110px;border-bottom:1px solid #acbdcc}.paid .bars span{flex:1;background:#108ac2;border-radius:4px 4px 0 0}.paid .bars span:hover{background:#68b934}
#adsCoach{color:#233d35;max-width:1180px;margin:auto;font-size:15px;line-height:1.55;overflow-wrap:anywhere}
#adsCoach .acbar{display:flex;flex-wrap:wrap;align-items:end;gap:10px;margin:14px 0}
#adsCoach .acbar:first-of-type{justify-content:space-between}
#adsCoach .acgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(218px,100%),1fr));gap:12px}
#adsCoach .acbox{padding:22px;background:white;border:1px solid #dfe9e3;border-radius:19px}
#adsCoach .acbox strong{display:block;font:30px Jua,Arial;margin:7px 0}
#adsCoach small{display:block;color:#526963;font:13px/1.5 Arial}
#adsCoach .hero{background:#e9f5ff;border-color:#c9e2f6;margin:18px 0}
#adsCoach h2{margin:14px 0 10px;font-size:22px}
#adsCoach p{margin:10px 0 16px}
#adsCoach label{display:block;margin:9px 0;font:14px Arial}
#adsCoach .acbar label{flex:1 1 145px;min-width:0;margin:0}
#adsCoach input:not([type=checkbox]),#adsCoach select{display:block;padding:12px;border:1px solid #cbdcd4;border-radius:10px;color:inherit;background:white;width:100%;min-width:0;margin-top:6px;font-size:16px}
#adsCoach input[type=checkbox]{width:18px;height:18px;vertical-align:middle}
#adsCoach .chosen{background:#214938;color:white}
#adsCoach button{min-height:42px}
#adsCoach .links button{border-radius:22px}
#adsCoach .acscroll{overflow:auto;background:white;border-radius:16px;margin:16px 0}
#adsCoach td,#adsCoach th{white-space:nowrap;text-align:right;padding:14px}
#adsCoach td:first-child,#adsCoach th:first-child{text-align:left;white-space:normal;min-width:180px;max-width:260px}
#adsCoach .warning,#acnotice:not(:empty){padding:14px;background:#fff2d5;border-radius:12px;color:#704406;margin-bottom:12px}
#adsCoach summary{cursor:pointer;font-weight:bold}
#adsCoach .paid .paidBanner :is(small,h2){color:white}#adsCoach .acbox.hero,#adsCoach .acbox.hero :is(h2,h3,b,small,p){color:#18384b}#adsCoach .paid .bars span{background:#108ac2}#adsCoach #socialStatus{padding:10px 0;color:#345269}</style>`
})()
