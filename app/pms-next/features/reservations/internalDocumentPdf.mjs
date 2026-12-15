const money=(n,c)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:c||"ARS",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n)||0)
const latin=value=>String(value??"").replace(/[–—]/g,"-").replace(/[^\x20-\xFF]/g,"?")
const escape=value=>latin(value).replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)")
const wrap=(value,max=72)=>{const words=latin(value).split(/\s+/),out=[];let line="";for(const word of words){const next=line?line+" "+word:word;if(line&&next.length>max){out.push(line);line=word}else line=next;while(line.length>max){out.push(line.slice(0,max));line=line.slice(max)}}if(line)out.push(line);return out.length?out:[""]}
export const internalXNumber=doc=>"X-"+String(doc?.number||0).padStart(6,"0")
export const internalXFilename=doc=>internalXNumber(doc)+".pdf"
export function internalXText(doc){
 const s=doc.snapshot||{},c=s.currency||"ARS"
 return [s.hotel||"Alojamiento","COMPROBANTE "+internalXNumber(doc),s.scope==="partial"?"Detalle de conceptos seleccionados - Documento no fiscal":"Estado de cuenta - Documento no fiscal","NO VÁLIDO COMO FACTURA","Reserva: "+s.reservation,"Huésped: "+s.guest,"Estadía: "+s.arrival+" al "+s.departure,"Emisión: "+String(doc.issued_at||"").slice(0,10),"",...((s.lines||[]).flatMap(r=>wrap((r.description||"Cargo")+" | "+(r.quantity||1)+" u. | "+money(r.total,c)))),"","Base sin IVA: "+money(s.subtotal,c),"IVA: "+money(s.tax,c),"TOTAL: "+money(s.total,c),...(s.scope==="partial"?["No incluye pagos ni saldo general de la reserva."]:["Pagos registrados: "+money(s.paid,c),"SALDO PENDIENTE: "+money(s.pending,c),...(Number(s.credit)>0?["Saldo a favor: "+money(s.credit,c)]:[])]),"","No acredita por sí solo un pago ni reemplaza un comprobante fiscal."]
}
export function internalXPdf(doc){
 const all=internalXText(doc).flatMap(line=>wrap(line,78)),pages=[]
 for(let i=0;i<all.length;i+=41)pages.push(all.slice(i,i+41))
 const objs=[null,"<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"],pageIds=[]
 for(let i=0;i<pages.length;i++){
   const id=objs.length,contentId=id+1;pageIds.push(id)
   const lines=pages[i];let stream="0.10 0.16 0.24 rg 42 758 511 45 re f\n1 0.81 0.44 rg BT /F2 16 Tf 55 775 Td (COMPROBANTE "+escape(internalXNumber(doc))+") Tj ET\n0.1 0.16 0.24 rg\nBT 48 730 Td 15 TL\n"
   stream+=lines.map((line,index)=>"/"+(index<4&&i===0||/^(TOTAL|SALDO PENDIENTE)/.test(line)?"F2":"F1")+" "+(index===0&&i===0?13:10)+" Tf ("+escape(line)+") Tj T*").join("\n")
   stream+="\nET\n0.35 0.40 0.46 rg BT /F1 9 Tf 48 45 Td (Documento no fiscal - "+(i+1)+"/"+pages.length+") Tj ET"
   objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+contentId+" 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream")
 }
 objs[2]="<< /Type /Pages /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] /Count "+pages.length+" >>"
 let out="%PDF-1.4\n%HL\n",offsets=[0];for(let i=1;i<objs.length;i++){offsets.push(out.length);out+=i+" 0 obj\n"+objs[i]+"\nendobj\n"}
 const xref=out.length;out+="xref\n0 "+objs.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+objs.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF"
 return Uint8Array.from(out,ch=>ch.charCodeAt(0)&255)
}
export function internalXAttachment(doc){const bytes=internalXPdf(doc);let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return{kind:"internal-x",name:internalXFilename(doc),size:bytes.length,type:"application/pdf",content:btoa(binary)}}
