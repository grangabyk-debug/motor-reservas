import{normalizeZoom,ZOOM_DEFAULT}from"../planning/planningZoom.mjs"
export function rateDayWidth(viewport,roomWidth,span,zoom=ZOOM_DEFAULT){
 const visible=Math.min(15,Math.max(1,Number(span)||30)),available=Math.max(0,Number(viewport)-Number(roomWidth)-8)
 return Math.round(Math.max(30,Math.min(180,available/visible))*normalizeZoom(zoom)/ZOOM_DEFAULT)
}
