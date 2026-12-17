import test from "node:test"
import assert from "node:assert/strict"
import{planningDayInventory}from"../app/pms-next/features/planning/planningInventoryModel.mjs"
import{reportExportView}from"../app/pms-next/features/reports/reportViewModel.mjs"
test("planning separates physical blocks from reserved occupancy without double counting",()=>{const rooms=[{id:1},{id:2},{id:3,estado:"mantenimiento"},{id:4},{id:5,activa:false}],items=[{id:1},{id:1,is_room_block:true},{id:2,is_room_block:true},{id:4,no_show:true}],result=planningDayInventory(rooms,items,"2026-12-15",(item,id)=>item.id===id);assert.deepEqual(result,{total:4,sold:1,blocked:2,free:1,occupancy:25})})
test("report exports the selected detail rather than silently switching to daily",()=>{const report={sold:10,days:[{date:"2026-12-15"}],categories:[{name:"Triple"}],channels:[{name:"Directa",sold:5}]};assert.equal(reportExportView("categories",report,"USD").rows[0].name,"Triple");assert.equal(reportExportView("performance",report,"ARS").rows[0].date,"2026-12-15");assert.equal(reportExportView("channels",report,"ARS").rows[0].share,50);assert.equal(reportExportView("incidents",report,"ARS"),null)})

import{planningSearchMatch,planningSearchProjection}from"../app/pms-next/features/planning/planningSearchModel.mjs"
test("planning search preserves nonmatches and normalizes guest names, room and reservation number",()=>{const items=[{id:1,numero_reserva:"HL-123",nombre_huesped:"María Pérez",habitacion_id:11},{id:2,nombre_huesped:"Juan",habitacion_id:22}],rooms=new Map([[11,{nombre:"101"}],[22,{nombre:"202"}]]);assert.equal(planningSearchProjection(items,rooms,"  "),items);const result=planningSearchProjection(items,rooms,"maria perez");assert.equal(result.length,2);assert.deepEqual(result.map(x=>x._planningSearchMatch),[true,false]);assert.equal(items[0]._planningSearchMatch,undefined);assert.equal(planningSearchMatch(items[0],"101","HL-123"),true);assert.deepEqual(planningSearchProjection(items,rooms,"202").map(x=>x._planningSearchMatch),[false,true]);assert.deepEqual(planningSearchProjection(items,rooms,"sin coincidencias").map(x=>x._planningSearchMatch),[false,false])})

import{expandedPlanningRooms,planningRoomsBetween}from"../app/pms-next/features/planning/planningInventoryModel.mjs"
test("collapsed room groups retain inventory but cannot be included in a visible drag range; search expands groups",()=>{const groups=[{key:"a",rooms:[{id:1}]},{key:"b",rooms:[{id:2},{id:3}]},{key:"c",rooms:[{id:4}]}],collapsed={b:true},shown=expandedPlanningRooms(groups,collapsed);assert.deepEqual(planningRoomsBetween(shown,1,4),["1","4"]);assert.deepEqual(planningRoomsBetween(shown,1,2),[]);assert.deepEqual(expandedPlanningRooms(groups,collapsed,true).map(r=>r.id),[1,2,3,4]);assert.equal(groups.flatMap(g=>g.rooms).length,4);assert.equal(expandedPlanningRooms([{key:"b",flat:true,rooms:[{id:2}]}],collapsed).length,1)})

import{planningRoomPanelState}from"../app/pms-next/features/planning/planningInventoryModel.mjs"
test("room panel refuses new reservation for unavailable and unloaded inventory",()=>{const day="2026-12-15",days=[day],room={id:1,estado:"sucia"};assert.equal(planningRoomPanelState(room,days,day,{free:1}).canReserve,true);for(const stock of [{sold:1},{blocked:1},{}])assert.equal(planningRoomPanelState(room,days,day,stock).canReserve,false);assert.equal(planningRoomPanelState(room,[],day,{free:1}).canReserve,false);assert.equal(planningRoomPanelState({...room,estado:"mantenimiento"},days,day,{free:1}).canReserve,false);assert.equal(planningRoomPanelState({...room,activa:false},days,day,{free:1}).canReserve,false)})

import{dashboardForecast}from"../app/pms-next/features/dashboard/dashboardForecastModel.mjs"
import{deskRows}from"../app/pms-next/features/dashboard/receptionView.mjs"
test("forecast counts assigned room nights once and respects early room departure, cancellation and inactive rooms",()=>{const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Doble"},{id:3,tipo:"Suite",activa:false}],rows=[{habitacion_id:1,habitaciones_ids:[1,2],fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18",estado:"confirmada",room_checkout_dates:{"2":"2026-12-16"}},{habitacion_id:1,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-16",estado:"confirmada"},{habitacion_id:2,fecha_entrada:"2026-12-16",fecha_salida:"2026-12-18",estado:"cancelada"},{habitacion_id:3,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-18",estado:"confirmada"}];const result=dashboardForecast(rooms,rows,"2026-12-15",3);assert.deepEqual(result.days.map(d=>d.reserved),[2,1,1]);assert.equal(result.nights,4);assert.equal(result.capacity,6);assert.equal(result.pct,67);assert.deepEqual(result.categories,["Doble"]);assert.equal(dashboardForecast([],rows,"2026-12-15",1).pct,null)})
test("continuing stays exclude same-day arrivals and require actual check-in today",()=>{const day="2026-12-15",inhouse=[{id:1,estado:"alojado",fecha_entrada:"2026-12-14",fecha_salida:"2026-12-16"},{id:2,estado:"alojado",fecha_entrada:day,fecha_salida:"2026-12-16"},{id:3,estado:"confirmada",fecha_entrada:"2026-12-14",fecha_salida:"2026-12-16"}];assert.deepEqual(deskRows({day,inhouse},"continuing",0).map(r=>r.id),[1]);assert.equal(deskRows({day,inhouse},"continuing",1).length,2)})

