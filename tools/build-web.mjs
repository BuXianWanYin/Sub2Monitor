import { build } from 'esbuild'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'

// This is a distinct, HTTPS-only target; keep the native app CSP untouched.
// No browser file is ever written to the Pages public asset directory.
const dir='dist-web'
await mkdir(dir,{recursive:true})
if((await readdir(dir)).some(f=>!['_worker.js','404.html'].includes(f)))throw Error('Unexpected file in dist-web; use a clean directory')
const app=await build({
 entryPoints:['src/ui/app.mjs'],bundle:true,write:false,format:'iife',charset:'utf8',
 target:['safari16','chrome108'],minify:true,define:{__PWA__:'true'},legalComments:'eof'
})
const sources={}
function put(path,mime,body){sources[path]=[mime,body]}
const html=(await readFile('src/ui/index.html','utf8'))
 .replace('<body>', '<body class="web">')
 .replace("connect-src 'none'","connect-src 'self' https:")
 .replace("form-action 'none'","form-action 'self'; manifest-src 'self'")
 .replace('</head>','<meta name="theme-color" content="#eef0f7"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="全站监控"><link rel="apple-touch-icon" href="/icon.png"><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"></head>')
if(!html.includes("manifest-src 'self'")||!html.includes('connect-src \'self\' https:'))throw Error('Web CSP mismatch')
put('/','text/html; charset=utf-8',html)
put('/theme.js','application/javascript; charset=utf-8',await readFile('src/ui/theme.js','utf8'))
put('/app.js','application/javascript; charset=utf-8',app.outputFiles[0].text)
for(const f of ['styles','board','layout','glass-select','widget-picker','stations','ocean','prism','surface','measure','error-options','interaction','billing-picker','manage','alerts-ux','ux','board-glass','dialog-glass'])put('/'+f+'.css','text/css; charset=utf-8', await readFile('src/ui/'+f+'.css','utf8'))
const icon=await readFile('assets/icon.svg','utf8')
const icons=[180,192,512].map(n=>{
 const src=n===180?'/icon.png':'/icon-'+n+'.png'
 put(src,'image/png',new Resvg(icon,{fitTo:{mode:'width',value:n}}).render().asPng().toString('base64'))
 return {src,type:'image/png',sizes:n+'x'+n}
})
put('/manifest.webmanifest','application/manifest+json',JSON.stringify({
 name:'Sub2Monitor · 全站监控',short_name:'全站监控',lang:'zh-CN',start_url:'/',scope:'/',display:'standalone',
 theme_color:'#eef0f7',background_color:'#eef0f7',icons
}))
const wrapper=[
 "import gate from './src/web/gate.mjs'",
 'const sources='+JSON.stringify(sources),
 'const files={fetch(req){',
 " const path=new URL(req.url).pathname",
 " const file=Object.hasOwn(sources,path==='/index.html'?'/':path)?sources[path==='/index.html'?'/':path]:null",
 " if(!file)return new Response('Not found',{status:404})",
 " const [type,data]=file",
 " const body=req.method==='HEAD'?null:type==='image/png'?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):data",
 " return new Response(body,{headers:{'Content-Type':type}})",
 '}}',
 'export default {fetch(request,env){return gate.fetch(request,{MONITOR_GATE:env.MONITOR_GATE,ASSETS:files})}}'
].join('\n')
await build({stdin:{contents:wrapper,resolveDir:process.cwd()},bundle:true,format:'esm',target:'es2022',charset:'utf8',outfile:dir+'/_worker.js'})
// In the absence of the worker the public asset layer serves only this error.
await writeFile(dir+'/404.html','<!doctype html><title>Unavailable</title>Unavailable')
console.log('Pages: server-only bundle + inert 404. No public client files.')
