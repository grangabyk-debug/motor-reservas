import {products,lodging,route} from "../marketing/tour.mjs"
import Link from "next/link"
import MarketingHeader from "../marketing/MarketingHeader"
import MarketingFooter from "../marketing/MarketingFooter"
import s from "../legal/legal.module.css"
export const metadata={title:"Mapa del sitio | Habitación Llena",description:"Encontrá las páginas y servicios de Habitación Llena."}
const groups=[
 {title:"Recorridos del sistema",links:[["Todos los recorridos","/soluciones"],...Object.entries(products).map(([key,[title]])=>[title,route(key)])]},
 {title:"Tipos de alojamiento",links:Object.entries(lodging).map(([key,[title]])=>[title,route(key)])},
 {title:"Producto y servicios",links:[["Inicio","/"],["Funciones del PMS","/#funciones"],["OlivIA","/#olivia"],["Alojamientos","/#alojamientos"],["Integraciones","/integraciones"],["Precios y módulos","/precios"],["Impulso Hotelero","/impulso-hotelero"],["Quiénes somos","/#nosotros"]]},
 {title:"Contacto y acceso",links:[["Solicitar demo","/registro"],["Agendar reunión","/registro?asesoria=1"],["Contacto comercial","/registro?modo=contacto"],["Ayuda y soporte","/#soporte"],["Preguntas frecuentes","/#preguntas"],["Ingresar al PMS","/login"]]},
 {title:"Información legal",links:[["Términos del servicio","/terminos"],["Política de privacidad","/privacidad"],["Política de cookies","/cookies"],["Seguridad de datos","/seguridad"],["Accesibilidad","/accesibilidad"]]}
]
export default function Sitemap(){return <main className={s.page}><MarketingHeader currentPage="sitemap"/><header className={s.hero}><h1>Mapa del sitio</h1><p>Encontrá rápidamente la información que necesitás.</p></header><nav className={s.sitemap} aria-label="Mapa del sitio">{groups.map(group=><section key={group.title}><h2>{group.title}</h2><ul>{group.links.map(([name,url])=><li key={url}><Link href={url}>{name}</Link></li>)}</ul></section>)}</nav><MarketingFooter/></main>}
