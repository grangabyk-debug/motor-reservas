import Link from "next/link"
import MarketingHeader from "../marketing/MarketingHeader"
import MarketingFooter from "../marketing/MarketingFooter"
import Directory from "./Directory"
import s from "./directory.module.css"
export const metadata={title:"Integraciones para hoteles | Habitación Llena",description:"Buscá servicios compatibles y consultá requisitos y disponibilidad por producto."}
export default function Page(){
 return <main className={s.page}><MarketingHeader currentPage="integraciones"/>
 <section><strong>CATÁLOGO DE CONEXIONES</strong><h1>Integraciones para tu hotel</h1>
 <p>Buscá las herramientas que usás en tu hotel. Starter incluye la consulta del catálogo. Cada conexión se confirma por separado y puede tener costos del proveedor.</p>
 <Directory publicCatalog/><Link className={s.contact} href="/registro?modo=contacto">Consultar una integración ↗</Link></section><MarketingFooter/></main>
}
