export const ZOOM_MIN=28,ZOOM_MAX=80,ZOOM_DEFAULT=38,ZOOM_STEP=2
export function normalizeZoom(value){const n=Number(value);return Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,Number.isFinite(n)&&n>0?Math.round(n*10)/10:ZOOM_DEFAULT))}
export function zoomStep(value,direction,steps=1){return normalizeZoom(normalizeZoom(value)+Math.sign(direction)*ZOOM_STEP*Math.max(1,Math.min(4,Math.trunc(steps)||1)))}
export function wheelPixels(delta,mode,viewport=600){return delta*(mode===1?16:mode===2?viewport:1)}
export function zoomScrollLeft(scrollLeft,offset,oldWidth,newWidth,maxScroll=Infinity){return Math.max(0,Math.min(Math.max(0,maxScroll),(scrollLeft+offset)*normalizeZoom(newWidth)/normalizeZoom(oldWidth)-offset))}
export function zoomPercent(value){return Math.round(normalizeZoom(value)/ZOOM_DEFAULT*100)}

// Use ten percentage points per gesture while keeping the original slider limits.
const stops=[ZOOM_MIN,...Array.from({length:13},(_,i)=>normalizeZoom(ZOOM_DEFAULT*(8+i)/10)),ZOOM_MAX]
export function nextPlanningZoom(value,direction){
 const zoom=normalizeZoom(value)
 if(direction>0)return stops.find(level=>level>zoom)??ZOOM_MAX
 if(direction<0)return stops.findLast(level=>level<zoom)??ZOOM_MIN
 return zoom
}

// A single wheel notch can arrive as only one line. Accumulate trackpad motion
// after responding to the first event, so a short gesture is never discarded.
export function planningWheelStep(previous,delta,mode,time){
 const direction=-Math.sign(delta)
 if(!direction)return {step:0,direction:0,time,distance:0}
 const start=!previous||previous.direction!==direction||time-previous.time>180
 const distance=(start?0:previous.distance)+Math.abs(delta)
 const fire=mode!==0||start||distance>=64
 return {step:fire?direction:0,direction,time,distance:fire?0:distance}
}

export function planningDayCount(period,zoom){
 if(period===52)return 52
 return Math.max(period,Math.ceil(period*ZOOM_DEFAULT/normalizeZoom(zoom)))
}
