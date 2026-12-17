"use client"
import s from"./pms-next.module.css"
import SettingsDirectory from"./features/settings/SettingsDirectory"
import settingsStyle from"./features/settings/settings.module.css"
import{directoryTabs,externalSettingsViews}from"./features/settings/settingsDirectoryModel.mjs"
import{SETTINGS_TAB_ITEMS,relatedViewSections}from"./core/publicLaunchMenu.mjs"
export default function LinkedWorkspace({view,allowedViews,onNavigate,children}){
 if(view==="settings")return children
 if(externalSettingsViews.includes(view)&&allowedViews.includes("settings")){
   const choose=id=>externalSettingsViews.includes(id)?onNavigate(id):onNavigate("settings",{settingsTab:id,restoreScroll:false})
   return <section className={settingsStyle.page} data-hl-workspace="settings"><SettingsDirectory tabs={directoryTabs(SETTINGS_TAB_ITEMS,allowedViews)} active={view} onChoose={choose}>{children}</SettingsDirectory></section>
 }
 const {base,addons}=relatedViewSections(view,allowedViews)
 const links=items=>items.map(([id,label])=><button key={id} type="button" aria-current={view===id?"page":undefined} onClick={()=>onNavigate(id)}>{label}</button>)
 if(!base.length&&!addons.length)return children;
 return <>{base.length>0&&<nav aria-label="Secciones relacionadas" className={s.relatedNav} data-hl-tabs="section">{links(base)}</nav>}{addons.length>0&&<nav aria-label="Módulos adicionales" className={s.addonNav}><span>Adicionales</span>{links(addons)}</nav>}{children}</>
}
