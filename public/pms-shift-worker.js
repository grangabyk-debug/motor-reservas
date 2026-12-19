// Device alerts only. This worker never intercepts requests or caches hotel data.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()))
self.addEventListener("notificationclick",event=>{
 const {source,property,reservation}=event.notification.data||{}
 event.notification.close()
 if(source!=="hl-shift"||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(property)||!/^[1-9]\d*$/.test(reservation))return
 const url=new URL("/pms-next",self.location.origin)
 url.searchParams.set("property",property)
 url.searchParams.set("view","reservations")
 url.searchParams.set("reservation",reservation)
 event.waitUntil(self.clients.openWindow(url.href))
})