import{filterInspectionRooms,inspectionReception,selectedCleaningRooms}from"../app/pms-next/features/housekeeping/housekeepingInspectionModel.mjs"
test("housekeeping filters preserve reception distinctions and bulk scope",()=>{const today="2026-12-15",rooms=[{id:1,tipo:"Doble",estado:"sucia",task:{assigned_to:"a"},reservation:{estado:"confirmada",fecha_entrada:"2026-12-14",fecha_salida:"2026-12-17"}},{id:2,tipo:"Doble",estado:"mantenimiento",task:{assigned_to:"a"}},{id:3,tipo:"Triple",estado:"limpia",reservation:{estado:"alojado",fecha_entrada:"2026-12-14",fecha_salida:"2026-12-17"}},{id:4,tipo:"Triple",estado:"sucia",reservation:{estado:"confirmada",no_show:true,fecha_entrada:today,fecha_salida:"2026-12-17"}}];assert.equal(inspectionReception(rooms[0],today),"expected");assert.equal(inspectionReception(rooms[2],today),"staying");assert.equal(inspectionReception(rooms[3],today),"free");const visible=filterInspectionRooms(rooms,{category:"Doble",assignee:"a"},today);assert.deepEqual(selectedCleaningRooms(visible,new Set(["1","2","3"])).map(r=>r.id),[1]);assert.deepEqual(filterInspectionRooms(rooms,{reception:"staying"},today).map(r=>r.id),[3])})

import{projectReportTable}from"../app/pms-next/features/reports/reportViewModel.mjs"
test("report table projection preserves original amounts and shares, applies column order, filters and sort to export",()=>{const source={sold:10,channels:[{name:"Directa",sold:4,revenue:40},{name:"Agéncia",sold:6,revenue:90}]},base=reportExportView("channels",source,"ARS"),v=projectReportTable(base,{query:"agencia",keys:["name","revenue","share"],sortKey:"revenue",direction:"desc"});assert.deepEqual(v.columns.map(c=>c.key),["name","revenue","share"]);assert.equal(v.rows.length,1);assert.equal(v.rows[0].share,60);assert.equal(v.rows[0].revenue,90);assert.equal(v.sourceCount,2);assert.deepEqual(projectReportTable(base,{sortKey:"revenue",direction:"desc"}).rows.map(r=>r.name),["Agéncia","Directa"]);assert.equal(base.rows.length,2)})

import{planningSummary}from"../app/pms-next/features/planning/planningSummaryModel.mjs"
test("planning quick summary is read-only and never invents contact, amount or guest count",()=>{const item={id:88,numero_reserva:"HL-88",nombre_huesped:"Ana",fecha_entrada:"2026-12-16",fecha_salida:"2026-12-18",cantidad_huespedes:2,notas:"Llegada tarde",precio_total:100};const snapshot={...item};const view=planningSummary(item);assert.equal(view.reference,"Reserva HL-88");assert.equal(view.arrival,"16/12/2026");assert.equal(view.guests,"2");assert.equal(view.phone,"—");assert.equal(view.notes,"Llegada tarde");assert.equal(view.balance,undefined);assert.deepEqual(item,snapshot);assert.equal(planningSummary({fecha_entrada:"invalid",cantidad_huespedes:0}).arrival,"—");assert.equal(planningSummary().guests,"—")})

import{normalizePinnedSections,togglePinnedSection,pinnedSectionsKey}from"../app/pms-next/features/reservations/reservationPinnedSections.mjs"
test("planning shortcuts cap at three, preserve order and scope to user and property",()=>{assert.deepEqual(normalizePinnedSections(["folio","folio","bad","rooms","notes","guest"]),["folio","rooms","notes"]);assert.deepEqual(togglePinnedSection(["folio","rooms","notes"],"guest"),["folio","rooms","notes"]);assert.deepEqual(togglePinnedSection(["folio","rooms","notes"],"rooms"),["folio","notes"]);assert.deepEqual(togglePinnedSection(["folio"],"guest"),["folio","guest"]);assert.notEqual(pinnedSectionsKey("a","x"),pinnedSectionsKey("b","x"));assert.notEqual(pinnedSectionsKey("a","x"),pinnedSectionsKey("a","y"));assert.equal(pinnedSectionsKey(null,"x"),null);assert.deepEqual(normalizePinnedSections(null),[])})

