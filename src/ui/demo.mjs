const seed=[
 {name:'青岚',color:'#00b978',users:765,available:146,rpm:3560,tpm:236800000,today:2751.63,total:85673.12,tokens:454100000,cpu:46,ram:67,sla:99.92,ttft:740,e429:11,e529:1},
 {name:'云汐',color:'#087dff',users:369,available:71,rpm:2217,tpm:128400000,today:1826.22,total:64392.35,tokens:212000000,cpu:81,ram:92,sla:99.68,ttft:1160,e429:5,e529:0},
 {name:'星野',color:'#9843ff',users:293,available:54,rpm:1210,tpm:64800000,today:245.09,total:5217,tokens:22790000,cpu:35,ram:74,sla:99.97,ttft:620,e429:3,e529:0}
]
export function demoData(){return seed.map(({name,color},i)=>({id:'demo'+i,name,color,url:'模拟站点',enabled:true,interval:10,per:20}))}
const wave=(i,t)=>Math.round(seed[i].users*(.98+.16*Math.sin(t/4+i*4)+.09*Math.sin(t/1.8+i*3)+.04*Math.cos(2.2*t+i)+.07*Math.cos(t/9+i)))
export function demoHistory(i){
 const end=Math.floor(Date.now()/10000)
 return Array.from({length:361},(_,k)=>({t:(end+k-360)*10000,v:wave(i,end+k-360)}))
}
export function demoFrame(i,minutes){
 const s=seed[i], t=Math.floor(Date.now()/10000)
 return {...s,at:t*10000,users:wave(i,t),minutes,e429:s.e429*minutes/5,e529:s.e529*minutes/5,issues:[],authFailed:false}
}
