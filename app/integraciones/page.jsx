import MarketingHeader from "../marketing/MarketingHeader"
import MarketingFooter from "../marketing/MarketingFooter"
import Directory from "./Directory"
import s from "./directory.module.css"
export const metadata={title:"Integraciones para hoteles | Habitación Llena",description:"Buscá servicios compatibles y consultá requisitos y disponibilidad por producto."}
export default function Page(){
 return <main className={s.page}><MarketingHeader currentPage="integraciones"/>
 <section><strong>HABITACIÓN LLENA</strong><h1>Integraciones</h1>
 <p>Buscá las herramientas que usás en tu hotel. El catálogo está incluido en Starter. Cada conexión tiene sus propios requisitos y puede tener costos del proveedor.</p>
 <Directory/></section><MarketingFooter/></main>
}
