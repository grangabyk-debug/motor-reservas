import{headers}from"next/headers"
import PublicMaintenance from"./marketing/PublicMaintenance"
import HotelSite from"./hotel/[slug]/HotelSite"
import{getPublicHotelConfig,resolvePublicHotelSlug}from"../lib/publicHotelDomain"

const title="Habitación Llena | Software de gestión hotelera en Argentina"
const description="Gestioná reservas, recepción, tarifas, caja y limpieza en un solo PMS para hoteles, cabañas, hosterías y hostels. Recorré el sistema y calculá tu plan."
const url="https://www.habitacionllena.com/"
const siteMetadata={title,description,alternates:{canonical:url},robots:{index:true,follow:true},
 openGraph:{title,description,type:"website",url,locale:"es_AR",images:[{url:url+"marketing/turno.webp",alt:"Recepción de Habitación Llena"}]},
 twitter:{card:"summary_large_image",title,description,images:[url+"marketing/turno.webp"]}}
async function context(){const h=await headers(),host=h.get("x-forwarded-host")||h.get("host")||"",slug=await resolvePublicHotelSlug(host);return{host,slug}}
export async function generateMetadata(){const{host,slug}=await context();if(!slug)return siteMetadata;const data=await getPublicHotelConfig(slug);if(!data)return {robots:{index:false,follow:false}};const canonical=data.website_seo_canonical_url||`https://${String(host).split(":")[0]}/`,title=data.seo_title||`${data.name} | Sitio oficial`,description=data.seo_description||data.description||`Reservas directas en ${data.name}.`;return{title,description,alternates:{canonical},robots:{index:data.website_seo_indexable!==false,follow:data.website_seo_indexable!==false},openGraph:{title,description,type:"website",url:canonical,images:data.hero_url?[{url:data.hero_url}]:undefined}}}
export default async function Home(){const{slug}=await context();if(slug)return <HotelSite slug={slug}/>;return <PublicMaintenance/>}
