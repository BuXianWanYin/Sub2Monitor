'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('sub2Widget',{
 listen:cb=>{if(typeof cb==='function')ipcRenderer.on('widget:frame',(_,data)=>cb(data))},
 act:action=>{if(['restore','settings','close','pin','size'].includes(action))ipcRenderer.send('widget:intent',action)}
})
