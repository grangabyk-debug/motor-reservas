import{NextResponse}from"next/server"
import{qaPathAllowed}from"./lib/internalQa.mjs"

const ALLOWED_PATHS=new Set(["/","/login","/reset-password","/pms-next","/pms-admin","/pms-admin/nuevo","/manifest.webmanifest","/sw.js","/favicon.ico"])
const ALLOWED_PREFIXES=["/book/"]

function isHabitacionLlenaHost(hostname){
  const host=String(hostname||"").split(":")[0].toLowerCase()
  return host==="habitacionllena.com"||host==="www.habitacionllena.com"||(host.endsWith(".vercel.app")&&(host.startsWith("motor-reservas-")||host.startsWith("motor-reservas-app")))
}

export function proxy(request){
  if(process.env.NEXT_PUBLIC_HL_INTERNAL_QA==="1"){
    const pathname=request.nextUrl.pathname;
    if(pathname==="/"){const url=request.nextUrl.clone();url.pathname="/login";url.search="";return NextResponse.redirect(url)}
    if(!qaPathAllowed(pathname))return NextResponse.json({error:"Función deshabilitada en el entorno interno de pruebas."},{status:403});
    const response=NextResponse.next();
    response.headers.set("X-Robots-Tag","noindex, nofollow");
    return response;
  }
  const host=request.headers.get("x-forwarded-host")||request.headers.get("host")||request.nextUrl.hostname
  if(!isHabitacionLlenaHost(host))return NextResponse.next()

  const pathname=request.nextUrl.pathname
  if(pathname.startsWith("/api/")||pathname.startsWith("/_next/")||pathname.startsWith("/icons/")||pathname.startsWith("/images/")||pathname.startsWith("/fonts/")||ALLOWED_PATHS.has(pathname)||ALLOWED_PREFIXES.some(prefix=>pathname.startsWith(prefix)))return NextResponse.next()

  const url=request.nextUrl.clone()
  url.pathname="/"
  url.search=""
  return NextResponse.redirect(url)
}

export const config={matcher:["/((?!_next/static|_next/image).*)"]}
