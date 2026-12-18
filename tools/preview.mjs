import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const files={'/':'text/html','/index.html':'text/html','/app.js':'text/javascript','/styles.css':'text/css','/icon.png':'image/png'}
createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 if(!Object.hasOwn(files,path)){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',files[path]+';charset=utf-8')
 res.setHeader('Cache-Control','no-store')
 res.end(await readFile('dist'+(path==='/'?'/index.html':path)))
}).listen(4188,'127.0.0.1',()=>console.log('Demo only · http://127.0.0.1:4188'))
