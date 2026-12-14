import {ADDONS,BASE_FEATURES,BASE_TIERS,formatMoney,normalizeQuote} from "./planQuote.mjs"
export function commercialAnswer(input){
 const q=String(input||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()
 const human={text:"Para consultas particulares, migraciones o contratación, nuestro equipo puede asesorarte. Dejá una solicitud de contacto y coordinaremos la respuesta. No es atención humana en vivo.",human:true}
 if(/impulso hotelero|gerenciam|gestion hotelera|baja ocupacion|pocas reservas|aumentar reservas|mas reservas/.test(q))return {text:"Impulso Hotelero ofrece diagnóstico inicial, asesoría comercial y gerenciamiento remoto, con reuniones y seguimiento según alcance acordado. No garantiza ocupación. Podemos coordinar una conversación personalizada.",impulse:true,human:true}
 if(!q||/contrat|asesor|humano|persona|demo|migr|videollam|contact|hablar|soporte tecnico|reclamo/.test(q))return human
 const exact=ADDONS.filter(a=>{const name=a.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return q.includes(name)||q.includes(a.id.replaceAll("_"," "))})
 if(exact.length)return {text:exact.map(a=>a.name+": "+a.description+" Estado: "+a.status+". Precio orientativo: ARS "+formatMoney(a.monthly)+"/mes antes de impuestos. Activación a confirmar.").join("\n\n"),pricing:true}
 if(/prueba|gratis|gratuit/.test(q))return {text:"Podés solicitar una demo personalizada del PMS Base. Nuestro equipo te contactará para conversar sobre las condiciones. Enviar la solicitud no crea una cuenta ni realiza un cobro.",human:true}
 if(/precio|cuanto|costo|valor|abono|tarifa|habitacion/.test(q)){const m=q.match(/(\d{1,4})\s*(?:habitaciones|hab\b)/);const plan=m&&normalizeQuote(m[1]);return {text:plan?(plan.base===null?"Para más de 30 habitaciones preparamos una propuesta a medida.":"Para "+plan.rooms+" habitaciones, el Base cuesta ARS "+formatMoney(plan.base)+"/mes antes de impuestos."):"El plan Base tiene estos tramos mensuales orientativos (ARS, antes de impuestos): "+BASE_TIERS.map(([n,v])=>"hasta "+n+" hab. $"+formatMoney(v)).join(" · ")+". Más de 30, a medida.",pricing:true,human:!!plan?.custom}}
 if(/base|basico|inclu|pms|funcion|motor|planning|reserv|limpieza|finanza/.test(q))return {text:"El Base incluye "+BASE_FEATURES.map(([n])=>n.toLowerCase()).join(", ")+". El motor directo está incluido; los correos automáticos siguen pendientes de habilitación.",pricing:true}
 if(/modulo|adicional|extra/.test(q))return {text:"Hay "+ADDONS.length+" adicionales previstos, con precios orientativos y estados de desarrollo o validación. No se activan ni se cobran automáticamente. Explorá el catálogo por categorías.",pricing:true}
 return human
}
