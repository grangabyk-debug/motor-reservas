import {notFound} from "next/navigation"
import Detail,{pageMeta} from "../../marketing/Detail"
import {products} from "../../marketing/tour.mjs"

export const dynamicParams=false
export function generateStaticParams(){return Object.keys(products).map(slug=>({slug}))}
async function entry(params){
 const {slug}=await params
 if(!Object.hasOwn(products,slug))notFound()
 return slug
}
export async function generateMetadata({params}){return pageMeta(await entry(params))}
export default async function Page({params}){return <Detail slug={await entry(params)}/>}
