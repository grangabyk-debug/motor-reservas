export default function CompactResponsiveStyles(){
  return <style>{`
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
    [data-theme][data-sidebar]>aside [class*="navScroll"]{min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:none!important;-ms-overflow-style:none}
    [data-theme][data-sidebar]>aside [class*="navScroll"]::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
    [data-theme][data-sidebar]>aside [class*="brandBlockCompact"]{flex-shrink:0}
    [data-theme][data-sidebar]>aside [class*="sidebarFooterCompact"]{flex-shrink:0}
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
      [data-theme][data-sidebar]>main>header{grid-template-columns:minmax(0,1fr) 34px auto!important;padding-inline:8px;gap:5px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]{display:grid!important;place-items:center;width:34px;height:36px;padding:0;cursor:pointer}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:first-child{font-size:21px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:nth-child(2){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"] kbd{display:none}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"]{min-width:0}
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]{gap:4px}
      [data-theme][data-sidebar]>main>header [class*="topbarActions"]>time{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="hotelToolGroup"]{padding:2px;gap:0}
      [data-theme][data-sidebar]>main>header [class*="hotelToolGroup"] button{width:28px!important;height:32px!important}
      [data-theme][data-sidebar]>main>header [class*="primaryButton"]{white-space:nowrap;padding-inline:6px;font-size:10px!important}
    }
    @media(max-width:400px){
      [data-theme][data-sidebar]>main>header [class*="topbarTitle"] button{display:none!important}
      [data-theme][data-sidebar]>main>header [class*="primaryButton"]{max-width:74px;white-space:normal;line-height:1.1}
    }
  `}</style>
}
