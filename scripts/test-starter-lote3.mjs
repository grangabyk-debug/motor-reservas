import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {calendarSummary,batchNights,quotaAt,previewBatch,changeDetails} from "../app/pms-next/features/rates/planBatch.mjs"
import {definition,standard,formData,makeEntries,editDefinition} from "../app/pms-next/features/reception/deskModel.mjs"
import {arrivalIds,cardData,prepareCards} from "../app/pms-next/features/reception/arrivalModel.mjs"
import {ruleValues,deliveryLabel,localTime,scheduleText} from "../app/pms-next/features/reports/subscriptions.mjs"
import {groupedSettings} from "../app/pms-next/features/settings/settingsDirectoryModel.mjs"
import {PUBLIC_SETTINGS_TABS,SETTINGS_TAB_ITEMS} from "../app/pms-next/core/publicLaunchMenu.mjs"

const today="2027-02-01",end="2027-02-03",intervals=[{start:today,end},{start:"2027-02-02",end}]
const plan={id:"a",name:"Flexible",valid_from:today,valid_to:end,price_mode:"percent",value:-10,desk_version:5,daily_quota:2,quota_calendar:{[end]:0}}
const request={plans:[plan],operation:"limit",value:"0",intervals,weekdays:[1,3],today}

test("En planes se cuentan una vez las noches superpuestas y se incluye la última fecha",()=>{
 assert.deepEqual(batchNights(intervals,[1,3],today),[today,end])
 for(const start of ["2027-01-31","2027-02-31","2027-02-04"])assert.throws(()=>batchNights([{start,end}],[1,2,3],today))
 assert.throws(()=>batchNights(intervals,[],today))
 assert.throws(()=>batchNights([{start:today,end:"2028-02-02"}],[1],today))
 assert.throws(()=>previewBatch({...request,plans:[plan,{...plan,id:"b",valid_to:today}]}),/vigencia/)
})
test("Un cupo de cero prevalece, heredar lo elimina y la vista previa lleva la versión original",()=>{
 const calendar={[today]:2,"2027-02-02":2,[end]:0}
 assert.equal(calendarSummary(Object.keys(calendar),calendar),"01/02/2027 al 02/02/2027 · 2 habitaciones / 03/02/2027 · Sin cupo")
 assert.equal(quotaAt(plan,end),0)
 assert.equal(quotaAt(plan,today),2)
 const preview=previewBatch(request)
 assert.deepEqual(preview.targets,[{id:"a",version:5}])
 assert.equal(preview.items[0].lines.length,1)
 assert.match(preview.items[0].lines[0].after,/Sin cupo/)
 assert.match(previewBatch({...request,operation:"inherit"}).items[0].lines[0].after,/2 habitaciones · habitual/)
 assert.deepEqual(plan.quota_calendar,{[end]:0})
 for(const value of ["","-1","0.7","10001"])assert.throws(()=>previewBatch({...request,value}))
 assert.throws(()=>previewBatch({...request,weekdays:[3]}),/ya tienen/)
})
test("Reabrir venta no modifica el cupo y ajustar porcentajes no convierte importes fijos",()=>{
 const closed={...plan,closed_dates:[end]}
 const open=previewBatch({...request,plans:[closed],operation:"open"})
 assert.match(open.items[0].lines[0].after,/Sin cupo/)
 const adjust={...request,operation:"percent",value:"-12.5",intervals:[]}
 assert.deepEqual(previewBatch(adjust).nights,[])
 assert.throws(()=>previewBatch({...adjust,plans:[{...plan,price_mode:"fixed"}]}))
 for(const value of [-100,500.01,2.005])assert.throws(()=>previewBatch({...adjust,value}))
 assert.deepEqual(changeDetails({quota:{[today]:[null,0]},opened:[end]}),["01/02/2027 · Habitual → Sin cupo","03/02/2027 · Venta reabierta"])
})
test("Recepción se encuentra por búsqueda y los campos quedan fuera de la impresión por defecto",()=>{
 assert.ok(PUBLIC_SETTINGS_TABS.includes("arrival-forms"))
 assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"impresion")[0].label,"Recepción")
 const choice={scope:"guest",kind:"choice",label:" Turno ",options:" Mañana \nTarde\n"}
 assert.deepEqual(definition(choice),{...choice,label:"Turno",options:["Mañana","Tarde"],printable:false})
 for(const options of ["A\na","A"," "])assert.throws(()=>definition({...choice,options}))
 assert.equal(formData(standard).custom_fields,false)
 assert.throws(()=>formData({...standard,signature:" "}))
})
test("Se conservan las respuestas sin editar y el borrado de un valor usa su versión",()=>{
 const fields=[{id:"a",kind:"text"},{id:"b",kind:"number"}],answers=[{field_id:"a",value:"Texto",revision:3}]
 assert.deepEqual(makeEntries(fields,answers,{}),[])
 assert.deepEqual(makeEntries(fields,answers,{a:"  ",b:"0"}),[{field_id:"a",value:"",revision:3},{field_id:"b",value:"0",revision:0}])
 assert.throws(()=>makeEntries(fields,answers,{b:"1.00001"}))
})
test("Una edición desactualizada no sobrescribe otra ficha o propiedad",async()=>{
 const filters=[]
 const query={from(){return this},update(){return this},eq(...data){filters.push(data);return this},select(){return this},maybeSingle(){return {data:null}}}
 await assert.rejects(editDefinition(query,"hl_arrival_forms","p",{id:"a",revision:3},{active:false}),/cambiaron/)
 assert.deepEqual(filters,[["property_id","p"],["id","a"],["revision",3]])
})
test("Las fichas separan reservas, omiten datos privados y respetan el permiso de impresión por campo",()=>{
 const r={id:7,guest_profile_id:"g",habitacion_id:1,habitaciones_ids:[1,2],dni_huesped:"dato",telefono_huesped:"dato",fecha_entrada:today,fecha_salida:end}
 const guests=[{reservation_id:7,role:"companion",full_name:"A",document_number:"dato"},{reservation_id:8,role:"companion",full_name:"B"}]
 const fields=["a","b","c","d"].map(id=>({id,label:id,printable:id!=="c",active:id!=="d",scope:id==="b"?"guest":"reservation"}))
 const answers=[{field_id:"a",reservation_id:8,value:"ajena"},{field_id:"b",guest_id:"g",value:"visible"},{field_id:"c",reservation_id:7,value:"interna"},{field_id:"d",reservation_id:7,value:"archivo"}]
 const result=form=>cardData(r,form,guests,fields,answers,[{id:1,nombre:"Doble"},{id:2,nombre:"Suite"}])
 assert.deepEqual(result(standard).custom,[])
 assert.equal(result(standard).room,"Doble, Suite")
 assert.equal(result(standard).document,"")
 assert.equal(result(standard).contact,"")
 assert.deepEqual(result(standard).occupants,[["A",""]])
 assert.deepEqual(result({...standard,custom_fields:true}).custom,[["b","visible"]])
 assert.deepEqual(result({...standard,companions:false}).occupants,[])
})
test("El lote de impresión se detiene si una llegada ya no está disponible",async()=>{
 const rows=[{id:"res-7"},{id:"res-9"}],selected=new Set(["res-7"])
 assert.deepEqual(arrivalIds(rows,selected),["7"])
 assert.deepEqual(arrivalIds([{id:14},{id:3}],new Set([3,14])),["14","3"])
 assert.throws(()=>arrivalIds(rows,new Set(["res-8"])))
 const calls=[],q={range:()=>({data:[]})}
 for(const method of ["from","select","eq","in","not","or","is","order"])q[method]=(...args)=>{calls.push([method,...args]);return q}
 await assert.rejects(prepareCards(q,"p",today,rows,selected,standard),/Cambió una llegada/)
 assert.deepEqual(calls.filter(c=>c[0]==="eq"),[["eq","property_id","p"],["eq","fecha_entrada",today]])
 assert.doesNotMatch(calls[1][1],/dni|telefono|email/)
})
test("La programación respeta hora local, frecuencia y rol, sin declarar entregas de correo",()=>{
 const draft={report:"arrivals",cadence:"weekly",weekday:"3",hour_local:"07:30",zone:"America/Argentina/Buenos_Aires",audience:"reception",destination:"inbox",address:"equipo@example.invalid"}
 const rule=ruleValues(draft)
 assert.equal(rule.address,"")
 assert.equal(scheduleText(rule),"Cada miércoles · 07:30")
 assert.match(localTime("2027-02-03T10:30:00Z",draft.zone),/07:30/)
 assert.equal(ruleValues({...draft,cadence:"monthly"}).weekday,1)
 assert.match(deliveryLabel(rule),/Disponible/)
 assert.match(deliveryLabel(ruleValues({...draft,destination:"email"})),/sin envío/)
 for(const patch of [{weekday:0},{zone:"SinZona"},{hour_local:"24:00"},{audience:"externo"},{destination:"email",address:""}])assert.throws(()=>ruleValues({...draft,...patch}))
})
test("Las tablas tienen RLS y los resúmenes se generan por propiedad, rol y período sin servicios externos",()=>{
 const dir="supabase/migrations/"
 const sql=readFileSync(dir+readdirSync(dir).find(p=>p.endsWith("_hl_starter_plan_fields_arrivals_reports.sql")),"utf8")
 for(const name of ["public.hl_plan_changes","public.hl_desk_fields","public.hl_desk_answers","public.hl_arrival_forms","public.hl_report_schedules","private.hl_report_runs"]){
  assert.ok(sql.includes("alter table "+name+" enable row level security"))
  assert.ok(sql.includes("revoke all on "+name+" from public,anon,authenticated"))
 }
 assert.match(sql,/p\.desk_version is distinct from/)
 assert.match(sql,/quota_calendar->>/)
 assert.match(sql,/private\.user_has_property_role\(pid,array\[r.audience\]\)/)
 assert.match(sql,/primary key\(property_id,schedule_id,scheduled_at\)/)
 assert.match(sql,/due>=s.configured_at/)
 assert.match(sql,/on conflict do nothing/)
 assert.doesNotMatch(sql,/cron\.schedule|net\.http|http_post|disable row level security/i)
})
