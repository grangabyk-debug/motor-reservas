// Coordinates in the viewport, independent of sticky/blurred parent stacking contexts.
export function tooltipPosition(anchor,tip,width,height){
 const gap=8;
 const left=Math.max(gap,Math.min(anchor.right-tip.width,width-tip.width-gap));
 const below=anchor.bottom+gap;
 const top=below+tip.height<=height-gap?below:Math.max(gap,anchor.top-tip.height-gap);
 return {left,top};
}