import{quickBlockDecision}from"../app/pms-next/features/planning/planningQuickActionsModel.mjs"
test("quick actions reuse only a current, valid, available range",()=>{const range={roomIds:["1"],start:"2026-12-16",end:"2026-12-18"},request={range,reason:"Fuera de servicio"};assert.equal(quickBlockDecision(request,range),"open");assert.equal(quickBlockDecision(request,range,{blocked:true}),"conflict");assert.equal(quickBlockDecision(request,range,{busy:true}),"ignore");assert.equal(quickBlockDecision(request,{...range}),"ignore");assert.equal(quickBlockDecision(request,null),"ignore");const invalid={...range,roomIds:[]};assert.equal(quickBlockDecision({range:invalid},invalid),"ignore")})

import{assignmentPendingView,assignmentRoomCandidates}from"../app/pms-next/features/planning/planningUnassignedModel.mjs"
test("OTA assignments filter by date, category, capacity and current conflicts without counting checkout day",()=>{const item={key:"a",roomTypeId:"double",roomType:"Doble",arrival:"2026-12-16",departure:"2026-12-18",guests:2,reservationId:9,reservation:{habitacion_id:7}};assert.equal(assignmentPendingView([item],"2026-12-18").length,0);assert.equal(assignmentPendingView([item],"2026-12-17").length,1);assert.equal(assignmentPendingView([item],"2026-12-17",true).length,0);assert.equal(assignmentPendingView([item],"2026-12-16",true).length,1);const rooms=[1,2,3,4,5,6,7,8].map(id=>({id,nombre:String(id),room_type_id:id===2?"triple":"double",tipo:"Doble",capacidad:id===3?1:2,estado:id===4?"fuera_servicio":"limpia",activa:id!==8}));const occupied=[{id:9,is_room_block:true,habitacion_id:5,fecha_entrada:"2026-12-16",fecha_salida:"2026-12-17"},{id:10,habitacion_id:6,fecha_entrada:"2026-12-15",fecha_salida:"2026-12-16"}];assert.deepEqual(assignmentRoomCandidates(item,rooms,occupied).map(r=>r.id),[1,6])})

import{normalizePlanningPreferences,planningPreferencesKey}from"../app/pms-next/features/planning/planningPreferencesModel.mjs"
test("planning personal preferences preserve defaults and isolate users and properties",()=>{const settings=normalizePlanningPreferences({zoom:44,expanded:false,showAvailability:false,showFilters:true,unknown:"ignored"});assert.equal(settings.zoom,44);assert.equal(settings.expanded,false);assert.equal(settings.showAvailability,false);assert.equal(settings.showFilters,false);assert.equal(settings.unknown,undefined);assert.equal(normalizePlanningPreferences({zoom:999}).zoom,80);assert.equal(normalizePlanningPreferences(null).zoom,38);assert.notEqual(planningPreferencesKey("a","x"),planningPreferencesKey("b","x"));assert.notEqual(planningPreferencesKey("a","x"),planningPreferencesKey("a","y"));assert.equal(planningPreferencesKey(null,"x"),"")})

import{planningCleaningOptions,inspectionChecklistReady}from"../app/pms-next/features/planning/planningCleaningModel.mjs"
test("room panel cleaning transitions respect maintenance and inspection requirements",()=>{assert.deepEqual(planningCleaningOptions({estado:"mantenimiento"}),[]);assert.deepEqual(planningCleaningOptions({activa:false,estado:"sucia"}),[]);assert.deepEqual(planningCleaningOptions({estado:"sucia"}).map(([key])=>key),["limpieza","limpia"]);assert.deepEqual(planningCleaningOptions({estado:"limpia"}).map(([key])=>key),["sucia","inspeccionada"]);assert.equal(inspectionChecklistReady(null,[]),false);assert.equal(inspectionChecklistReady([{id:"a",required:true},{id:"b",required:false}],[]),false);assert.equal(inspectionChecklistReady([{id:"a",required:true},{id:"b",required:false}],["a"]),true)})

import{planningShortcut}from"../app/pms-next/features/planning/planningShortcutModel.mjs"
test("optional keyboard shortcuts work across Planning and never run during editing or busy workflows",()=>{const event={key:"F",altKey:true,shiftKey:true},context={enabled:true};assert.equal(planningShortcut(event,context),"f");assert.equal(planningShortcut(event,{...context,insideToolbar:false}),"f");for(const override of [{enabled:false},{busy:true},{editable:true}])assert.equal(planningShortcut(event,{...context,...override}),null);for(const override of [{repeat:true},{isComposing:true},{ctrlKey:true},{shiftKey:false},{key:"x"},{defaultPrevented:true}])assert.equal(planningShortcut({...event,...override},context),null);assert.equal(normalizePlanningPreferences({keyboardShortcuts:true}).keyboardShortcuts,true);assert.equal(normalizePlanningPreferences(null).keyboardShortcuts,false)})

