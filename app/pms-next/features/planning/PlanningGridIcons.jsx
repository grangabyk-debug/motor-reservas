import PmsIcon from"../../components/shell/PmsIcons"
export default function GridIcon({name,size=16}){
 const glyphs={
  users:<><circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 5 0 0 1 12 0v2M15 5a3 3 0 0 1 0 6m2 2a5 5 0 0 1 4 5v1"/></>,
  compact:<path d="M4 7h16M4 12h16M4 17h16"/>,
  split:<path d="M3 12h6c5 0 3-6 8-6h4m-3-3 3 3-3 3M9 12c5 0 3 6 8 6h4m-3-3 3 3-3 3"/>,
  note:<path d="M4 4h16v11l-5 5H4zM15 20v-5h5M8 8h8M8 12h5"/>,

  bed:<><path d="M3 19v-9m0 5h18v4M3 11h18v4M5 11V6h14v5M7 11V9h4v2m2 0V9h4v2"/></>,
  search:<><circle cx="10.5" cy="10.5" r="6.7"/><path d="m15.5 15.5 5 5"/></>,
  lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></>,
  previous:<path d="m15 6-6 6 6 6"/>,next:<path d="m9 6 6 6-6 6"/>,down:<path d="m6 9 6 6 6-6"/>,
  arrival:<path d="M3 12h12m-5-5 5 5-5 5M14 4h6v16h-6"/>,
  departure:<path d="M9 12h12m-5-5 5 5-5 5M10 4H4v16h6"/>,
  info:<><circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-3v-.1"/></>,
  plus:<path d="M5 12h14M12 5v14"/>,minus:<path d="M5 12h14"/>,close:<path d="m6 6 12 12M18 6 6 18"/>
 }
 return glyphs[name]?<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[name]}</svg>:<PmsIcon name={name} size={size}/>
}
