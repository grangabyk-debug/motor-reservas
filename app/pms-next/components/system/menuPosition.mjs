export function menuPosition(anchor,width,height,viewportWidth,viewportHeight){
 const left=Math.max(8,Math.min(viewportWidth-width-8,anchor.right-width))
 const below=anchor.bottom+6,above=anchor.top-height-6
 const top=below+height<=viewportHeight-8?below:above>=8?above:Math.max(8,viewportHeight-height-8)
 return {left,top}
}
