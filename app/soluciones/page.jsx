import Link from "next/link"
import MarketingHeader from "../marketing/MarketingHeader"
import MarketingFooter from "../marketing/MarketingFooter"
import {Closing,ProductList,StayList} from "../marketing/SiteParts"
import {Arrow,Screen} from "../marketing/TourMedia"
import s from "../marketing/site.module.css"
export const metadata={title:"Funciones del PMS hotelero | Habitación Llena",description:"Recorré las funciones de Starter, desde el calendario y la recepción hasta la limpieza, los cobros y los informes.",alternates:{canonical:"https://www.habitacionllena.com/soluciones"}}
export default function Page(){
 return <main className={s.page}><MarketingHeader currentPage="soluciones"/>
  <section className={s.cover}><div className={s.split}><div className={s.copy}><span className={s.eyebrow}>El sistema de gestión hotelera</span><h1>El trabajo de cada equipo, en un solo PMS</h1>
  <p>Una reserva pasa por recepción, limpieza y caja. Cada persona puede consultar su parte según los permisos que le asignaste.</p>
  <Link className={s.gold} href="/producto/recepcion">Conocer recepción <Arrow/></Link></div><Screen name="planning" priority/></div></section>
  <section className={s.block}><div className={s.wrap}><h2>Funciones de Starter</h2><ProductList/>
  <div className={s.actions}><Link href="/precios" className={s.navy}>Cotizar mi plan <Arrow/></Link><Link href="/integraciones" className={s.more}>Ver conexiones disponibles <Arrow/></Link></div></div></section>
  <StayList/><Closing/><MarketingFooter/></main>
}
