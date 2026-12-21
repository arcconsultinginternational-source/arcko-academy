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
 const p=await fetch(url+'/rest/v1/profiles?select=role&id=eq.'+encodeURIComponent(id),{headers})
 if(!p.ok||(await p.json())[0]?.role!=='owner')return fail(403,'Owner only.')
 const {since,until,branch,dashboard}=req.body
 const token=req.body.token||(dashboard===true?process.env.META_ADS_READ_TOKEN:null)
 if(dashboard===true&&!token)return fail(400,'Paste a read-only Meta token to refresh, or configure META_ADS_READ_TOKEN for automatic loading.')
 if(branch!='3'||!token||![since,until].every(d=>/^\d{4}-\d\d-\d\d$/.test(d))||!(Date.parse(until)>=Date.parse(since))||Date.parse(until)-Date.parse(since)>86400000*92)return fail(400,'Choose up to 93 days for Ploenchit.')
 const get=async(path,params={})=>{
 const r=await fetch('https://graph.facebook.com/'+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(14000)})
 if(!r.ok)throw Error()
 return r.json()
 }
 const permissions=await get('me/permissions')
 const allowed=permissions.data.filter(x=>x.status==='granted').map(x=>x.permission)
 if(!allowed.includes('ads_read')||allowed.some(x=>!['ads_read','public_profile'].includes(x))||permissions.paging?.next)return fail(400,'Use a user token with ads_read and public_profile only.')
 const account='act_1087082917115551'
 const info=await get(account,{fields:'currency,timezone_name'})
 if(info.currency!=='THB'||info.timezone_name!=='Asia/Bangkok')return fail(400,'Check account currency and time zone.')
 if(dashboard===true){
  async function report(extra){
   const rows=[]
   let after=''
   do{
    const page=await get(account+'/insights',{level:'account',time_range:JSON.stringify({since,until}),fields:'spend,impressions,clicks,reach,actions,date_start',limit:500,...extra,...(after?{after}:{})})
    for(const x of page.data)rows.push({cost:+x.spend,impressions:+x.impressions,clicks:+x.clicks,reach:+x.reach,leads:Number(x.actions?.find(a=>a.action_type==='lead')?.value||0),date:x.date_start,month:x.date_start.slice(0,7),publisherPlatform:x.publisher_platform,campaignName:x.campaign_name})
    after=page.paging?.next?page.paging.cursors?.after:''
    if((page.paging?.next&&!after)||rows.length>15000)throw Error()
   }while(after)
   return rows
  }
  const [totals,platforms,campaigns,months,daily]=await Promise.all([report({}),report({breakdowns:'publisher_platform'}),report({level:'campaign',fields:'campaign_name,spend,impressions,clicks,reach,actions,date_start'}),report({time_increment:'monthly'}),report({time_increment:1})])
  return res.json({since,until,total:totals[0]||{cost:0,impressions:0,clicks:0,reach:0,leads:0},platforms,campaigns,months,daily})
 }
 let after='',rows=[]
 do{
 const page=await get(account+'/insights',{level:'ad',time_increment:'1',time_range:JSON.stringify({since,until}),fields:'ad_id,ad_name,adset_name,campaign_name,spend,impressions,inline_link_clicks,actions,date_start,date_stop',limit:'500',...(after?{after}:{})})
 for(const r of page.data)rows.push([r.ad_id,r.ad_name,r.adset_name,r.campaign_name,r.spend,r.impressions,r.inline_link_clicks,r.actions?.find(a=>a.action_type==='lead')?.value,r.date_start,r.date_stop])
 after=page.paging?.next?page.paging.cursors?.after:''
 if((page.paging?.next&&!after)||rows.length>15000)return fail(400,'Use a shorter period.')
 }while(after)
 return res.json({rows})
 }catch{return fail(502,'Check the Meta token, ad account access and date range.')}
}