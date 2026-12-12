// One commercial navigation contract for all public marketing pages.
export function marketingNavigation(currentPage="home",pricingHref="/precios"){
 const anchor=id=>(currentPage==="home"?"":"/")+"#"+id;
 return [
 {label:"Producto",href:anchor("funciones")},
 {label:"Alojamientos",href:anchor("alojamientos")},
 {label:"Impulso Hotelero",href:"/impulso-hotelero",current:currentPage==="impulso"},
 {label:"Precios",href:currentPage==="precios"?"#plan":pricingHref,current:currentPage==="precios"},
 {label:"Quiénes somos",href:anchor("nosotros")},
 {label:"Ayuda",href:anchor("soporte")}
 ]
}
