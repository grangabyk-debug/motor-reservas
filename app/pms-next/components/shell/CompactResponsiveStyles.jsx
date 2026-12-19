export default function CompactResponsiveStyles(){
  return <style>{`
    body:has([data-theme][data-sidebar]){margin:0}
    /* HL compact navigation repair: preserve the icon-only children hidden by legacy last-child rules. */
    [data-theme][data-sidebar]>aside [class*="navItemCompact"]{
      display:flex!important;align-items:center!important;justify-content:center!important;
      width:100%;min-width:0;gap:0!important;padding:0!important;
    }
    [data-theme][data-sidebar]>aside [class*="navItemCompact"]>[class*="navIcon"]{
      display:grid!important;place-items:center!important;width:34px;height:34px;
      flex:0 0 34px;margin:0!important;visibility:visible!important;color:#dce6fa!important;
      background:transparent!important;
    }
    [data-theme][data-sidebar]>aside [class*="navItemCompact"]>[class*="navIcon"] svg{
      display:block!important;width:20px;height:20px;opacity:1!important;visibility:visible!important;
    }
    [data-theme][data-sidebar]>aside [class*="navItemCompact"][class*="navItemActive"]>[class*="navIcon"]{color:#142338!important}
    [data-theme][data-sidebar]>aside [class*="brandBlockCompact"] [class*="brandButton"]>span{
      display:grid!important;place-items:center!important;width:36px;height:36px;flex:none;
    }
    [data-theme][data-sidebar]>aside [class*="navScroll"]{min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin!important;scrollbar-color:#71839b transparent}
    [data-theme][data-sidebar]>aside [class*="navScroll"]::-webkit-scrollbar{width:4px!important;height:0!important}
    [data-theme][data-sidebar]>aside [class*="brandBlockCompact"]{flex-shrink:0}
    [data-theme][data-sidebar]>aside [class*="sidebarFooterCompact"]{flex-shrink:0}
    /* Distribute the actual available nav height across visible, permitted items.
       Container units track the nav content box, not the whole browser window. */
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]{
      flex:1 1 0%;min-height:0;container-type:size;
      display:flex;flex-direction:column;justify-content:flex-start;
      padding:5px 9px 6px!important;--nav-label-space:0px;
      --nav-row:clamp(27px,calc((100cqh - (var(--nav-items) - var(--nav-groups))*2px - (var(--nav-groups) - 1)*8px - var(--nav-label-space))/var(--nav-items)),44px);
    }
    [data-theme][data-sidebar="expanded"]>aside>nav[data-adaptive-nav]{
      --nav-label-space:calc(var(--nav-groups)*18px);
      --nav-row:clamp(28px,calc((100cqh - (var(--nav-items) - var(--nav-groups))*2px - (var(--nav-groups) - 1)*8px - var(--nav-label-space))/var(--nav-items)),40px);
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section{
      display:flex!important;flex-direction:column;flex:0 0 auto;gap:2px!important;
      margin:0!important;padding:0!important;border:0!important;
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section:not(:last-child){
      margin-bottom:3px!important;padding-bottom:4px!important;border-bottom:1px solid #dce6fa20!important;
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section>small{
      flex:none;height:16px;line-height:16px;padding:0 6px!important;font-size:10px!important;
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section>button{
      flex:0 0 auto;height:var(--nav-row)!important;min-height:var(--nav-row)!important;
      max-height:var(--nav-row)!important;border-radius:9px!important;
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section>button>[class*="navIcon"]{
      width:calc(var(--nav-row) - 6px)!important;height:calc(var(--nav-row) - 6px)!important;
      max-width:32px;max-height:32px;flex:0 0 auto!important;
    }
    [data-theme][data-sidebar]>aside>nav[data-adaptive-nav]>section>button>[class*="navIcon"] svg{
      width:clamp(16px,calc(var(--nav-row) - 14px),20px)!important;height:clamp(16px,calc(var(--nav-row) - 14px),20px)!important;
    }
    [data-theme][data-sidebar="collapsed"]>aside [class*="brandBlockCompact"]{padding:8px 9px!important;min-height:0!important}
    [data-theme][data-sidebar="collapsed"]>aside [class*="brandTop"]{gap:4px!important}
    [data-theme][data-sidebar="collapsed"]>aside [class*="sidebarCollapse"]{height:24px!important}
    [data-theme][data-sidebar]>aside>[data-sidebar-account]{flex:none;min-height:36px!important;padding:6px 10px!important;overflow:hidden}
    [data-theme][data-sidebar]>aside>[data-sidebar-account]>span{min-width:0}
    [data-theme][data-sidebar]>aside>[data-sidebar-account] b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media(max-height:700px) and (min-width:641px){
      [data-theme][data-sidebar="expanded"]>aside [class*="brandBlock"]{padding:8px 10px!important;flex-shrink:0}
      [data-theme][data-sidebar="expanded"]>aside [class*="propertyCard"]{margin-top:6px!important;padding:5px!important;gap:4px!important}
      [data-theme][data-sidebar="expanded"]>aside [class*="platformReturn"]{margin-top:5px!important;padding:6px 8px!important;min-height:30px!important}
    }
    [data-theme][data-sidebar] main button[data-save-state="clean"]:disabled{
      color:var(--muted)!important;background:var(--bg2)!important;border:1px solid var(--line)!important;opacity:1!important;box-shadow:none!important;cursor:default
    }
    @media(min-width:901px) and (max-width:1150px){
      [data-theme][data-sidebar]>main>header{grid-template-columns:minmax(0,1fr) minmax(110px,25%) auto!important;gap:8px;padding-block:5px}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] small{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] b{line-height:1.16;white-space:normal;overflow-wrap:anywhere;min-width:0}
      [data-theme][data-sidebar="expanded"]>main>header [class*="topbarActions"]>time{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"] kbd{display:none}
    }
    @media(min-width:641px) and (max-width:900px){
      [data-theme][data-sidebar]>main>header{grid-template-columns:minmax(0,1fr) 40px auto!important;padding-inline:10px;gap:7px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]{display:grid!important;place-items:center;padding:0;width:40px;cursor:pointer}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:first-child{font-size:22px;line-height:1}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:nth-child(2){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]{gap:5px}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]>time{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="primaryButton"]{white-space:nowrap;flex-shrink:0;padding-inline:10px}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"]{min-width:0}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
    }
    @media(max-width:640px){
      [data-theme][data-sidebar]>main>header{grid-template-columns:minmax(0,1fr) 44px auto!important;padding-inline:8px;gap:5px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]{display:grid!important;place-items:center;width:44px;height:44px;padding:0;cursor:pointer}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:first-child{font-size:21px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:nth-child(2){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"] kbd{display:none}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"]{min-width:0}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]{gap:4px}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]>time{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="hotelToolGroup"]{padding:2px;gap:0}
      [data-theme][data-sidebar]>main>header [class*="hotelToolGroup"] button{width:44px!important;height:44px!important}
      [data-theme][data-sidebar]>main>header [class*="hotelToolGroup"] button:is([data-kind="theme"],[data-kind="quote"],[data-kind="support"]){display:none!important}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] b{white-space:normal;line-height:1.15;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] small{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="primaryButton"]{white-space:nowrap;padding-inline:6px;font-size:10px!important}
    }
    @media(max-width:400px){
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] button{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="primaryButton"]{max-width:74px;white-space:normal;line-height:1.1}
    }
  `}</style>
}
