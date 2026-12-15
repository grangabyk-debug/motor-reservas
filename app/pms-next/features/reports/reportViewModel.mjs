export const REPORT_VIEWS=Object.freeze([["performance","Rendimiento diario"],["categories","Rendimiento por categoría"],["channels","Canales de venta"],["incidents","No show y cancelaciones"]])
export function reportExportView(mode,report,currency){
 const common=[{key:"sold",label:"Noches vendidas"},{key:"revenue",label:"Alojamiento estimado "+currency},{key:"adr",label:"ADR "+currency}]
 const capacity=[{key:"available",label:"Noches disponibles"},{key:"occupancy",label:"Ocupación %"}]
 if(mode==="incidents"||!report)return null
 if(mode==="channels")return{title:"Canales de venta",rows:report.channels.map(r=>({...r,share:report.sold?r.sold/report.sold*100:0})),columns:[{key:"name",label:"Canal"},{key:"bookings",label:"Reservas"},{key:"share",label:"Participación %"},...common]}
 if(mode==="categories")return{title:"Rendimiento por categoría",rows:report.categories,columns:[{key:"name",label:"Categoría"},...capacity,...common,{key:"revpar",label:"RevPAR "+currency}]}
 return{title:"Rendimiento diario",rows:report.days,columns:[{key:"date",label:"Fecha"},...capacity,...common,{key:"revpar",label:"RevPAR "+currency}]}
}
