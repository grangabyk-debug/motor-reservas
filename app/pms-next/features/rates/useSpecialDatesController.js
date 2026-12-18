"use client"
import {useEffect,useMemo,useRef,useState} from "react"
import {notifyPms} from "../../core/pmsFeedback.mjs"
import {officialSpecialEvents,argentinaToday,reviewNights} from "./specialDatesModel.mjs"
import {writeSpecialReview} from "./specialDateReviewData"
import useUpcomingSpecialReviews from "./useUpcomingSpecialReviews"

export default function useSpecialDatesController({propertyId,active,ready,canEdit,canTemplate,canOlivia,argentineCalendar,specialFocus,draft,template,saving,fxDirty,planDirty,start,end,today,selected,filtered,rooms,scrollRef,changeDates,setTab,setReview,setDraft,setError,setPropertySettings,setData}){
 const [specialOpen,setSpecialOpen]=useState(false),specialFocusHandled=useRef(null)
 useEffect(()=>{if(!active)setSpecialOpen(false)},[active]);
 const eventToday=argentinaToday(),specialEvents=useMemo(()=>officialSpecialEvents(eventToday),[eventToday]),upcomingReviews=useUpcomingSpecialReviews(propertyId,active&&ready&&argentineCalendar&&canEdit),nextSpecial=upcomingReviews?.[0]||null;
 useEffect(()=>{if(active&&ready&&canEdit&&argentineCalendar&&specialFocus&&specialFocusHandled.current!==specialFocus&&!draft&&!template&&!saving&&!fxDirty&&!planDirty){specialFocusHandled.current=specialFocus;setTab("matrix");setSpecialOpen(true)}},[active,ready,canEdit,argentineCalendar,specialFocus,draft,template,saving,fxDirty,planDirty])
 function beginSpecial(){if(!canEdit||!ready||saving||draft||template||fxDirty||planDirty)return;if(argentineCalendar)setSpecialOpen(true);else beginManualSpecial()}
 function beginManualSpecial(){if(!canEdit||!ready||saving||draft)return;setSpecialOpen(false);setReview(null);setDraft({ids:selected.size?[...selected]:filtered.map(r=>String(r.id)),from:start<today?today:start,to:end<today?today:end,weekdays:[0,1,2,3,4,5,6],mode:"percent",value:"15",specialFilter:"weekend"})}
 function viewEvent(event){if(!ready||draft||template||saving)return;const nights=reviewNights(event,eventToday>today?eventToday:today);if(!nights.length)return;setSpecialOpen(false);changeDates(nights[0]);setTab("matrix");requestAnimationFrame(()=>{scrollRef.current?.scrollTo({left:0,top:0,behavior:"auto"})})}
 function beginEvent(event){if(!canEdit||!ready||saving||draft)return;const nights=reviewNights(event,eventToday>today?eventToday:today);if(!nights.length)return;setSpecialOpen(false);setReview(null);setError("");setDraft({ids:rooms.map(r=>String(r.id)),from:nights[0],to:nights.at(-1),weekdays:[0,1,2,3,4,5,6],mode:"percent",value:"",specialFilter:"all",specialEvent:event.key,specialEventName:event.name})}
 async function markEvent(event,reviewed){if(!canTemplate||!ready||saving||draft)throw Error("No se puede guardar la revisión en este momento.");const next=await writeSpecialReview(propertyId,eventToday,event.key,reviewed);setPropertySettings(next);setData(current=>current?{...current,settings:next}:current);window.dispatchEvent(new CustomEvent("hl:property-settings-updated",{detail:{propertyId,settings:next}}));notifyPms(reviewed?"Fecha especial revisada.":"Revisión reabierta.")}
 function askEvent(event){if(!canOlivia)return;setSpecialOpen(false);const question=`Se aproxima ${event.name} (${event.from} a ${event.to}). Las noches sugeridas son ${event.nightFrom} a ${event.nightTo}. ¿Qué indicadores y tarifas debería revisar? Usá datos disponibles, no inventes porcentajes ni cambies precios.`;requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent("hl:starter-ai",{detail:{propertyId,mode:"ask",question}})))}

 return {specialOpen,setSpecialOpen,specialEvents,upcomingReviews,nextSpecial,beginSpecial,beginManualSpecial,viewEvent,beginEvent,markEvent,askEvent}
}
