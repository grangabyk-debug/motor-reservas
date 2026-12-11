import{readFileSync}from"node:fs";
function check(source){
 const NextResponse={next:()=>({next:true}),redirect:url=>({redirect:url.href})};
 const proxy=new Function("NextResponse",source.replace(/^import[^\n]*\n/,"").replace(/\bexport /g,"")+"\nreturn proxy;")(NextResponse);
 const cases=[["/book/hosteria-durazno",true],["/book/another-hotel",true],["/book/hotel_1?embed=1&guests=2",true],["/book/hotel-1?check_in=2026-12-20&check_out=2026-12-22",true],["/book/hotel-1/manage/fake-token_123",true],["/book/hotel-1/",true],["/book",false],["/book/hotel-1/admin",false],["/book/hotel-1/manage",false],["/book/hotel-1/manage/a/b",false],["/bookkeeping",false],["/dashboard",false],["/pms-next",true],["/login",true],["/registro",true],["/api/public/booking/hotel-1/config",true],["/api/public/booking/hotel-1/availability",true],["/api/public/booking/hotel-1/book",true],["/marketing/reports-demo-v3.webp",true],["/",true]];
 let count=0;for(const host of ["www.habitacionllena.com","habitacionllena.com","motor-reservas-app.vercel.app"]){for(const [path,allowed] of cases){const [pathname,query]=path.split("?");const u={hostname:host,pathname,search:query?"?"+query:"",clone(){return{...this}},get href(){return "https://"+host+this.pathname+this.search}};u.clone=function(){return {hostname:host,pathname:this.pathname,search:this.search,get href(){return "https://"+host+this.pathname+this.search}}};const result=proxy({headers:{get:k=>k==="host"?host:null},nextUrl:u});if(Boolean(result.next)!==allowed||(!allowed&&result.redirect!=="https://"+host+"/"))throw Error(host+path);count++;}}
 return count;
}
console.log("Verified public routing cases:",check(readFileSync(new URL("../proxy.js",import.meta.url),"utf8")));
