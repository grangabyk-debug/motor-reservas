import PmsIcon from "../../components/shell/PmsIcons"
import s from "./subscription.module.css"
export function PlanSectionHero({icon,title,description,aside}){return <header className={s.sectionHero}><div className={s.heroMain}><span className={s.heroGlyph}><PmsIcon name={icon} size={23}/></span><div><h2>{title}</h2><p>{description}</p></div></div>{aside&&<div className={s.heroAside}>{aside}</div>}</header>}
export function PlanMetric({icon,label,value,children,accent=false}){return <article className={s.metric} data-accent={accent}><div className={s.metricLabel}><span className={s.glyph}><PmsIcon name={icon} size={18}/></span><span>{label}</span></div><strong className={s.metricValue}>{value}</strong>{children}</article>}
