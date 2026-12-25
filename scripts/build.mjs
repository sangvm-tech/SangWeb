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
const modules=[library,'const engRoster='+readFileSync('agency/engineering.json','utf8'),...['meteo','chat','meeting-chat','agency-auth','agency17','staff','team','member-access','engineering','index'].map(name=>readFileSync('worker/'+name+'.js','utf8'))]
// The installed app and the browser always load the same release.
const release=createHash('sha256').update(JSON.stringify(files)).update(modules.join('\n')).digest('hex').slice(0,16)
for (const name of ['index.html','hub.html','sw.js']) files['/'+name][1]=Buffer.from(readFileSync('web/'+name,'utf8').replace('__RELEASE__',release)).toString('base64')
files['/visitor.html']=['text/html',Buffer.from(Buffer.from(files['/index.html'][1],'base64').toString().replace('<body>','<body data-visit="1">')).toString('base64')]
const worker='const release='+JSON.stringify(release)+';\nconst files='+JSON.stringify(files)+';\nconst config='+readFileSync('worker/office.json','utf8')+';\n'+modules.join(';\n')
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',worker)
cpSync('.openai','dist/.openai',{recursive:true})
cpSync('drizzle','dist/drizzle',{recursive:true})
