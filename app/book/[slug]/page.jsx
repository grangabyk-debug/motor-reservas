import BookingEngineTracked from "./BookingEngineTracked"
import {readBookingLink} from "../../../lib/directBookingLinks.mjs"

export default async function BookingEnginePage({params,searchParams}){
 const {slug}=await params,query=await searchParams
 const initialSearch=readBookingLink(query)
 const embedded=query?.embed==="1",source=String(query?.source||(embedded?"embed":"direct")).slice(0,40)
 return <BookingEngineTracked key={JSON.stringify([slug,initialSearch])} slug={slug} embedded={embedded} initialSearch={initialSearch} source={source}/>
}
