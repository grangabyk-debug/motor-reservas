import MarketingHeader from"../marketing/MarketingHeader"
import legal from"./legal.module.css"
import MarketingFooter from"../marketing/MarketingFooter"

export default function LegalPage({kicker,title,intro,updated="1 de septiembre de 2026",sections=[]}){
  return <main className={legal.page}>
    <MarketingHeader currentPage="legal"/>
    <header className={legal.hero}><small>{kicker}</small><h1>{title}</h1><p>{intro}</p><span>Última actualización · {updated}</span></header>
    <section className={legal.notice}><b>Documento del producto</b><p>Esta página describe cómo está diseñado el servicio y las reglas operativas previstas. La identificación legal completa del prestador, condiciones comerciales particulares y jurisdicción aplicable se completan en la contratación correspondiente.</p></section>
    <article className={legal.content}>{sections.map((section,index)=><section key={`${section.title}-${index}`}><div><span>{String(index+1).padStart(2,"0")}</span><h2>{section.title}</h2></div>{section.body.map((paragraph,i)=><p key={i}>{paragraph}</p>)}{section.items?.length?<ul>{section.items.map(item=><li key={item}>{item}</li>)}</ul>:null}</section>)}</article>
    <MarketingFooter/>
  </main>
}
