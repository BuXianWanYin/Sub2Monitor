// Trend identity is separate from load, availability and error severity.
// Keep the original cool hues stable; amber and rose are retired.
export const trendColors = [
  ['#00b978','翡翠绿'],['#00afa0','薄荷青'],['#008ca8','湖水青'],['#1099ef','天际蓝'],
  ['#087dff','海洋蓝'],['#5265ec','鸢尾蓝'],['#804df0','蓝紫'],['#9843ff','紫罗兰'],
  ['#087650','松柏绿'],['#087a78','深青'],['#136280','深海青'],['#175fb1','钴蓝'],
  ['#34489e','靛蓝'],['#6045ae','桔梗紫'],['#9956bd','兰花紫'],['#536983','岩灰蓝']
]
const names = new Map(trendColors)
const legacy = new Map([['#ef8b20','#5265ec'],['#ee5776','#087a78'],['#087cff','#087dff']])
const priority = [0,4,7,2,13,8,3,15,1,12,14,9,5,10,6,11]
export function trendColor(value){
 const raw=typeof value==='string'?value.toLowerCase():''
 if(names.has(raw))return raw
 if(legacy.has(raw))return legacy.get(raw)
 // Preserve valid pre-existing cool custom colours without putting them in
 // the standard palette. Never inject a value that is not a six-digit hex.
 if(!/^#[0-9a-f]{6}$/.test(raw))return trendColors[4][0]
 const [r,g,b]=raw.match(/[0-9a-f]{2}/g).map(part=>parseInt(part,16))
 return r>=g&&r>b||g>r&&r>b&&r>g*.62?trendColors[5][0]:raw
}
export function nextColor(sites){
 const used=new Set(sites.map(s=>trendColor(s.color)))
 const index=priority.find(i=>!used.has(trendColors[i][0]))??priority[sites.length%priority.length]
 return trendColors[index][0]
}
export function colorName(c){return names.get(c)||'原有颜色'}
export function colorPicker(value){
 const active=trendColor(value)
 const options=names.has(active)?trendColors:[...trendColors,[active,colorName(active)]]
 return '<div class="trend-picker" style="--picked:'+active+'"><div class="trend-caption">'+
  '<span id="trend-label">趋势颜色</span><span class="grow"></span><span class="trend-value" aria-live="polite">'+colorName(active)+'</span>'+
  '<svg class="trend-sample" width="86" height="22" viewBox="0 0 86 22" aria-hidden="true">'+
  '<defs><linearGradient id="swatch-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".31"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>'+
  '<path id="swatch-curve" d="M2 16 C9 16 11 9 18 11 S27 17 35 10 S45 1 52 6 S59 16 67 12 S76 5 82 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'+
  '<path d="M2 16 C9 16 11 9 18 11 S27 17 35 10 S45 1 52 6 S59 16 67 12 S76 5 82 6 V22 H2Z" fill="url(#swatch-fade)"/>'+
  '<circle cx="82" cy="6" r="2.6" fill="white" stroke="currentColor" stroke-width="1.8"/></svg></div>'+
  '<div class="palette" role="group" aria-labelledby="trend-label">'+options.map(([c,label])=>
    '<button type="button" class="swatch" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(c===active)+'" data-act="color" data-color="'+c+'" style="--color:'+c+'"></button>'
  ).join('')+'</div></div>'
}
export function pickColor(button){
 const picker=button.closest('.trend-picker')
 const color=trendColor(button.dataset.color)
 picker.style.setProperty('--picked',color)
 picker.querySelector('.trend-value').textContent=colorName(color)
 for(const el of picker.querySelectorAll('.swatch'))el.setAttribute('aria-pressed',String(el===button))
 return color
}