import{suggestRoomsForGuests}from"../app/pms-next/features/planning/reservationCategoryModel.mjs"
test("suggested direct rooms require sufficient capacity, rates and availability, with no duplicates",()=>{const rooms=[{id:1,nombre:"101",capacidad:2,precio:30,available:true},{id:2,nombre:"102",capacidad:3,precio:50,available:true},{id:3,nombre:"103",capacidad:5,precio:20,available:false},{id:4,nombre:"104",capacidad:5,precio:10,available:true,calendarRateMissing:true},{id:5,nombre:"105",capacidad:6,precio:1,available:true,commercialRestriction:"stop_sell"}];assert.deepEqual(suggestRoomsForGuests(rooms,[],4),["2","1"]);assert.deepEqual(suggestRoomsForGuests(rooms,["1"],4),["2"]);assert.deepEqual(suggestRoomsForGuests(rooms,[],6),[]);assert.deepEqual(suggestRoomsForGuests(rooms,["3"],4),[]);assert.deepEqual(suggestRoomsForGuests(rooms,["1"],2),[])})

import{readFileSync}from"node:fs"
test("planning settings wrap whole tabs instead of breaking words and respect the module budget",()=>{const read=name=>readFileSync(new URL("../app/pms-next/features/planning/"+name,import.meta.url),"utf8");const styles=read("planningSettings.module.css");const main=read("planning.module.css");const pieces=read("PlanningPieces.jsx");assert.match(styles,/flex-wrap:wrap/);assert.match(styles,/min-width:max-content/);assert.match(styles,/white-space:nowrap/);assert.match(styles,/overflow-wrap:normal/);assert.match(main,/width:390px/);assert.match(main,/max-width:calc\(100vw - 20px\)/);assert.match(pieces,/className=\{settingsStyles\.settingsTabs\}/);assert.ok(Buffer.byteLength(main)<=26200);assert.ok(Buffer.byteLength(styles)<=26200)})

import{buildReceptionDay,deskDateOffset}from"../app/pms-next/features/dashboard/receptionDayModel.mjs"
test("reception selects a date, counts creation and cancellation separately, and detects physical assignment conflict",()=>{const day="2026-12-16",r={fecha_entrada:day,fecha_salida:"2026-12-18",estado:"confirmada",habitacion_id:1};const rows=[{...r,id:1,created_at:day},{...r,id:2},{...r,id:3,estado:"cancelada",cancelled_at:day},{...r,id:4,habitacion_id:2,room_checkout_dates:{"2":day}},{...r,id:5,habitacion_id:3,estado:"fusionada"}];const v=buildReceptionDay(rows,[{id:1},{id:2},{id:3,estado:"mantenimiento"},{id:4,activa:false}],[{habitacion_id:2,fecha_desde:day,fecha_hasta:"2026-12-17"}],day,x=>x);assert.deepEqual(v.overbookings.map(r=>r.id),[1,2]);assert.deepEqual(v.bookings.map(r=>r.id),[1]);assert.deepEqual(v.cancellations.map(r=>r.id),[3]);assert.deepEqual(v.inventory,{total:3,reserved:1,offline:1,blocked:1,free:0,pct:33});assert.equal(deskDateOffset(day,"2027-01-01"),16);assert.equal(deskDateOffset(day,"2026-02-30"),null);assert.equal(deskRows(v,"cancellations",0).length,1)})

import{receptionGroups}from"../app/pms-next/features/dashboard/receptionDayModel.mjs"
test("reception grouping preserves rows and sorts within groups without duplicate rooms",()=>{const rows=[{id:1,nombre_huesped:"Z",rooms:[{tipo:"Doble"},{tipo:"Doble"}]},{id:2,nombre_huesped:"A",rooms:[{tipo:"Doble"}]},{id:3,rooms:[]}];const g=receptionGroups(rows,"category","guest");assert.deepEqual(g.map(x=>x.name),["Doble","Sin habitación asignada"]);assert.deepEqual(g[0].rows.map(r=>r.id),[2,1]);assert.equal(g.flatMap(x=>x.rows).length,3)})
test("forecast physical availability does not double subtract block and sold room",()=>{const rooms=[{id:1,tipo:"Doble"},{id:2,tipo:"Doble",estado:"mantenimiento"},{id:3,tipo:"Doble"}],r={habitacion_id:1,estado:"confirmada",fecha_entrada:"2026-12-16",fecha_salida:"2026-12-18"};const v=dashboardForecast(rooms,[r],"2026-12-16",2,[{habitacion_id:1,fecha_desde:"2026-12-16",fecha_hasta:"2026-12-17"}]);assert.equal(v.days[0].reserved,1);assert.equal(v.days[0].free,1);assert.equal(v.days[0].categories[0].free,1)})

