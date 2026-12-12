export const MEDIA_BUCKET="hotel-media"
export const MEDIA_KINDS=["logo_url","hero_url"]
export const MEDIA_TYPES={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}
const UUID="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const validProperty=new RegExp("^"+UUID+"$","i")
const filenamePattern=new RegExp("^direct-(logo_url|hero_url)-"+UUID+"[.](jpg|png|webp)$","i")
export function mediaPath(propertyId,filename){return validProperty.test(propertyId||"")&&filenamePattern.test(filename||"")?propertyId+"/branding/"+filename:null}
export function mediaReference(propertyId,filename){return mediaPath(propertyId,filename)?"/api/public/booking-media/"+propertyId+"/"+filename:null}
export function parseMediaReference(value,propertyId){if(typeof value!=="string")return null;const match=value.match(/^\/api\/public\/booking-media\/([^/]+)\/([^/]+)$/);return match&&match[1]===propertyId?mediaPath(match[1],match[2]):null}
export function publishedMediaMatches(engine,propertyId,filename){const ref=mediaReference(propertyId,filename);if(!ref||!engine?.enabled||engine.property_id!==propertyId)return false;return filename.startsWith("direct-logo_url-")?engine.logo_url===ref:engine.hero_url===ref}
export function validateMediaFile(file){return !!file&&!!MEDIA_TYPES[file.type]&&file.size>0&&file.size<=5*1024*1024}
