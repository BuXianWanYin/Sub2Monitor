'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('glass',{
 listen:cb=>ipcRenderer.on('glass:items',(_event,items)=>cb(items)),
 copy:serial=>Number.isSafeInteger(serial)?ipcRenderer.invoke('glass:copy',serial):Promise.resolve(false),
 act:key=>{if(['open','close','hold','release'].includes(key))ipcRenderer.send('glass:intent',key)}
})
