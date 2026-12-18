import {viewOf,reservationOf,propertyRoute,matchesHotelCode} from "../../../lib/propertyPaths.mjs"

export function bindNavigation(property,activate){
  function open(historyMode){
    const url=new URL(window.location.href)
    const route=propertyRoute(url.pathname)
    const q=url.searchParams
    if((route&&!matchesHotelCode(property,route.code))||(q.has("property")&&q.get("property")!==property.id)){
      window.location.reload()
      return
    }
    activate(viewOf(url),{
      historyMode,restoreScroll:historyMode!=="replace",
      cashReservationId:Number(q.get("cash_reservation"))||null,
      cashFolioId:q.get("cash_folio"),dailyTab:q.get("daily_tab"),
      reservationTab:q.get("reservationTab"),reservationId:reservationOf(url)
    })
  }
  open("replace")
  const pop=()=>open("none")
  window.addEventListener("popstate",pop)
  return()=>window.removeEventListener("popstate",pop)
}
