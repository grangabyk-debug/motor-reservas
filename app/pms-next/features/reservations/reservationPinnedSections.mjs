export const PINNABLE_SECTIONS=["overview","rooms","folio","guest","notes","documents","activity"];
export const MAX_PINNED_SECTIONS=3;
export function normalizePinnedSections(value){return Array.isArray(value)?[...new Set(value.filter(key=>PINNABLE_SECTIONS.includes(key)))].slice(0,MAX_PINNED_SECTIONS):[]}
export function togglePinnedSection(value,key){const current=normalizePinnedSections(value);if(!PINNABLE_SECTIONS.includes(key))return current;if(current.includes(key))return current.filter(item=>item!==key);return current.length<MAX_PINNED_SECTIONS?[...current,key]:current}
export function pinnedSectionsKey(userId,propertyId){return userId&&propertyId?"hl:pms-next:planning-pins:"+encodeURIComponent(userId)+":"+encodeURIComponent(propertyId):null}
