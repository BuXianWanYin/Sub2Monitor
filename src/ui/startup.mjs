// Desktop only. An empty initial read is not confirmation that this is a
// first run. Retry reads, never writes, and never replace failures with [].
export async function startupRoster(list,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  for(const delay of [0,240,720,1500]){
    if(delay)await wait(delay)
    let rows
    try{
      rows=await list()
      if(!Array.isArray(rows))throw new TypeError('invalid roster')
    }catch(error){
      if(delay===1500)throw error
      continue
    }
    if(rows.length||delay===1500)return rows
  }
}

// Keep requests serialized in the service; a late IPC reply must not race a
// fresh window or overwrite an editor after a timeout.
export async function deadline(result,ms){
  let timer
  try{
    return await Promise.race([result,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('启动超时')),ms)
    })])
  }finally{
    clearTimeout(timer)
  }
}
