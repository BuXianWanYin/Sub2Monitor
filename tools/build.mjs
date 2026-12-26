import { build } from 'esbuild'
import { mkdir, copyFile, writeFile } from 'node:fs/promises'
import './icons.mjs'
import { ice, emerald } from './summary-art.mjs'
await mkdir('dist',{recursive:true})
await writeFile('dist/summary-ice.svg', ice)
await writeFile('dist/summary-emerald.svg', emerald)
await mkdir('artifacts',{recursive:true})
await build({entryPoints:['src/ui/app.mjs'],bundle:true,define:{__PWA__:'false'},format:'iife',target:['safari16','chrome108'],charset:'utf8',outfile:'dist/app.js',minify:true,legalComments:'eof'})
for(const f of ['index.html','styles.css','notice.html','notice.js','notice.css','board.css','layout.css','glass-select.css','widget-picker.css','stations.css','ocean.css','prism.css','surface.css','measure.css','error-options.css','interaction.css','billing-picker.css','manage.css','alerts-ux.css','ux.css','theme.js','board-glass.css','dialog-glass.css','widget.html','widget.js','widget.css'])await copyFile('src/ui/'+f,'dist/'+f)
await copyFile('assets/icon.png','dist/icon.png')
console.log('Sub2Monitor · dist/ built')
