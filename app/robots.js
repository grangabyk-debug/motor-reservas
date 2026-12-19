import {headers} from "next/headers"
export default async function robots(){
 const h=await headers()
 const host=(h.get("x-forwarded-host")||h.get("host")||"").split(":")[0]
 if(host.endsWith(".vercel.app")||host==="staging.habitacionllena.com")return {rules:{userAgent:"*",disallow:"/"}}
 const primary=["www.habitacionllena.com","habitacionllena.com"].includes(host)
 return {rules:{userAgent:"*",allow:"/",disallow:["/api/","/pms-next","/pms-admin","/login","/reset-password"]},...(primary?{sitemap:"https://www.habitacionllena.com/sitemap.xml"}:{})}
}
