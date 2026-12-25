// One immutable mapping per deployed build. Reading the website twice, deploying
// the same artifact again, or rolling back to it must not consume another number.
let liveVersion
async function assignSiteVersion(db,build,prior){
 const find=()=>db.prepare('SELECT version FROM site_releases WHERE build=?').bind(build).first()
 const existing=await find()
 if(existing)return existing.version
 // Atomic assignment, including simultaneous requests in multiple Worker isolates.
 const created=await db.prepare(`INSERT OR IGNORE INTO site_releases(build,version)
    SELECT ?,max(COALESCE(MAX(version),0),?)+1 FROM site_releases
    RETURNING version`).bind(build,prior).first()
 return (created || await find()).version
}
async function siteVersion(db){
 if(!liveVersion)liveVersion=await assignSiteVersion(db,release,previousSiteVersion)
 return liveVersion
}
async function stampSitePage(response,db){
 const html=await response.text()
 let version
 try{version=await siteVersion(db)}catch{
  // An unavailable registry must never lock users out or report a guessed version.
  return new Response(html,{headers:response.headers,status:response.status})
 }
 const label='v'+version
 const page=html.replace('<html lang="vi"','<html lang="vi" data-site-version="'+version+'"')
  .replaceAll('data-app-version></small>','data-app-version>'+label+'</small>')
  .replace('class="management" aria-label="Quản lý"','class="management" aria-label="Quản lý, phiên bản '+label+'"')
  .replace('</title>',' · '+label+'</title>')
 const h=new Headers(response.headers)
 h.set('X-Sang-Version',String(version))
 return new Response(page,{headers:h,status:response.status})
}
