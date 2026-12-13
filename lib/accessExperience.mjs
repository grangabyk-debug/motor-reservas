export const REMEMBER_EMAIL_KEY="hl:remembered-email"
export const MIN_PASSWORD_LENGTH=15
export const validAccessEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value||"").trim())
export function passwordRequirements(value){
 const p=String(value||"")
 return [{id:"length",label:"15 caracteres como mínimo",ok:[...p].length>=MIN_PASSWORD_LENGTH},{id:"letter",label:"Al menos una letra",ok:/\p{L}/u.test(p)},{id:"number",label:"Al menos un número",ok:/[0-9]/.test(p)},{id:"symbol",label:"Al menos un símbolo (por ejemplo, ! o #)",ok:/[^\p{L}\p{N}\s]/u.test(p)}]
}
export const validNewPassword=p=>passwordRequirements(p).every(r=>r.ok)
export function readRememberedEmail(storage){try{const value=storage.getItem(REMEMBER_EMAIL_KEY);return validAccessEmail(value)?value:""}catch{return""}}
export function saveRememberedEmail(storage,email,enabled){try{if(enabled&&validAccessEmail(email))storage.setItem(REMEMBER_EMAIL_KEY,email.trim());else storage.removeItem(REMEMBER_EMAIL_KEY)}catch{}}
