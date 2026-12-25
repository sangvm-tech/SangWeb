import {readFileSync, readdirSync, writeFileSync, mkdirSync, cpSync} from 'node:fs'
import {createHash} from 'node:crypto'
const files={}
for(const name of readdirSync('web')){
 if(/^(login\.|local-link\.|staff-entry\.)/.test(name))continue
 const type={js:'text/javascript',css:'text/css',html:'text/html',ttf:'font/ttf',txt:'text/plain',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'}[name.split('.').pop()]
 files['/'+name]=[type,readFileSync('web/'+name,'base64')]
}
const staff=readFileSync('web/team.html','utf8')
 .replace('<main>',readFileSync('web/staff-entry.html','utf8')+'<main hidden>')
 .replace('Thành viên &amp; giao việc','Cổng nhân viên')
files['/staff.html']=['text/html',Buffer.from(staff).toString('base64')]
const library = 'const memberLibrary=(()=>{\n' + readFileSync('web/menu-catalog.js','utf8') + '\nreturn {menuCatalog}\n})()'
// Bootstrap from the last Sites version before automatic numbering. When packaging,
// Sites' latest_version_number can advance the floor across skipped saves.
const priorVersion=Number(process.env.SITES_LATEST_VERSION ?? 22)
if (!Number.isSafeInteger(priorVersion)||priorVersion<0||priorVersion>2147483646) throw Error('Invalid SITES_LATEST_VERSION')
const modules=['const previousSiteVersion='+priorVersion,library,'const engRoster='+readFileSync('agency/engineering.json','utf8'),...['meteo','chat','meeting-chat','agency-auth','agency17','staff','team','member-access','engineering','site-version','index'].map(name=>readFileSync('worker/'+name+'.js','utf8'))]
// The installed app and the browser always load the same release.
const hash=createHash('sha256').update(JSON.stringify(files)).update(modules.join('\n'))
for (const file of ['scripts/build.mjs','worker/office.json',...readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort().map(f=>'drizzle/'+f)])
 hash.update(file).update(readFileSync(file))
const release=hash.digest('hex').slice(0,16)
for(const [path,entry] of Object.entries(files)){
 if(entry[0]!=='text/html' && path!=='/sw.js')continue
 let html=Buffer.from(entry[1],'base64').toString('utf8').replaceAll('__RELEASE__',release)
 if(entry[0]==='text/html'){
  if(!html.includes('data-release='))html=html.replace('<html lang="vi"','<html lang="vi" data-release="'+release+'"')
  html=html.replace('<script src="/mobile.js">','<script src="/release.js"></script>\n<script src="/mobile.js">')
 }
 entry[1]=Buffer.from(html).toString('base64')
}
files['/visitor.html']=['text/html',Buffer.from(Buffer.from(files['/index.html'][1],'base64').toString().replace('<body>','<body data-visit="1">')).toString('base64')]
const worker='const release='+JSON.stringify(release)+';\nconst files='+JSON.stringify(files)+';\nconst config='+readFileSync('worker/office.json','utf8')+';\n'+modules.join(';\n')
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',worker)
cpSync('.openai','dist/.openai',{recursive:true})
cpSync('drizzle','dist/drizzle',{recursive:true})
