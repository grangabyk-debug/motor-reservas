import{calendarIndex}from"../rates/rateMatrixModel.mjs"
import{prepareInitialRates,rateSetupDays}from"../rates/commercialCalendar.mjs"
import{setupStatus}from"../../core/setupRequirements.mjs"
export function initialSetupReady(data){const s=setupStatus(data);return s.hours&&s.taxes&&s.types&&s.rooms&&data?.days?.length===rateSetupDays}
export function setupRateSignature(data){return JSON.stringify([data.propertyId,data.days,data.rooms.filter(r=>r.activa===true),data.settings,data.rates,data.revisions])}
export function setupRatePlan(data,options){if(!initialSetupReady(data))throw Error("Guardá primero moneda, impuestos y habitaciones con tarifa base.");const rooms=data.rooms.filter(r=>r.activa===true),days=data.days;return prepareInitialRates({...options,rooms,days,index:calendarIndex(rooms,data.rates||[])})}
export function initialRateBatches(payload,limit=10000){const days=new Map();for(const row of payload){if(!days.has(row.stay_date))days.set(row.stay_date,[]);days.get(row.stay_date).push(row)}const result=[];let batch=[];for(const day of [...days.keys()].sort()){const rows=days.get(day);if(rows.length>limit)throw Error("Demasiadas habitaciones para una sola fecha. Contactá a soporte.");if(batch.length+rows.length>limit){result.push(batch);batch=[]}batch.push(...rows)}if(batch.length)result.push(batch);return result}
