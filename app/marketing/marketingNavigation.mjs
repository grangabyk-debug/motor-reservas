// One commercial navigation contract for all public marketing pages.
export function marketingNavigation(currentPage="home",pricingHref="/precios"){
 const anchor=id=>(currentPage==="home"?"":"/")+"#"+id;
 return [
 {label:"Producto",href:anchor("funciones")},
 {label:"Alojamientos",href:anchor("alojamientos")},
 {label:"Impulso Hotelero",href:"/impulso-hotelero",current:currentPage==="impulso"},
 {label:"Precios",href:currentPage==="precios"?"#plan":pricingHref,current:currentPage==="precios"},
 {label:"Quiénes somos",href:anchor("nosotros")},
 {label:"Ayuda",href:anchor("soporte")},
 {label:"Solicitar demo",href:"/registro",current:currentPage==="demo",primary:true}
 ]
}

// The section behind the center of the reserved header determines its palette.
// Scope supported palettes explicitly; outside marked sections always use light.
export function marketingHeaderTheme({floating,headerTop=0,headerHeight=78,sections=[]}){
 if(!floating)return "light";const center=headerTop+headerHeight/2;
 return sections.some(s=>s.theme==="olivia"&&s.top<=center&&s.bottom>center)?"olivia":"light"
}
