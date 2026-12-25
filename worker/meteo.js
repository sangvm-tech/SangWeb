// Owner-only POST requests keep location data out of the Site URL and D1.
async function meteo(path,data){
 const valid=(n,bound)=>Number.isFinite(n)&&Math.abs(n)<=bound
 const search=path==='/api/places'
 let url
 if(search){
  if(typeof data?.query!=='string'||data.query.trim().length<2||data.query.length>90)return fail()
  url=new URL('https://geocoding-api.open-meteo.com/v1/search')
  url.search=new URLSearchParams({name:data.query.trim(),language:'vi',count:'6',format:'json'})
 }else{
  if(!valid(data?.lat,90)||!valid(data?.lon,180))return fail()
  url=new URL('https://api.open-meteo.com/v1/forecast')
  url.search=new URLSearchParams({
   latitude:data.lat.toFixed(2),longitude:data.lon.toFixed(2),
   current:'temperature_2m,weather_code,is_day,cloud_cover',
   daily:'sunrise,sunset',timezone:'auto',timeformat:'unixtime',past_days:'1',forecast_days:'3'
  })
 }
 const timeout=new AbortController()
 const timer=setTimeout(()=>timeout.abort(),9000)
 try{
  const response=await fetch(url.href,{signal:timeout.signal,redirect:'error'})
  if(!response.ok)throw Error()
  const result=await response.json()
  if(search){
   const normalize=value=>String(value||'').toLowerCase().normalize('NFD').replace(/\p{Mark}|\s/gu,'').replaceAll('đ','d')
   const places=(result.results||[]).filter(p=>valid(p.latitude,90)&&valid(p.longitude,180)&&p.name)
    .map(p=>({
     name:[...new Set([p.name,normalize(p.name)===normalize(p.admin1)?null:p.admin1,p.country].filter(Boolean))].join(', ').slice(0,140),
     lat:+p.latitude.toFixed(2),lon:+p.longitude.toFixed(2),zone:p.timezone
    }))
   return json({places})
  }
  const {current:c,daily,timezone}=result
  if(!Number.isFinite(c?.time)||!Number.isFinite(c?.weather_code)||!Number.isFinite(c?.temperature_2m)||
     ![0,1].includes(c.is_day)||!Array.isArray(daily?.sunrise)||!Array.isArray(daily?.sunset)||!timezone)throw Error()
  return json({zone:timezone,time:c.time,temp:c.temperature_2m,code:c.weather_code,
   cover:c.cloud_cover,day:!!c.is_day,rise:daily.sunrise,set:daily.sunset})
 }catch{
  return fail(503,search?'Chưa thể tìm địa điểm. Hãy thử lại.':'Chưa lấy được thời tiết từ Open-Meteo.')
 }finally{
  clearTimeout(timer)
 }
}
