import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'
import './icons.mjs'
await mkdir('dist',{recursive:true})
await mkdir('artifacts',{recursive:true})
await build({entryPoints:['src/ui/app.mjs'],bundle:true,format:'iife',target:['safari16','chrome108'],charset:'utf8',outfile:'dist/app.js',minify:true,legalComments:'eof'})
for(const f of ['index.html','styles.css','notice.html','notice.js','notice.css'])await copyFile('src/ui/'+f,'dist/'+f)
await copyFile('assets/icon.png','dist/icon.png')
console.log('Sub2Monitor · dist/ built')
