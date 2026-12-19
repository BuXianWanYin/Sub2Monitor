// Render once at build time. The desktop compositor only has two local,
// static SVGs; neither artwork is part of the data/hover rendering path.
const repeat = (count, draw) => Array.from({length: count}, (_, i) => draw(i, i / (count - 1))).join('\n')
const n = value => +value.toFixed(2)
const svg = markup => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 510 108" preserveAspectRatio="none" fill="none">${markup}</svg>`

export const ice = svg(`
<defs>
  <linearGradient id="edge">
    <stop stop-color="white" stop-opacity=".05"/>
    <stop offset=".58" stop-color="#8878ed" stop-opacity=".2"/>
    <stop offset=".96" stop-color="#649ee8" stop-opacity=".44"/>
    <stop offset="1" stop-color="white" stop-opacity=".93"/>
  </linearGradient>
  <linearGradient id="fiber">
    <stop stop-color="#249ecf" stop-opacity=".07"/>
    <stop offset=".33" stop-color="#0baebc"/>
    <stop offset=".64" stop-color="#357fde"/>
    <stop offset=".82" stop-color="#9780ec"/>
    <stop offset="1" stop-color="#39bce3"/>
  </linearGradient>
</defs>
<g transform="rotate(58 360 62)" stroke="white" stroke-width=".8" opacity=".65">
  ${repeat(3, i => `<rect x="${262+i*51}" y="-153" width="112" height="395" rx="51" fill="url(#edge)"/>`)}
</g>
<g stroke="url(#fiber)">
  ${repeat(40, (i,t) => `<path d="M-3 ${n(107-12*t)} C112 ${n(46+64*t)} 186 ${n(154-92*t)} 274 ${n(88+14*t)} S444 ${n(15+117*t)} 535 ${n(46-69*t)}" opacity="${n(.55-.28*t)}" stroke-width="${i%6===0?.95:.54}"/>`)}
</g>
<g stroke="white" stroke-width=".76" opacity=".8">
  ${repeat(12, (i,t) => `<path d="M154 ${n(97+t*12)} C288 82 316 151 525 ${n(16+t*52)}"/>`)}
</g>`)

// Both axes sample the same two ridges so the mesh stays aligned.
function ridge(x,t) {
  const peak = (center,width) => Math.exp(-(((x-center)/width)**2))
  return n(94+14*t+Math.sin(x/41+2*t)*4-23*peak(156+62*t,48)-30*peak(473+88*t,50))
}
const row = t => repeat(65, i => `${i*8},${ridge(i*8,t)}`).replaceAll('\n',' ')
export const emerald = svg(`
<defs>
  <linearGradient id="height" x2="0" y2="1">
    <stop stop-color="#63ffde" stop-opacity=".45"/>
    <stop offset=".7" stop-color="#25e4bd"/>
    <stop offset="1" stop-color="#00a999" stop-opacity=".24"/>
  </linearGradient>
</defs>
<g stroke="#a0ffee" stroke-dasharray="1 5" opacity=".19" stroke-width=".8">
  ${repeat(12,i => `<path d="M${39+i*41} 4v79"/>`)}
</g>
<g stroke="url(#height)" stroke-width=".64">
  ${repeat(17,(i,t) => `<polyline points="${row(t)}" opacity="${n(.67-.45*t)}"/>`)}
</g>
<g stroke="#60f2dc" stroke-opacity=".26" stroke-width=".56">
  ${repeat(69,i => {
    const points = repeat(10, (j,t) => {
      const x = i*8-22+20*t
      return `${n(x)},${ridge(x,t)}`
    }).replaceAll('\n',' ')
    return `<polyline points="${points}"/>`
  })}
</g>
<polyline points="${row(0)}" stroke="#8affdc" stroke-width=".8" opacity=".7"/>
<g fill="#adffeb">${repeat(64,i=>`<circle cx="${i*8}" cy="${ridge(i*8,0)}" r="${i%7===0?1.42:.65}"/>`)}</g>`)