import{roomArrivalState,roomSelection}from"../app/pms-next/features/reservations/reservationRoomArrivalModel.mjs"
test("partial arrival uses explicit active room check-in and rejects future, historical and released rooms",()=>{const day="2026-12-16",item={estado:"alojado",habitaciones_ids:[1,2,3,4,5],fecha_entrada:day,fecha_salida:"2026-12-20",room_checkout_dates:{"5":day},habitaciones_detalle:[{habitacion_id:1,checked_in_at:day},{habitacion_id:2},{habitacion_id:3,fecha_entrada:"2026-12-18"},{habitacion_id:4,segment_role:"previous_room"}]};const s=roomArrivalState(item,day);assert.deepEqual(s.pending,["2","3"]);assert.deepEqual(s.eligible,["2"]);assert.equal(s.partial,true);assert.deepEqual(roomSelection(s,[2]),[2]);assert.deepEqual(roomSelection(s,[2,3]),[]);assert.deepEqual(roomSelection(s,[]),[]);assert.equal(roomArrivalState({...item,habitaciones_detalle:[]} ,day).partial,false)})

test("reception shows staggered arrivals and departures on the actual room movement date",()=>{const day="2026-12-16",r={id:20,estado:"alojado",habitaciones_ids:[1,2,3],fecha_entrada:"2026-12-14",fecha_salida:"2026-12-20",habitaciones_detalle:[{habitacion_id:1,fecha_entrada:"2026-12-14",fecha_salida:"2026-12-20",checked_in_at:"2026-12-14"},{habitacion_id:2,fecha_entrada:day,fecha_salida:"2026-12-20"},{habitacion_id:3,fecha_entrada:"2026-12-14",fecha_salida:"2026-12-20",checked_in_at:"2026-12-14"}],room_checkout_dates:{"3":day}};const v=buildReceptionDay([r],[{id:1},{id:2},{id:3}],[],day,x=>x);assert.deepEqual(v.arrivals[0].receptionMovement,{ids:["2"],total:1,pending:1});assert.deepEqual(v.departures[0].receptionMovement,{ids:["3"],total:1,pending:0});assert.equal(deskRows(v,"arrivals",0,"",true).length,1);assert.equal(deskRows(v,"departures",0,"",true).length,0);assert.deepEqual(buildReceptionDay([r],[],[],"2026-12-20",x=>x).departures[0].receptionMovement.ids,["1","2"])})

test("reception search includes permitted reservation tags separately from guest tags",()=>{const ops={bookings:[{id:1,nombre_huesped:"Ana",reservationTags:[{label:"Empresa"}],guestTags:["VIP"]},{id:2,nombre_huesped:"Luis",guestTags:["Recurrente"]}]};assert.deepEqual(deskRows(ops,"bookings",0,"empresa").map(r=>r.id),[1]);assert.deepEqual(deskRows(ops,"bookings",0,"recurrente").map(r=>r.id),[2])})

import{needsArrivalConfirmation,arrivalStatusAllowsCheckin}from"../app/pms-next/features/reservations/reservationRoomArrivalModel.mjs"
test("check-in controls require separate confirmation of tentative and pending reservations",()=>{for(const estado of ["tentativa","pendiente"]){assert.equal(needsArrivalConfirmation({estado}),true);assert.equal(arrivalStatusAllowsCheckin({estado}),false)}for(const estado of ["confirmada","alojado"]){assert.equal(arrivalStatusAllowsCheckin({estado}),true);assert.equal(arrivalStatusAllowsCheckin({estado,no_show:true}),false)}assert.equal(arrivalStatusAllowsCheckin({estado:"finalizada"}),false)})

import{deskTabSummary,deskRoomAlerts}from"../app/pms-next/features/dashboard/receptionView.mjs"
test("today reception retains an accommodated guest due to leave until checkout without counting another reserved night",()=>{const day="2026-12-16",rows=[{id:1,estado:"alojado",habitacion_id:1,fecha_entrada:"2026-12-15",fecha_salida:day},{id:2,estado:"confirmada",habitacion_id:2,fecha_entrada:day,fecha_salida:"2026-12-17"},{id:3,estado:"finalizada",habitacion_id:3,fecha_entrada:"2026-12-15",fecha_salida:day}];const v=buildReceptionDay(rows,[{id:1},{id:2},{id:3}],[],day,x=>x,day);assert.deepEqual(deskRows(v,"inhouse",0).map(r=>r.id),[1]);assert.equal(v.inventory.reserved,1);assert.deepEqual(deskTabSummary(v,"departures",0),{total:2,pending:1});assert.deepEqual(deskTabSummary(v,"arrivals",0),{total:1,pending:1});assert.equal(deskTabSummary(v,"arrivals",1).pending,null)})
test("room readiness warnings follow the specific movement not other rooms of the group",()=>{const item={rooms:[{id:1,estado:"sucia"},{id:2,estado:"limpia"},{id:3,estado:"fuera_servicio"}],receptionMovement:{ids:["2"]}};assert.deepEqual(deskRoomAlerts(item),{dirty:false,maintenance:false});assert.deepEqual(deskRoomAlerts({...item,receptionMovement:{ids:["1","3"]}}),{dirty:true,maintenance:true})})

