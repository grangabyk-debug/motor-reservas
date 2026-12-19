import {prettyDay} from "../reception/deskModel.mjs"

// Draw locally with the browser's fonts so names outside Latin-1 also print correctly.
// No document data goes to a PDF service, analytics, or local storage.
const navy="#162b46",gray="#50657c",line="#d5dfeb",gold="#ffd173"
function renderPages(model){
 const canvas=document.createElement("canvas")
 canvas.width=1190;canvas.height=1684
 const ctx=canvas.getContext("2d",{alpha:false})
 ctx.scale(2,2)
 const pages=[]
 let y=0
 function rect(x,t,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,t,w,h)}
 function font(size,bold){ctx.font=(bold?"bold ":"")+size+"px Arial, sans-serif"}
 function write(x,t,str,size=10,bold=false,c=navy,max=515){font(size,bold);ctx.fillStyle=c;ctx.fillText(String(str),x,t,max)}
 function wrap(v,width){
  font(10,false)
  const lines=[]
  let text=""
  for(const ch of String(v??"—").replace(/\s+/g," ")){
   if(text&&ctx.measureText(text+ch).width>width-12){lines.push(text.trimEnd());text=""}
   text+=ch
  }
  lines.push(text)
  return lines
 }
 function start(){
  rect(0,0,595,842,"white");rect(0,0,595,82,navy);rect(0,82,595,3,gold)
  write(40,27,"HABITACIÓN LLENA    /    RECEPCIÓN",10,true,gold)
  write(40,59,"Copia de turno",23,true,"white")
  write(420,57,prettyDay(model.day),18,true,"white",135)
  write(40,108,model.hotel,13,true)
  write(40,126,"Emitida el "+model.stamp+" · "+model.zone+" · Los datos no se actualizan sin conexión.",10,false,gray)
  y=143
 }
 function finish(){
  rect(40,789,515,1,line)
  write(40,807,"Uso interno · Guardá la copia en un lugar seguro y eliminála al reemplazarla.",9,false,gray,420)
  write(492,807,"Pág. "+(pages.length+1),10,true)
  const data=atob(canvas.toDataURL("image/jpeg",.93).split(",")[1])
  pages.push(Uint8Array.from(data,c=>c.charCodeAt(0)))
 }
 function heading(s,continued){
  write(40,y+15,s.title+" · "+s.rows.length+(continued?" (continuación)":""),13,true)
  y+=23
  rect(40,y,515,21,"#e7edf5")
  let x=40
  s.cols.forEach((v,i)=>{write(x+6,y+14,v,9,true,navy,s.widths[i]-10);x+=s.widths[i]})
  y+=21
 }
 start()
 for(const s of model.sections){
  if(y>700){finish();start()}
  heading(s,false)
  if(!s.rows.length){write(46,y+15,"Sin registros.",10,false,gray);y+=24}
  for(const row of s.rows){
   const cells=row.map((v,i)=>wrap(v,s.widths[i]))
   let n=Math.max(...cells.map(c=>c.length)),offset=0
   while(n){
    if(y+Math.min(n,55)*12+10>780){finish();start();heading(s,true)}
    const take=Math.min(n,Math.floor((780-y-10)/12))
    let x=40
    cells.forEach((cell,i)=>{
     cell.slice(offset,offset+take).forEach((v,j)=>write(x+6,y+14+j*12,v,10,false,navy,s.widths[i]-10))
     x+=s.widths[i]
    })
    y+=10+take*12
    rect(40,y-1,515,.65,line)
    n-=take;offset+=take
   }
  }
  y+=13
 }
 finish()
 return pages
}

// One A4 page per rendered image. Byte offsets include the binary stream.
export function packPdf(images){
 if(!images.length)throw Error("El documento está vacío.")
 const chunks=[],offsets=[0],encoder=new TextEncoder()
 let bytes=0
 const add=x=>{const b=typeof x==="string"?encoder.encode(x):x;chunks.push(b);bytes+=b.byteLength}
 const obj=(id,s)=>{offsets[id]=bytes;add(id+" 0 obj\n"+s+"\n")}
 const end=()=>add("endobj\n")
 add("%PDF-1.4\n%âãÏÓ\n")
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");end()
 obj(2,"<< /Type /Pages /Count "+images.length+" /Kids ["+images.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");end()
 images.forEach((data,i)=>{
  const id=3+i*3
  obj(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /P "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");end()
  obj(id+1,"<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+data.byteLength+" >>\nstream")
  add(data);add("\nendstream\n");end()
  const commands="q 595 0 0 842 0 0 cm /P Do Q\n"
  obj(id+2,"<< /Length "+commands.length+" >>\nstream");add(commands);add("endstream\n");end()
 })
 const xref=bytes
 add("xref\n0 "+offsets.length+"\n0000000000 65535 f \n")
 for(const offset of offsets.slice(1))add(String(offset).padStart(10,"0")+" 00000 n \n")
 add("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n")
 return new Blob(chunks,{type:"application/pdf"})
}
export function downloadCopy(model){
 const url=URL.createObjectURL(packPdf(renderPages(model)))
 const a=document.createElement("a")
 a.href=url;a.download="recepcion-"+model.day+"-"+model.stamp.slice(-5).replace(/\D/g,"")+".pdf"
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),60000)
}
