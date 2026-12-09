const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
export function positionReservationPreview(rect,card,viewport,{gap=12,margin=12}={}){
  const {width:w,height:h}=card,{width:vw,height:vh}=viewport
  if(!w||!h||w>vw-2*margin||h>vh-2*margin)return null
  if(rect.right<=0||rect.left>=vw||rect.bottom<=0||rect.top>=vh)return null
  const a={left:clamp(rect.left,0,vw),right:clamp(rect.right,0,vw),top:clamp(rect.top,0,vh),bottom:clamp(rect.bottom,0,vh)}
  const x=clamp(a.left,margin,vw-w-margin),y=clamp(a.top+(a.bottom-a.top-h)/2,margin,vh-h-margin)
  const candidates={
    right:{left:a.right+gap,top:y,placement:"right"},
    left:{left:a.left-w-gap,top:y,placement:"left"},
    below:{left:x,top:a.bottom+gap,placement:"below"},
    above:{left:x,top:a.top-h-gap,placement:"above"}
  }
  const order=a.top<vh*.46?["right","left","below","above"]:["above","right","left","below"]
  for(const key of order){
    const p=candidates[key]
    if(p.left>=margin&&p.top>=margin&&p.left+w<=vw-margin&&p.top+h<=vh-margin)return p
  }
  // There is no safe position at this size. Suppress rather than cover the reservation.
  return null
}
