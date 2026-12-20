module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 const fail=(code,error)=>res.status(code).json({error})
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return fail(405,'POST JSON only')
 try{
 const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key}=process.env
 const headers={apikey:key,Authorization:req.headers.authorization||''}
 const u=await fetch(url+'/auth/v1/user',{headers})
 if(!u.ok)return fail(401,'Sign in again.')
 const {id}=await u.json()
 if(!id)return fail(401,'Sign in again.')
 const p=await fetch(url+'/rest/v1/profiles?select=role&id=eq.'+encodeURIComponent(id),{headers})
 if(!p.ok||(await p.json())[0]?.role!=='owner')return fail(403,'Owner only.')
 const {action,token,creative,name,budget,branch}=req.body||{}
 if(String(branch)!=='3'||typeof token!=='string'||!token||!['check','prepare'].includes(action))return fail(400,'Invalid draft request.')
 const account='act_1087082917115551',created=[]
 let stage='account verification'
 const graph=async(edge,params,write=false)=>{
 const body=new URLSearchParams(params)
 const r=await fetch('https://graph.facebook.com/'+edge+(write?'':'?'+body),{method:write?'POST':'GET',headers:{Authorization:'Bearer '+token},...(write?{body}:{}),redirect:'error',signal:AbortSignal.timeout(10000)})
 const j=await r.json()
 if(!r.ok||j.error)throw Error('Meta error '+(Number(j.error?.code)||r.status)+(j.error?.error_subcode?' / '+Number(j.error.error_subcode):''))
 return j
 }
 try{
 const info=await graph(account,{fields:'id,currency,timezone_name'})
 if(info.id!==account||info.currency!=='THB'||info.timezone_name!=='Asia/Bangkok')return fail(400,'Wrong account, currency or timezone.')
 if(action==='check'){
 const list=await graph(account+'/adcreatives',{fields:'id,name',limit:'100'})
 return res.json({creatives:list.data.map(x=>({id:x.id,name:x.name}))})
 }
 if(typeof name!=='string'||!name.trim()||name.length>120||!Number.isInteger(budget)||budget<1||budget>10000||!/^\d{5,30}$/.test(creative))return fail(400,'Check name, existing creative and daily budget (฿1–10,000).')
 const c=await graph(creative,{fields:'account_id'})
 if('act_'+c.account_id!==account)return fail(400,'Creative belongs to another account.')
 async function make(edge,params){
 stage=edge
 const j=await graph(account+'/'+edge,{...params,status:'PAUSED'},true)
 if(!/^\d+$/.test(j.id))throw Error('No confirmed object ID')
 created.push(j.id);return j.id
 }
 const campaign=await make('campaigns',{name,objective:'OUTCOME_TRAFFIC',special_ad_categories:'[]',is_adset_budget_sharing_enabled:'false',buying_type:'AUCTION'})
 const set=await make('adsets',{name:name+' · Thailand adults',campaign_id:campaign,daily_budget:String(budget*100),billing_event:'IMPRESSIONS',optimization_goal:'LINK_CLICKS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',targeting:JSON.stringify({geo_locations:{countries:['TH']},age_min:18})})
 await make('ads',{name:name+' · creative',adset_id:set,creative:JSON.stringify({creative_id:creative})})
 return res.json({created})
 }catch(e){return fail(502,'Stopped at '+stage+' ('+(/^Meta error [\d /]+$/.test(e.message)?e.message:'unconfirmed response')+'). Check Ads Manager before retrying. Confirmed paused IDs: '+(created.join(', ')||'none')+'.')}
 }catch{return fail(502,'Could not verify CRM owner.')}
}