// Coordinates in the viewport, independent of sticky/blurred parent stacking contexts.
export function tooltipPosition(anchor,tip,width,height){
 const gap=8;
 const left=Math.max(gap,Math.min(anchor.right-tip.width,width-tip.width-gap));
 const below=anchor.bottom+gap;
 const top=below+tip.height<=height-gap?below:Math.max(gap,anchor.top-tip.height-gap);
 return {left,top};
}

// Align a session action to the rail rather than floating diagonally away from its trigger.
export function sessionMenuPosition(anchor,menu,width,height,{compact=false,mobile=false,sidebarRight}={}){const gap=8,side=compact&&!mobile,right=Number.isFinite(sidebarRight)?sidebarRight:anchor.right;const left=side?right+gap:anchor.right-menu.width;const top=side?anchor.top+(anchor.height-menu.height)/2:anchor.top-menu.height-gap;return{left:Math.round(Math.max(gap,Math.min(left,width-menu.width-gap))),top:Math.round(Math.max(gap,Math.min(top,height-menu.height-gap)))}}
