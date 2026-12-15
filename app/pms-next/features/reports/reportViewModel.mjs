export const REPORT_VIEWS=Object.freeze([["performance","Rendimiento diario"],["categories","Rendimiento por categoría"],["channels","Canales de venta"],["incidents","No show y cancelaciones"]])
export function reportExportView(mode,report,currency){
 const common=[{key:"sold",label:"Noches vendidas"},{key:"revenue",label:"Alojamiento estimado "+currency},{key:"adr",label:"ADR "+currency}]
 const capacity=[{key:"available",label:"Noches disponibles"},{key:"occupancy",label:"Ocupación %"}]
 if(mode==="incidents"||!report)return null
 if(mode==="channels")return{title:"Canales de venta",rows:report.channels.map(r=>({...r,share:report.sold?r.sold/report.sold*100:0})),columns:[{key:"name",label:"Canal"},{key:"bookings",label:"Reservas"},{key:"share",label:"Participación %"},...common]}
 if(mode==="categories")return{title:"Rendimiento por categoría",rows:report.categories,columns:[{key:"name",label:"Categoría"},...capacity,...common,{key:"revpar",label:"RevPAR "+currency}]}
 return{title:"Rendimiento diario",rows:report.days,columns:[{key:"date",label:"Fecha"},...capacity,...common,{key:"revpar",label:"RevPAR "+currency}]}
}

const normal=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
export function projectReportTable(view,{query="",keys=null,sortKey="",direction="asc"}={}){
 if(!view)return null
 const available=new Map(view.columns.map(c=>[c.key,c])),id=view.columns[0]?.key,requested=Array.isArray(keys)?[...new Set([id,...keys])].filter(k=>available.has(k)):view.columns.map(c=>c.key)
 const visibleKeys=requested.length<2?view.columns.map(c=>c.key):requested
 const columns=visibleKeys.map(k=>available.get(k)),q=normal(query),rows=view.rows.filter(r=>!q||normal(r[id]).includes(q)).slice()
 if(visibleKeys.includes(sortKey))rows.sort((a,b)=>{const x=a[sortKey],y=b[sortKey];if(x==null)return y==null?0:1;if(y==null)return -1;const cmp=typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"es",{numeric:true});return direction==="desc"?-cmp:cmp})
 return {...view,columns,rows,sourceCount:view.rows.length}
}
