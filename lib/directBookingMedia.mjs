export const MEDIA_BUCKET="hotel-media"
export const MEDIA_KINDS=["logo_url","hero_url"]
export const MEDIA_TYPES={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}
const UUID="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const validProperty=new RegExp("^"+UUID+"$","i")
const filenamePattern=new RegExp("^direct-(logo_url|hero_url|room_photo)-"+UUID+"[.](jpg|png|webp)$","i")
export function mediaPath(propertyId,filename){return validProperty.test(propertyId||"")&&filenamePattern.test(filename||"")?propertyId+"/branding/"+filename:null}
export function mediaReference(propertyId,filename){return mediaPath(propertyId,filename)?"/api/public/booking-media/"+propertyId+"/"+filename:null}
export function parseMediaReference(value,propertyId){if(typeof value!=="string")return null;const match=value.match(/^\/api\/public\/booking-media\/([^/]+)\/([^/]+)$/);return match&&match[1]===propertyId?mediaPath(match[1],match[2]):null}
export function publishedMediaMatches(engine,propertyId,filename){const ref=mediaReference(propertyId,filename);if(!ref||!engine?.enabled||engine.property_id!==propertyId)return false;if(filename.startsWith("direct-logo_url-"))return engine.logo_url===ref;if(filename.startsWith("direct-hero_url-"))return engine.hero_url===ref;return Object.keys(engine.room_type_rules||{}).some(type=>engine.room_type_rules[type]?.enabled!==false&&roomPhotoRefs(engine,propertyId,type).includes(ref))}
export function validateMediaFile(file){return !!file&&!!MEDIA_TYPES[file.type]&&file.size>0&&file.size<=5*1024*1024}

export const ROOM_PHOTO_LIMIT=6
export function roomPhotoRefs(engine,propertyId,type){const rules=engine?.room_type_rules;if(!rules||!Object.hasOwn(rules,type))return[];const photos=rules[type]?.photos;if(!Array.isArray(photos))return[];return [...new Set(photos.filter(ref=>typeof ref==="string"&&parseMediaReference(ref,propertyId)&&ref.split("/").pop().startsWith("direct-room_photo-")))].slice(0,ROOM_PHOTO_LIMIT)}