import{filterCashMovements,groupCashRows,sortCashRows,cashMovementTotals}from"../app/pms-next/features/finance/financePresentationModel.mjs"
test("cash ledger groups and sorts filtered rows without mixing currencies or mutating source",()=>{const rows=[{key:"a",currency:"ARS",amount:100,direction:"in",method:"cash",reservation_id:1},{key:"b",currency:"USD",amount:5,direction:"out",method:"cash"},{key:"c",currency:"ARS",amount:20,direction:"in",method:"card"}],res=new Map([[1,{numero_reserva:"HL-1",nombre_huesped:"Ana"}]]);assert.deepEqual(filterCashMovements(rows,{method:"cash"},res).map(x=>x.key),["a","b"]);assert.deepEqual(sortCashRows(rows,"amount",true).map(x=>x.key),["b","c","a"]);assert.deepEqual(groupCashRows(rows,"currency").map(g=>[g.label,g.rows.length]),[["ARS",2],["USD",1]]);assert.deepEqual(cashMovementTotals(rows),[{currency:"ARS",income:120,expense:0},{currency:"USD",income:0,expense:5}]);assert.deepEqual(rows.map(x=>x.key),["a","b","c"])})

import{cashSessionDifference,filterCashSessions}from"../app/pms-next/features/finance/financePresentationModel.mjs"
test("cash history distinguishes overages and shortages in each currency, never nets them or invents missing closing data",()=>{const rows=[{id:"a",opened_by:"u",closing_amount:110,expected_amount:100,closing_amount_usd:4,expected_amount_usd:5},{id:"b",opened_by:"v",closing_amount:100,expected_amount:100,closing_amount_usd:0,expected_amount_usd:0},{id:"c",opened_by:"u",closing_amount:null,expected_amount:0,closing_amount_usd:0,expected_amount_usd:0}];assert.deepEqual(cashSessionDifference(rows[0]),{ARS:10,USD:-1});assert.equal(cashSessionDifference(rows[2]),null);assert.deepEqual(filterCashSessions(rows,{difference:"surplus"}).map(x=>x.id),["a"]);assert.deepEqual(filterCashSessions(rows,{difference:"shortage"}).map(x=>x.id),["a"]);assert.deepEqual(filterCashSessions(rows,{difference:"balanced"}).map(x=>x.id),["b"]);assert.deepEqual(filterCashSessions(rows,{user:"u",query:"c"}).map(x=>x.id),["c"])})

import{resolveOpenCashSession}from"../app/pms-next/features/finance/financePresentationModel.mjs"
test("cash session routing never infers latest drawer or accepts another property's shift",()=>{const a={id:"a",property_id:"p",status:"open"},b={id:"b",property_id:"p",status:"open"};assert.equal(resolveOpenCashSession([],"p"),null);assert.equal(resolveOpenCashSession([a],"p"),a);assert.throws(()=>resolveOpenCashSession([a,b],"p"),/varias cajas/);assert.equal(resolveOpenCashSession([a,b],"p","b"),b);assert.throws(()=>resolveOpenCashSession([{...a,status:"closed"}],"p","a"),/no está abierta/);assert.throws(()=>resolveOpenCashSession([{...b,property_id:"other"}],"p","b"),/propiedad/)})

test("drawer history preserves old default sessions and isolates another drawer",()=>{const rows=[{id:"old",drawer_id:null},{id:"a",drawer_id:"main"},{id:"b",drawer_id:"restaurant"}];assert.deepEqual(filterCashSessions(rows,{drawer:"main",defaultDrawerId:"main"}).map(r=>r.id),["old","a"]);assert.deepEqual(filterCashSessions(rows,{drawer:"restaurant",defaultDrawerId:"main"}).map(r=>r.id),["b"])})

import{physicalDrawerRows,physicalDrawerTotals}from"../app/pms-next/features/finance/financePresentationModel.mjs"
test("physical drawer receipt and refund are counted once, other drawers and noncash excluded",()=>{const session={id:"a",opening_amount:100,opening_amount_usd:20},rows=[{session_id:"a",method:"Efectivo",currency:"ARS",movement_type:"income",amount:500,reference:"pago:1"},{session_id:"a",method:"Efectivo",currency:"ARS",movement_type:"refund",amount:80,reference:"pago-reversion:1:80"},{session_id:"a",method:"cash",currency:"USD",movement_type:"expense",amount:5},{session_id:"b",method:"Efectivo",currency:"ARS",movement_type:"income",amount:999},{session_id:"a",method:"Transferencia",currency:"ARS",movement_type:"income",amount:900}];assert.equal(physicalDrawerRows(session,rows).length,3);assert.deepEqual(physicalDrawerTotals(session,rows),{income:{ARS:500,USD:0},expense:{ARS:80,USD:5},expected:{ARS:520,USD:15}})})

