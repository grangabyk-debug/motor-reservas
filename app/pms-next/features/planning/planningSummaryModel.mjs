const value=(v,fallback="—")=>String(v??"").trim()||fallback
function date(value){const text=String(value??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return"—";return text.split("-").reverse().join("/")}
export function planningSummary(item={}){
 const guests=Number(item.cantidad_huespedes);
 return {reference:"Reserva "+value(item.numero_reserva||item.id),guest:value(item.nombre_huesped,"Huésped"),arrival:date(item.fecha_entrada),departure:date(item.fecha_salida),source:value(item.canal_reserva),guests:Number.isInteger(guests)&&guests>0?String(guests):"—",phone:value(item.telefono_huesped),email:value(item.email_huesped),notes:value(item.notas,"Sin notas registradas")};
}
