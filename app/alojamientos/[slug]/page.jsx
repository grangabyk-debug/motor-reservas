import {notFound} from "next/navigation"
import Detail,{pageMeta} from "../../marketing/Detail"
import {lodging} from "../../marketing/tour.mjs"

export const dynamicParams=false
export function generateStaticParams(){return Object.keys(lodging).map(slug=>({slug}))}
async function entry(params){
 const {slug}=await params
 if(!Object.hasOwn(lodging,slug))notFound()
 return slug
}
export async function generateMetadata({params}){return pageMeta(await entry(params))}
export default async function Page({params}){return <Detail slug={await entry(params)}/>}
