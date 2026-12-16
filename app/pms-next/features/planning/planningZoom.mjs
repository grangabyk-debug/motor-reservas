export const ZOOM_MIN=28,ZOOM_MAX=80,ZOOM_DEFAULT=38,ZOOM_STEP=2
export function normalizeZoom(value){const n=Number(value);return Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,Number.isFinite(n)&&n>0?Math.round(n):ZOOM_DEFAULT))}
export function zoomStep(value,direction,steps=1){return normalizeZoom(normalizeZoom(value)+Math.sign(direction)*ZOOM_STEP*Math.max(1,Math.min(4,Math.trunc(steps)||1)))}
export function wheelPixels(delta,mode,viewport=600){return delta*(mode===1?16:mode===2?viewport:1)}
export function zoomScrollLeft(scrollLeft,offset,oldWidth,newWidth,maxScroll=Infinity){return Math.max(0,Math.min(Math.max(0,maxScroll),(scrollLeft+offset)*normalizeZoom(newWidth)/normalizeZoom(oldWidth)-offset))}
export function zoomPercent(value){return Math.round(normalizeZoom(value)/ZOOM_DEFAULT*100)}

export const PLANNING_DATE_WINDOWS=[4,7,14,21,28]
export function normalizePlanningWindow(value){const n=Number(value);return PLANNING_DATE_WINDOWS.includes(n)?n:14}
export function planningWindowStep(value,direction){return normalizePlanningWindow(value)*Math.sign(direction)}
