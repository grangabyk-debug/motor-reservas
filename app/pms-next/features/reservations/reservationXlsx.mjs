// Minimal standards-based XLSX (stored ZIP entries, no formulas, no external dependencies).
const enc=new TextEncoder()
const xml=s=>String(s??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0})
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0}
const le=(len,fields)=>{const b=new Uint8Array(len),d=new DataView(b.buffer);for(const [offset,value,width] of fields)width===2?d.setUint16(offset,value,true):d.setUint32(offset,value,true);return b}
function zip(files){
 const chunks=[],central=[];let offset=0,centralSize=0
 for(const [name,body] of Object.entries(files)){
  const n=enc.encode(name),data=enc.encode(body),crc=crc32(data),size=data.length
  const local=le(30,[[0,0x04034b50,4],[4,20,2],[6,0x800,2],[12,33,2],[14,crc,4],[18,size,4],[22,size,4],[26,n.length,2]])
  chunks.push(local,n,data)
  const dir=le(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[14,33,2],[16,crc,4],[20,size,4],[24,size,4],[28,n.length,2],[42,offset,4]])
  central.push(dir,n);centralSize+=dir.length+n.length;offset+=local.length+n.length+data.length
 }
 const end=le(22,[[0,0x06054b50,4],[8,central.length/2,2],[10,central.length/2,2],[12,centralSize,4],[16,offset,4]])
 const result=new Uint8Array(offset+centralSize+end.length);let at=0
 for(const c of [...chunks,...central,end]){result.set(c,at);at+=c.length}
 return result
}
const col=i=>{let s="";for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
export function reservationXlsx(rows){
 if(rows.length>1048576||rows.some(r=>r.length>16384))throw Error("El archivo supera el límite de Excel.")
 const sheet=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>{const addr=col(j)+(i+1);return typeof value==="number"&&Number.isFinite(value)?'<c r="'+addr+'"><v>'+value+'</v></c>':'<c r="'+addr+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>'}).join("")+'</row>').join("")
 const base='http://schemas.openxmlformats.org/'
 return zip({
 "[Content_Types].xml":'<Types xmlns="'+base+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 "_rels/.rels":'<Relationships xmlns="'+base+'package/2006/relationships"><Relationship Id="rId1" Type="'+base+'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 "xl/workbook.xml":'<workbook xmlns="'+base+'spreadsheetml/2006/main" xmlns:r="'+base+'officeDocument/2006/relationships"><sheets><sheet name="Reservas" sheetId="1" r:id="rId1"/></sheets></workbook>',
 "xl/_rels/workbook.xml.rels":'<Relationships xmlns="'+base+'package/2006/relationships"><Relationship Id="rId1" Type="'+base+'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 "xl/worksheets/sheet1.xml":'<worksheet xmlns="'+base+'spreadsheetml/2006/main"><sheetData>'+sheet+'</sheetData></worksheet>'
 })
}
