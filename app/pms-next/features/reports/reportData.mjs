// Load a complete report in stable primary-key order, instead of accepting the API row cap.
export async function fetchReportRows(queryFactory,pageSize=500){
 if(!Number.isSafeInteger(pageSize)||pageSize<1)throw Error("Tamaño de página inválido");
 const rows=[],seen=new Set();
 for(let offset=0;;offset+=pageSize){
  const result=await queryFactory().order("id",{ascending:true}).range(offset,offset+pageSize-1);
  if(result.error)throw result.error;
  const page=result.data||[];
  for(const row of page){if(row.id==null||seen.has(String(row.id)))throw Error("Los registros cambiaron mientras se calculaba el informe. Actualizalo.");seen.add(String(row.id));rows.push(row);}
  if(page.length<pageSize)return rows;
 }
}
export function reportCsvCell(value){
 let text=String(value??"");
 if(typeof value==="string"&&/^[\s\uFEFF]*[=+\-@]/.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
}
