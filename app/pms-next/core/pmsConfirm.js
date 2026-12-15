"use client"
let showing=false
export function confirmPms(message,{title="Confirmar acción",accept="Confirmar",cancel="Cancelar",danger=false}={}){
 if(typeof document==="undefined"||showing)return Promise.resolve(false)
 showing=true
 return new Promise(resolve=>{
   const previous=document.activeElement,host=document.querySelector("[data-theme][data-pms-app]")||document.querySelector("[data-theme]")||document.body
   const dialog=document.createElement("dialog");dialog.className="hl-confirm-dialog";dialog.setAttribute("aria-labelledby","hl-confirm-title");dialog.setAttribute("aria-describedby","hl-confirm-description")
   const panel=document.createElement("div");panel.className="hl-confirm-content"
   const mark=document.createElement("span");mark.className="hl-confirm-mark";mark.textContent="HL"
   const heading=document.createElement("h2");heading.id="hl-confirm-title";heading.textContent=title
   const body=document.createElement("p");body.id="hl-confirm-description";body.textContent=String(message||"")
   const footer=document.createElement("footer");const no=document.createElement("button"),yes=document.createElement("button")
   no.type=yes.type="button";no.textContent=cancel;yes.textContent=accept;yes.dataset.primary="true";if(danger)yes.dataset.danger="true"
   footer.append(no,yes);panel.append(mark,heading,body,footer);dialog.append(panel);host.append(dialog)
   let settled=false
   const finish=value=>{if(settled)return;settled=true;showing=false;try{if(dialog.open)dialog.close()}finally{dialog.remove();if(previous?.isConnected)previous.focus?.({preventScroll:true});resolve(value)}}
   no.addEventListener("click",()=>finish(false));yes.addEventListener("click",()=>finish(true));dialog.addEventListener("cancel",e=>{e.preventDefault();finish(false)});dialog.addEventListener("close",()=>finish(false));dialog.addEventListener("click",e=>{if(e.target===dialog)finish(false)})
   try{dialog.showModal();no.focus()}catch{finish(false)}
 })
}