import{dailyRoomMovement,filterCoordinationRooms,defaultFilters,conditionOptions}from"../app/pms-next/features/housekeeping/housekeepingCoordinationModel.mjs"
test("housekeeping shows turnover without confusing a pending arrival with physical occupancy",()=>{const day="2026-12-16",rows=[{id:1,habitacion_id:4,estado:"alojado",fecha_entrada:"2026-12-15",fecha_salida:day},{id:2,habitacion_id:4,estado:"confirmada",fecha_entrada:day,fecha_salida:"2026-12-17"}];assert.equal(dailyRoomMovement(4,rows,day).reception,"turnover");assert.equal(dailyRoomMovement(4,rows,day).occupied,true);assert.equal(dailyRoomMovement(4,[rows[1]],day).occupied,false);assert.deepEqual(conditionOptions({estado:"mantenimiento"}),[]);assert.equal(conditionOptions({estado:"limpia"},false).includes("inspeccionada"),false);assert.equal(filterCoordinationRooms([{id:4,estado:"sucia",movement:{occupied:false}}],{...defaultFilters,dnd:"yes"},{4:{do_not_disturb:true}}).length,1)})

test("single dashboard retains daily operations, permission gates and optional trends",()=>{
 const source=file=>readFileSync(new URL("../app/pms-next/features/dashboard/"+file,import.meta.url),"utf8")
 const panel=source("DashboardWorkspace.jsx"),desk=source("ReceptionDesk.jsx"),pulse=source("DashboardOperationsPulse.jsx")
 for(const component of ["ReceptionDesk","DashboardForecast","DashboardOperationsPulse","PlanningReservationSheet","ReceptionCounters"])assert.equal(panel.split("<"+component+" ").length,2,component)
 assert.doesNotMatch(panel,/hl-dash-greeting|DEFAULT_WIDGETS|Restablecer orden|hl-frontoffice-kpi|quickGrid/)
 assert.match(panel,/can\("reservations"\)&&data.hasData&&<details/)
 assert.match(panel,/can\("planning"\)&&<DashboardForecast/)
 assert.match(panel,/sidePanel=\{priorities\} counters=\{counters\}/)
 assert.match(desk,/<aside [^>]*className=\{s.inventory\}[^>]*>[\s\S]*\{sidePanel\}\s*<\/aside>/)
 assert.match(desk,/className=\{s.activityHead\}[\s\S]*?placeholder="Buscar reserva"\/>\s*\{counters\}\s*<details className=\{s.settings\}/)
 assert.doesNotMatch(desk,/<\/footer>[\s\S]*\{counters\}/)
 assert.match(panel,/can\("dailycontrol"\)&&<ReceptionCounters/)
 assert.match(panel,/className=\{styles.fallback\}>\{identity\}\{counters\}/)
 assert.doesNotMatch(desk,/todayPanel/)
 assert.match(pulse,/popoverTarget=\{id\}/)
 assert.match(pulse,/hl:starter-ai/)
 assert.match(panel,/can\("channelmanager"\)&&<HealthCenterPanel/)
 assert.match(pulse,/can\("finance"\)&&<button/)
 assert.match(pulse,/can\("housekeeping"\)&&<button/)
 assert.match(pulse,/collectedByCurrency\.map/)
})

import {priorityPopoverPosition as placePriority,receptionPriorities} from "../app/pms-next/features/dashboard/receptionView.mjs"
test("today's balance notice keeps every unpaid departure, excludes paid stays and stays on today",()=>{
 const departures=[0,120,40,55,10.70,0.5].map((balance,id)=>({id,balance,moneda:id===2?"USD":"ARS"}))
 const data={hasData:true,operationsByOffset:{0:{arrivals:[],departures},1:{departures:[{id:9,balance:155}]}}}
 const list=()=>receptionPriorities(data,[],["reservations"])
 const [group]=list()
 assert.equal(group.title,"Salidas con saldo")
 assert.equal(group.count,5)
 assert.deepEqual(group.rows.map(row=>row.id),[1,2,3,4,5])
 assert.equal(group.rows[1].moneda,"USD")
 assert.deepEqual(receptionPriorities(data,[],["finance"]),[])
 departures.splice(1,4)
 assert.equal(list()[0].title,"Salida con saldo")
 departures[1].balance=0
 assert.deepEqual(list(),[])
})
test("today's sidebar groups permitted alerts by urgency, keeps maintenance distinct and excludes cancelled channel rows",()=>{
 const arrivals=[{id:1,roomNames:["1"],roomDirty:true,roomMaintenance:true},{id:2,roomDirty:true,roomNames:["2"]},{id:3,roomNames:[]}]
 const data={hasData:true,operationsByOffset:{0:{arrivals,departures:[]}},metrics:{urgent:4},maintenanceUnavailable:true}
 const channels=[{id:1,assignment_status:"overbooked"},{id:2,assignment_status:"partial",conflict_state:"mapping_required"},{id:3,assignment_status:"overbooked",last_revision_status:"cancelled"}]
 const base=["reservations","maintenance","housekeeping","planning"],full=[...base,"channelmanager"]
 const groups=roles=>receptionPriorities(data,channels,roles)
 assert.deepEqual(groups(base).map(g=>g.key),["maintenance","urgent","dirty","unassigned","unavailable"])
 assert.deepEqual(groups(full).map(g=>[g.key,g.count]),[["over",1],["maintenance",1],["urgent",4],["dirty",1],["unassigned",1],["mapping",1],["unavailable",1]])
 assert.deepEqual(groups(["channelmanager"]).map(g=>g.key),["mapping"])
 assert.deepEqual(groups(["housekeeping"])[0].rows.map(r=>r.id),[2])
 assert.deepEqual(groups([]),[])
 assert.deepEqual(receptionPriorities({...data,hasData:false},channels,full),[])
})

