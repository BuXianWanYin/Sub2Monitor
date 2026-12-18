import { readFileSync, writeFileSync, existsSync } from "node:fs"
import { Resvg } from "@resvg/resvg-js"
const svg = readFileSync('assets/icon.svg','utf8')
function png(size,source=svg){return new Resvg(source,{fitTo:{mode:'width',value:size}}).render().asPng()}
writeFileSync('assets/icon.png',png(1024))
const sizes=[16,24,32,48,64,128,256]
const directory=Buffer.alloc(6+16*sizes.length)
directory.writeUInt16LE(1,2);directory.writeUInt16LE(sizes.length,4)
let offset=directory.length
const icons=sizes.map((size,i)=>{
 const pos=6+16*i,b=png(size)
 directory[pos]=directory[pos+1]=size%256
 directory.writeUInt16LE(1,pos+4);directory.writeUInt16LE(32,pos+6)
 directory.writeUInt32LE(b.length,pos+8);directory.writeUInt32LE(offset,pos+12)
 offset+=b.length;return b
})
writeFileSync('assets/icon.ico',Buffer.concat([directory,...icons]))
const ios='ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'
if(existsSync(ios))writeFileSync(ios,png(1024,svg.replace('rx="252"','rx="0"')))
for(const [d,size] of Object.entries({mdpi:48,hdpi:72,xhdpi:96,xxhdpi:144,xxxhdpi:192})){
 const dir='android/app/src/main/res/mipmap-'+d+'/'
 if(!existsSync(dir))continue
 for(const n of ['ic_launcher','ic_launcher_round'])writeFileSync(dir+n+'.png',png(size))
 const adapt=svg.replace('viewBox="0 0 1024 1024"','viewBox="-280 -280 1584 1584"').replace('<rect width="1024" height="1024" rx="252"','<rect x="-280" y="-280" width="1584" height="1584"')
 writeFileSync(dir+'ic_launcher_foreground.png',png(size*2.25,adapt))
}
const splashSvg='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#f0f4fc"/><g transform="translate(400,400) scale(0.21875)">'+svg.slice(svg.indexOf('<defs>'),svg.indexOf('</svg>'))+'</g></svg>'
const splash=png(1024,splashSvg)
for(const variant of ['','-1','-2']){
 const f='ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732'+variant+'.png'
 if(existsSync(f))writeFileSync(f,splash)
}
for(const variant of ['',...['port','land'].flatMap(x=>['mdpi','hdpi','xhdpi','xxhdpi','xxxhdpi'].map(d=>'-'+x+'-'+d))]){
 const f='android/app/src/main/res/drawable'+variant+'/splash.png'
 if(existsSync(f))writeFileSync(f,splash)
}
