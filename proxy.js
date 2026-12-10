import{NextResponse}from"next/server"

const ALLOWED_PATHS=new Set(["/","/registro","/pms-admin/solicitudes","/login","/reset-password","/pms-next","/pms-admin","/pms-admin/nuevo","/manifest.webmanifest","/sw.js","/favicon.ico","/icon.png","/logo-habitacion-llena.png","/marketing/founder-gabriel-color.webp","/marketing/founder-vanina-color.webp","/marketing/founder-gabriel.webp","/marketing/founder-vanina.webp","/marketing/cabins-illustration.webp","/marketing/dashboard.webp","/marketing/planning.webp","/marketing/dashboard-demo-v3.webp","/marketing/finance-demo-v3.webp","/marketing/housekeeping-demo-v3.webp","/marketing/planning-demo-v3.webp","/marketing/planning-tour-v3.mp4","/marketing/planning-tour-v3.webm","/marketing/rates-demo-v3.webp","/marketing/reception-demo-v3.webp","/marketing/reports-demo-v3.webp","/marketing/reservations-demo-v3.webp","/marketing/planning-dense.webp","/marketing/planning-tour-v2.mp4","/marketing/planning-tour-v2.webm","/marketing/reservations.webp","/marketing/reception.webp","/marketing/finance.webp","/marketing/housekeeping.webp","/marketing/rates.webp","/marketing/reports.webp","/marketing/product-tour.webm","/marketing/product-tour.mp4","/terminos","/privacidad","/seguridad","/cookies"])

function isHabitacionLlenaHost(hostname){
  const host=String(hostname||"").split(":")[0].toLowerCase()
  return host==="habitacionllena.com"||host==="www.habitacionllena.com"||(host.endsWith(".vercel.app")&&(host.startsWith("motor-reservas-")||host.startsWith("motor-reservas-app")))
}

export function proxy(request){
  const host=request.headers.get("x-forwarded-host")||request.headers.get("host")||request.nextUrl.hostname
  if(!isHabitacionLlenaHost(host))return NextResponse.next()

  const pathname=request.nextUrl.pathname
  if(pathname.startsWith("/api/")||pathname.startsWith("/_next/")||pathname.startsWith("/icons/")||pathname.startsWith("/images/")||pathname.startsWith("/fonts/")||ALLOWED_PATHS.has(pathname))return NextResponse.next()

  const url=request.nextUrl.clone()
  url.pathname="/"
  url.search=""
  return NextResponse.redirect(url)
}

export const config={matcher:["/((?!_next/static|_next/image).*)"]}
