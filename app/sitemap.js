import {products,lodging,route} from "./marketing/tour.mjs"
export default function sitemap(){
 const pages=["/","/precios","/registro","/soluciones","/integraciones","/impulso-hotelero","/mapa-del-sitio","/accesibilidad","/privacidad","/seguridad","/cookies","/terminos",...Object.keys({...products,...lodging}).map(route)]
 return pages.map(path=>({url:"https://www.habitacionllena.com"+path}))
}
