const paths={
 dates:"M4 5h16v15H4z M8 3v4m8-4v4M4 10h16",
 guests:"M14 20v-2c0-5-11-5-11 0v2 M12 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 5a3 3 0 0 1 0 6m1 3q4 0 4 6",
 code:"M3 4h9l9 9-8 8-10-10zM8 8h.5",
 filter:"M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0"
}
export default function SearchIcon({name}){
 return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
