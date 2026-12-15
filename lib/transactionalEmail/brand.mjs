import{contactActions,contactLines}from"./guestContact.mjs"
import{normalizeColor}from"./hotelIdentity.mjs"
export const EMAIL_LOGO_URL="https://www.habitacionllena.com/logo-habitacion-llena.png"
export const EMAIL_LOGO_SIZE=80
export const EMAIL_LOGO_HTML='<img src="'+EMAIL_LOGO_URL+'" width="'+EMAIL_LOGO_SIZE+'" height="'+EMAIL_LOGO_SIZE+'" alt="Habitación Llena" style="display:block;margin:0 auto 14px;border:0;border-radius:12px;">'
export const escapeEmailHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))
export function guestContactHtml(contact){
 const lines=contactLines(contact),actions=contactActions(contact)
 if(!lines.length)return ""
 const links=actions.map(a=>'<a href="'+escapeEmailHtml(a.href)+'" style="display:inline-block;margin:6px 8px 6px 0;padding:11px 16px;border-radius:7px;background:'+(a.primary?'#19283e':'#ffffff')+';color:'+(a.primary?'#ffffff':'#19283e')+';border:1px solid #19283e;font-weight:bold;text-decoration:none;font-size:14px">'+escapeEmailHtml(a.label)+'</a>').join("")
 return '<tr><td style="padding:20px 24px;background:#f5f7fa;border-top:1px solid #e0e5ec;font-size:14px;line-height:1.65;color:#19283e"><strong style="font-size:16px">¿Necesitás contactarnos?</strong><div style="margin:8px 0 10px">'+lines.map(escapeEmailHtml).join("<br>")+'</div>'+links+'</td></tr>'
}
export function brandedTextEmail(brand,text,options={}){
 const color=normalizeColor(options.color),logo=options.logo&&/^https:\/\/www\.habitacionllena\.com\/api\/public\/booking-media\/[0-9a-f-]+\/direct-logo_url-[0-9a-f-]+\.(png|jpg|webp)$/i.test(options.logo)?EMAIL_LOGO_HTML.replace(EMAIL_LOGO_URL,options.logo).replace('alt="Habitación Llena"','alt="Logo del alojamiento"'):EMAIL_LOGO_HTML;
 const name=escapeEmailHtml(brand||"Habitación Llena")
 return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f5f3ef;color:#19283d;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:white;border:1px solid #dce1e7;border-radius:12px;overflow:hidden"><tr><td align="center" style="background:'+color+';color:white;padding:24px;font-size:19px;font-weight:bold">'+logo+'<span style="background:#19283e;color:white;padding:4px 8px;border-radius:5px">'+name+'</span>'+'</td></tr><tr><td style="height:4px;background:#ffcf71"></td></tr><tr><td style="padding:24px;font-size:15px;line-height:1.65">'+(options.html||String(text??"").split(/\n{2,}/).map(p=>'<p>'+escapeEmailHtml(p).replace(/\n/g,"<br>")+'</p>').join(""))+'</td></tr>'+guestContactHtml(options.contact)+'<tr><td style="background:#f7f5f0;padding:16px 24px;font-size:12px;color:#58687a">Habitación Llena · Gestión hotelera</td></tr></table></td></tr></table></body></html>'
}
