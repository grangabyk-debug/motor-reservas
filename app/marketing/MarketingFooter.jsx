import Link from "next/link"
import {MarketingBrand} from "./MarketingHeader"
import {products,lodging,route} from "./tour.mjs"
import s from "./marketing-footer.module.css"

function Directory({items}){
 return Object.entries(items).map(([key,[name]])=><Link key={key} href={route(key)}>{name}</Link>)
}
export default function MarketingFooter({children}){
 return <footer className={s.footer}>
  <nav className={s.top} aria-label="Pie de página">
   <div className={s.company}>
    <Link href="/"><MarketingBrand/></Link>
    <p>Gestión hotelera hecha en Argentina por gente que trabaja en hotelería.</p>
    <a href="mailto:contacto@habitacionllena.com">contacto@habitacionllena.com</a>
   </div>
   <div><h2>Producto</h2><Directory items={products}/><Link href="/#olivia">OlivIA</Link></div>
   <div><h2>Alojamientos</h2><Directory items={lodging}/></div>
   <div><h2>Habitación Llena</h2><Link href="/#nosotros">Quiénes somos</Link><Link href="/impulso-hotelero">Impulso Hotelero</Link><Link href="/integraciones">Integraciones</Link><Link href="/precios">Precios</Link><Link href="/#preguntas">Preguntas frecuentes</Link></div>
   <div><h2>Hablemos</h2><Link href="/registro">Solicitar demo</Link><Link href="/registro?asesoria=1">Agendar reunión</Link><Link href="/registro?modo=contacto">Contacto comercial</Link><Link href="/#soporte">Ayuda y soporte</Link><Link href="/login">Ingresar al PMS ↗</Link></div>
  </nav>
  <nav className={s.legal} aria-label="Información legal">
   <Link href="/terminos">Términos del servicio</Link><Link href="/privacidad">Privacidad</Link><Link href="/seguridad">Seguridad</Link><Link href="/cookies">Cookies</Link><Link href="/accesibilidad">Accesibilidad</Link><Link href="/mapa-del-sitio">Mapa del sitio</Link>
  </nav>
  <div className={s.bottom}><span>© {new Date().getFullYear()} Habitación Llena</span>
   <details><summary>Fotografías</summary><p>Los retratos de Gabriel y Vanina se recrearon con IA a partir de sus fotos.</p><p>Imágenes ilustrativas de alojamientos. Fotos de Pexels
    {[[23999340,"Cabañas"],[35165103,"Hostel"],[5029310,"Hostería"],[3771110,"Recepción"]].map(([id,label])=><a key={id} href={"https://www.pexels.com/photo/"+id+"/"} target="_blank" rel="noreferrer"> · {label}</a>)}
    <a href="https://unsplash.com/photos/M_Dkx0GkMBE" target="_blank" rel="noreferrer"> · Lago, de Denis Denis en Unsplash</a></p></details>
  </div>{children}
 </footer>
}