test("balance popover sits beside the triggering row, follows scrolling and respects the bottom edge",()=>{
 const view={width:1314,height:660},button={left:113,right:277,top:514,bottom:550}
 const box=placePriority(button,229,view)
 assert.equal(box.left,285)
 assert.equal(box.top,417.5)
 assert.equal(box.width,356)
 const shifted=placePriority({...button,top:280,bottom:316},229,view)
 assert.equal(shifted.top,183.5)
 const long=placePriority(button,650,view)
 assert.equal(long.left,button.right+8)
 assert.equal(long.top+long.maxHeight,view.height-12)
 assert.equal(placePriority({...button,left:1090,right:1254},229,view).left,1090-356-8)
})
test("narrow and zoomed screens place the list next to the available vertical edge of the button",()=>{
 const view={width:390,height:720,offsetTop:60,offsetLeft:25}
 const button={left:42,right:386,top:550,bottom:594}
 const above=placePriority(button,229,view)
 assert.equal(above.top+229,button.top-8)
 assert.equal(above.left,button.left)
 assert.equal(above.width,356)
 const below=placePriority({...button,top:110,bottom:154},229,view)
 assert.equal(below.top,162)
 const small=placePriority({...button,top:200,bottom:244},500,{width:320,height:420})
 assert.equal(small.left,12)
 assert.equal(small.width,296)
 assert.equal(small.maxHeight,180)
 assert.equal(small.top,12)
})

test("dashboard shortcuts show only vehicles in and luggage stored and keep their daily control targets",()=>{
 const source=readFileSync(new URL("../app/pms-next/features/dashboard/ReceptionCounters.jsx",import.meta.url),"utf8")
 assert.doesNotMatch(source,/hotel_visitors|Visitantes|>Recepción</)
 assert.match(source,/tab:"vehicles",label:"Vehículos".*table:"hotel_vehicles",status:"in"/)
 assert.match(source,/tab:"luggage",label:"Equipaje".*table:"hotel_luggage_items",status:"stored"/)
 assert.match(source,/onNavigate\("dailycontrol",\{dailyTab:tab,restoreScroll:false\}\)/)
 assert.match(source,/\.eq\("property_id",propertyId\)\.eq\("status",status\)/)
 assert.match(source,/filter:"property_id=eq\."\+propertyId/)
 assert.match(source,/snapshot\?\.propertyId===propertyId/)
})

import {checkinGate} from "../app/pms-next/features/reservations/reservationRoomArrivalModel.mjs"
test("check-in gate preserves status, operational day, room selection and exception policy",()=>{
 const day="2026-12-17",item={estado:"confirmada",fecha_entrada:day,fecha_salida:"2026-12-19"},room={id:1},base={item,operationalDay:day,chosen:[1],assigned:[room],policy:"allow",confirmedDirty:false}
 assert.equal(checkinGate(base).canConfirm,true)
 for(const patch of [{loading:true},{loadError:"Error"},{operationalDay:""},{chosen:[]},{assigned:[]},{blocked:[room]},{item:{...item,estado:"pendiente"}},{item:{...item,no_show:true}},{item:{...item,fecha_entrada:"2026-12-18"}},{item:{...item,fecha_salida:"2026-12-16"}}])assert.equal(checkinGate({...base,...patch}).canConfirm,false,JSON.stringify(patch))
 assert.equal(checkinGate({...base,dirty:[room]}).canConfirm,false)
 assert.equal(checkinGate({...base,dirty:[room],confirmedDirty:true}).canConfirm,true)
 assert.equal(checkinGate({...base,dirty:[room],confirmedDirty:true,policy:"block"}).canConfirm,false)
})
test("check-in dialog keeps actions outside the scroll area and provides scoped folio reads",()=>{
 const source=readFileSync(new URL("../app/pms-next/features/reservations/ReservationCheckinDialog.jsx",import.meta.url),"utf8"),css=readFileSync(new URL("../app/pms-next/features/reservations/reservationCheckin.module.css",import.meta.url),"utf8")
 assert.match(source,/node\.showModal\(\)/)
 assert.match(source,/<\/div>\s*<footer className=\{styles\.footer\}>/)
 assert.match(source,/disabled=\{saving\|\|loading\|\|!canConfirm\}/)
 assert.match(css,/grid-template-rows: auto minmax\(0, 1fr\) auto/)
 assert.match(css,/\.body\s*\{[^}]*overflow-y: auto/)
 for(const table of ["hotel_folios","hotel_folio_items","hotel_folio_payment_allocations"])assert.match(source,new RegExp('from\\("'+table+'"\\)\\.select\\("[^"]+"\\)\\.eq\\("property_id",item.property_id\\)\\.eq\\("reservation_id",item.id\\)'))
 assert.doesNotMatch(source,/hl_ensure_reservation_folios|\.insert\(|\.update\(/)
})
