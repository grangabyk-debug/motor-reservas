import PmsNextApp from"./PmsNextApp"

export const metadata={
  title:"Habitación Llena · PMS Hotelero",
  description:"Gestión hotelera integral de Habitación Llena.",
  robots:{index:false,follow:false},
}

export default function PmsNextPage(){
  const buildId=process.env.VERCEL_GIT_COMMIT_SHA||process.env.VERCEL_DEPLOYMENT_ID||"local"
  return <><PmsNextApp buildId={buildId}/><style>{`
    [data-workspace="planning"] > section > div:has([aria-label="Herramientas del Planning"]){
      position:relative!important;
      top:auto!important;
    }
    [class*="welcomeMark"],
    [class*="oliviaMark"]{
      background-color:transparent!important;
      background-image:url('/olivia-avatar.svg')!important;
      background-position:center!important;
      background-repeat:no-repeat!important;
      background-size:contain!important;
      color:transparent!important;
      font-size:0!important;
    }
    [class*="oliviaMark"]{
      overflow:visible!important;
      box-shadow:0 10px 24px rgba(78,62,145,.16)!important;
      animation:hlOliviaPresence 3.8s ease-in-out infinite;
    }
    div[role="status"][class*="nudge"]{
      animation:oliviaNudgeLifetime 5s cubic-bezier(.2,.8,.2,1) both!important;
      transform-origin:100% 100%;
    }
    div[role="status"][class*="nudge"]:hover{
      animation-play-state:paused!important;
    }
    [data-workspace="dashboard"] [data-fresh="true"]{
      position:relative;
      animation:hlSignalArrive .7s cubic-bezier(.2,.8,.2,1) both;
    }
    [data-workspace="dashboard"] [data-fresh="true"][data-tone="red"]{
      box-shadow:inset 3px 0 rgba(232,91,98,.76),0 0 24px rgba(232,91,98,.08);
    }
    [data-workspace="dashboard"] [data-fresh="true"][data-tone="yellow"]{
      box-shadow:inset 3px 0 rgba(224,166,53,.72),0 0 22px rgba(224,166,53,.07);
    }
    [data-operation-resolved="true"]{
      display:grid;
      grid-template-columns:28px minmax(0,1fr);
      align-items:center;
      gap:8px;
      margin:4px 2px 7px;
      padding:8px 9px;
      border:1px solid color-mix(in srgb,#20a875 18%,var(--line));
      border-radius:12px;
      background:color-mix(in srgb,#20a875 6%,var(--panelSolid));
      animation:hlResolvedIn 2.1s cubic-bezier(.2,.8,.2,1) both;
    }
    [data-operation-resolved="true"]>span{
      display:grid;
      width:26px;
      height:26px;
      place-items:center;
      border-radius:9px;
      background:color-mix(in srgb,#20a875 12%,var(--panelSolid));
      color:#16875f;
      font-weight:950;
      box-shadow:0 0 16px rgba(32,168,117,.13);
    }
    [data-operation-resolved="true"]>div{display:grid;gap:1px;min-width:0}
    [data-operation-resolved="true"] b{font-size:11.5px;color:#16875f}
    [data-operation-resolved="true"] small{font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    [data-live-state="loading"] [class*="operationStatus"] i{
      animation:hlThinkingLight 1.05s ease-in-out infinite!important;
    }
    [class*="operationStatus"] i[data-tone="green"],
    [class*="operationFoot"] i[data-tone="green"]{
      animation:hlHealthyBreath 3.2s ease-in-out infinite;
    }
    [data-workspace="planning"] [draggable="true"]{
      transition:transform .16s cubic-bezier(.2,.8,.2,1),filter .16s ease,box-shadow .16s ease!important;
      transform-origin:center;
    }
    [data-workspace="planning"] [draggable="true"]:active{
      transform:scale(.985)!important;
      filter:saturate(1.06) brightness(1.01);
    }
    [data-olivia-context-insight="true"]{
      position:fixed;
      right:96px;
      bottom:28px;
      z-index:2147481500;
      width:min(365px,calc(100vw - 132px));
      display:grid;
      grid-template-columns:42px minmax(0,1fr) 28px;
      gap:10px;
      align-items:start;
      padding:12px 11px 12px 12px;
      border:1px solid rgba(151,132,255,.22);
      border-radius:18px;
      color:#fff;
      background:radial-gradient(circle at 0 0,rgba(137,111,255,.18),transparent 48%),linear-gradient(145deg,rgba(27,31,47,.97),rgba(22,27,43,.96));
      backdrop-filter:blur(26px) saturate(135%);
      -webkit-backdrop-filter:blur(26px) saturate(135%);
      box-shadow:0 22px 58px rgba(15,21,38,.28),inset 0 1px rgba(255,255,255,.08);
      animation:hlOliviaInsightIn .34s cubic-bezier(.2,.8,.2,1) both;
      transform-origin:100% 100%;
    }
    [data-olivia-context-insight="true"]:after{
      content:"";
      position:absolute;
      right:-7px;
      bottom:18px;
      width:14px;
      height:14px;
      transform:rotate(45deg);
      border-top:1px solid rgba(151,132,255,.16);
      border-right:1px solid rgba(151,132,255,.16);
      background:#171c2c;
    }
    [data-olivia-context-avatar]{
      position:relative;
      display:block;
      width:42px;
      height:42px;
      border-radius:50%;
      background:url('/olivia-avatar.svg') center/contain no-repeat;
      box-shadow:0 8px 22px rgba(89,67,181,.2);
    }
    [data-olivia-context-avatar]:after{
      content:"";
      position:absolute;
      right:0;
      bottom:0;
      width:8px;
      height:8px;
      border:2px solid #1d2234;
      border-radius:50%;
      background:#1fc76f;
      box-shadow:0 0 9px rgba(31,199,111,.5);
    }
    [data-olivia-context-insight="true"]>div{display:grid;gap:3px;min-width:0;padding-top:1px}
    [data-olivia-context-insight="true"]>div>b{font-size:12.5px;letter-spacing:-.01em}
    [data-olivia-context-insight="true"]>div>small{font-size:11px;line-height:1.38;color:rgba(235,239,248,.74)}
    [data-olivia-context-insight="true"]>div>button{
      justify-self:start;
      margin-top:5px;
      min-height:29px;
      padding:0 10px;
      border:1px solid rgba(150,132,255,.28);
      border-radius:9px;
      background:rgba(132,107,255,.13);
      color:#dcd5ff;
      font:800 10.5px inherit;
      cursor:pointer;
      transition:transform .15s ease,background .15s ease;
    }
    [data-olivia-context-insight="true"]>div>button:hover{transform:translateY(-1px);background:rgba(132,107,255,.2)}
    [data-olivia-context-insight="true"]>button{
      position:relative;
      z-index:1;
      display:grid;
      width:28px;
      height:28px;
      place-items:center;
      border:0;
      border-radius:9px;
      background:transparent;
      color:rgba(235,239,248,.62);
      font-size:18px;
      cursor:pointer;
    }
    [data-olivia-context-insight="true"]>button:hover{background:rgba(255,255,255,.07);color:#fff}
    @keyframes oliviaNudgeLifetime{
      0%{opacity:0;transform:translateX(8px) scale(.985);visibility:visible}
      8%,82%{opacity:1;transform:none;visibility:visible}
      100%{opacity:0;transform:translateX(8px) scale(.985);visibility:hidden;pointer-events:none}
    }
    @keyframes hlOliviaPresence{
      0%,100%{transform:translateY(0);filter:drop-shadow(0 8px 12px rgba(85,64,165,.08))}
      50%{transform:translateY(-1px);filter:drop-shadow(0 10px 16px rgba(85,64,165,.16))}
    }
    @keyframes hlSignalArrive{
      0%{opacity:.25;transform:translateY(6px) scale(.992);filter:saturate(.8)}
      62%{opacity:1;transform:translateY(-1px) scale(1.002);filter:saturate(1.08)}
      100%{opacity:1;transform:none;filter:none}
    }
    @keyframes hlResolvedIn{
      0%{opacity:0;transform:translateY(5px) scale(.985)}
      18%,72%{opacity:1;transform:none}
      100%{opacity:0;transform:translateY(-3px) scale(.99)}
    }
    @keyframes hlThinkingLight{
      0%,100%{opacity:.4;transform:scale(.82);box-shadow:0 0 0 4px color-mix(in srgb,#e5a52f 8%,transparent)}
      50%{opacity:1;transform:scale(1);box-shadow:0 0 0 7px color-mix(in srgb,#e5a52f 12%,transparent),0 0 17px color-mix(in srgb,#e5a52f 35%,transparent)}
    }
    @keyframes hlHealthyBreath{
      0%,100%{opacity:.72;box-shadow:0 0 8px rgba(32,168,117,.22)}
      50%{opacity:1;box-shadow:0 0 15px rgba(32,168,117,.42)}
    }
    @keyframes hlOliviaInsightIn{
      from{opacity:0;transform:translateX(10px) translateY(5px) scale(.98)}
      to{opacity:1;transform:none}
    }
    @media(max-width:640px){
      [data-olivia-context-insight="true"]{right:14px;bottom:92px;width:calc(100vw - 28px)}
      [data-olivia-context-insight="true"]:after{display:none}
    }
    @media(prefers-reduced-motion:reduce){
      div[role="status"][class*="nudge"]{
        animation:oliviaNudgeLifetimeReduced 5s linear both!important;
      }
      [class*="oliviaMark"],
      [data-workspace="dashboard"] [data-fresh="true"],
      [data-operation-resolved="true"],
      [data-live-state="loading"] [class*="operationStatus"] i,
      [class*="operationFoot"] i,
      [data-workspace="planning"] [draggable="true"],
      [data-olivia-context-insight="true"]{
        animation:none!important;
        transition:none!important;
      }
      @keyframes oliviaNudgeLifetimeReduced{
        0%,90%{opacity:1;visibility:visible}
        100%{opacity:0;visibility:hidden;pointer-events:none}
      }
    }
    @media(min-width:761px){
      [aria-label="Rooming por habitación"] article>div:nth-child(2){
        display:grid!important;
        grid-template-columns:repeat(4,minmax(0,1fr)) minmax(96px,1fr)!important;
        gap:8px!important;
        align-items:start!important;
      }
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label{
        display:grid!important;
        grid-template-rows:14px 40px!important;
        gap:5px!important;
        min-width:0!important;
        margin:0!important;
        align-items:stretch!important;
      }
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label>span:first-child{
        display:block!important;
        width:100%!important;
        height:14px!important;
        margin:0!important;
        line-height:14px!important;
        font-size:9px!important;
        letter-spacing:0!important;
        white-space:nowrap!important;
        overflow:visible!important;
        text-overflow:clip!important;
      }
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label>select,
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label>input,
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label>span:not(:first-child){
        width:100%!important;
        height:40px!important;
        min-height:40px!important;
        max-height:40px!important;
        box-sizing:border-box!important;
        margin:0!important;
      }
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label>span:not(:first-child)>select{
        width:100%!important;
        height:100%!important;
        min-width:0!important;
      }
      [aria-label="Rooming por habitación"] article>div:nth-child(2)>label:nth-child(5)>input{
        min-width:0!important;
        padding-left:8px!important;
        padding-right:8px!important;
        font-size:12px!important;
        letter-spacing:-.01em!important;
      }
    }

    /* HL visual checkpoint 2026-12-05. Presentation only; all routes and actions retained. */
    [data-theme="light"][data-sidebar]{
      --bg:#f7f5f0;--bg2:#f0eee9;--panel:rgba(255,255,255,.96);--panelSolid:#fff;
      --text:#19283d;--muted:#58687a;--line:#dce1e7;--lineStrong:#c7d0da;
      --accent:#594bd3;--accent2:#7865e7;
      background:#f5f3ef!important;
    }
    [data-theme][data-sidebar]>aside{
      --panel:#22364d;--panelSolid:#22364d;--text:#f2f6fc;--muted:#afc0d4;
      --line:#3c5066;--lineStrong:#52657b;--accent:#b7b0ff;--accent2:#a699ff;
      background:linear-gradient(160deg,#19283e,#14243a)!important;
      color:#f2f6fc!important;border-right:1px solid #34465d!important;
      box-shadow:5px 0 20px rgba(23,38,61,.10)!important;
    }
    [data-theme][data-sidebar]>aside [class*="brandName"]{color:#f5f7ff!important;text-shadow:none!important}
    [data-theme][data-sidebar]>aside [class*="propertyCard"]{background:#263b53!important;border-color:#43566e!important;color:#f2f6fc}
    [data-theme][data-sidebar]>aside [class*="propertyCard"] select{background:#1d3047!important;color:#f2f6fc!important;border-color:#52657b!important}
    [data-theme][data-sidebar]>aside select option{background:#22364d;color:#fff}
    [data-theme][data-sidebar]>aside [class*="navItem"],[data-theme][data-sidebar]>aside [class*="folderButton"]{color:#e0e9f5!important;box-shadow:none!important}
    [data-theme][data-sidebar]>aside [class*="navItem"]:hover,[data-theme][data-sidebar]>aside [class*="folderButton"]:hover{background:#2b405a!important}
    [data-theme][data-sidebar]>aside [class*="navItemActive"],[data-theme][data-sidebar]>aside [class*="folderButtonActive"]{background:#5c50d2!important;border-color:#8c83f3!important;color:#fff!important}
    [data-theme][data-sidebar]>aside [class*="navIcon"]{color:#c6d3ff!important;background:rgba(167,181,255,.14)!important;box-shadow:none!important}
    [data-theme][data-sidebar]>aside [class*="navLabel"]{color:#afc0d4!important}
    [data-theme][data-sidebar]>aside [class*="sidebarFooter"]{color:#f2f6fc!important}
    [data-theme][data-sidebar]>aside [aria-label="Ver plan"],[data-theme][data-sidebar]>aside [aria-label="Abrir panel de plataforma"]{background:#263b53!important;color:#e8edff!important;border-color:#52657b!important;box-shadow:none!important}
    [data-theme][data-sidebar]>aside [class*="flyout"]{color:var(--text)}
    [data-theme][data-sidebar]>main{min-width:0;container-name:hl-workspace;container-type:inline-size}
    [data-theme="light"][data-sidebar]>main>header{background:#fff!important;box-shadow:0 2px 8px #19283d0a!important;border-bottom:1px solid #dce1e7!important}
    [data-theme][data-sidebar]>main>header [class*="globalSearch"]{min-width:0}
    [data-theme][data-sidebar]>main>header [class*="globalSearch"]>span:nth-child(2){min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    [data-workspace="dashboard"]>section{padding-top:16px!important}
    [data-workspace="dashboard"] [class*="metricGrid"]{display:grid!important;grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:12px!important;align-items:stretch}
    [data-workspace="dashboard"] [class*="metricGrid"]>button[data-tone]{grid-column:auto!important;min-width:0!important;min-height:106px!important;height:auto;padding:13px!important;gap:10px!important;border-radius:15px!important;box-shadow:0 3px 12px #19283d09!important}
    [data-theme="light"] [data-workspace="dashboard"] [class*="metricGrid"]>button[data-tone]{background:#fff!important}
    [data-theme] [data-workspace="dashboard"] [class*="metricGrid"]>button[data-tone="violet"]{background:linear-gradient(135deg,#253b55,#19283e)!important;border-color:#344f6c!important;--tone:#aaa1ff;--muted:#d0dbea;--text:#fff;--toneBg:#394c73}
    [data-theme] [data-workspace="dashboard"] [class*="metricGrid"]>button[data-tone="emerald"]{background:linear-gradient(140deg,#e5f4ec,#f5fbf8)!important;border-color:#a8d6bf!important;--muted:#456b59;--text:#174c38}
    [data-theme="dark"] [data-workspace="dashboard"] [class*="metricGrid"]>button[data-tone="emerald"]{background:#173a32!important;border-color:#316052!important;--muted:#b4d9c7;--text:#eefaf4}
    [data-workspace="dashboard"] [class*="metricGrid"] [class*="metricBody"]{flex:1;min-width:0}
    [data-workspace="dashboard"] [class*="metricGrid"] [class*="metricBody"] :is(small,em,strong){white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere;max-width:100%}
    [data-workspace="dashboard"] [class*="metricGrid"] [class*="metricBody"] strong{font-size:clamp(23px,2.6cqw,34px)!important;line-height:1.12}
    [data-workspace="dashboard"] [class*="metricGrid"] [class*="moneyValue"]{font-size:clamp(19px,2.2cqw,28px)!important}
    [data-workspace="dashboard"] [class*="metricGrid"] [class*="metricIcon"]{width:36px;height:36px;flex:0 0 36px;border-radius:11px}
    [data-workspace="dashboard"] [class*="insightGrid"]{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,.8fr)!important;gap:12px!important}
    [data-workspace="dashboard"] [class*="insightGrid"]>article{min-width:0;grid-column:auto!important}
    [data-workspace="dashboard"] [class*="vizGrid"]{grid-template-columns:minmax(0,1.35fr) minmax(0,.65fr)!important}
    [data-workspace="dashboard"] [class*="compactTools"]{flex-wrap:wrap;overflow:visible}
    [data-theme="light"] [data-workspace="dashboard"] :is([class*="panelCard"],[class*="operationCard"],[class*="vizCard"]){background:#fff!important;box-shadow:0 3px 14px #19283d0a!important;border-radius:15px!important}
    [data-workspace="dashboard"] [class*="occupancyChart"]{min-height:172px;padding:12px}
    [data-workspace="dashboard"] [class*="barPlot"]{height:148px;gap:16px}
    [data-workspace="dashboard"] [class*="barColumn"]{height:148px;grid-template-rows:18px 96px 15px 15px}
    [data-workspace="dashboard"] [class*="barTrack"]{height:96px}
    [data-workspace="dashboard"] [class*="chartScale"]{height:110px;margin-top:13px;flex-shrink:0}
    [data-workspace="dashboard"] [class*="barPlot"]{
      background-image:repeating-linear-gradient(to bottom,var(--line) 0 1px,transparent 1px 24px);
      background-size:100% 97px;background-position:0 20px;background-repeat:no-repeat;
    }
    [data-theme="light"] [data-workspace="planning"] [class*="toolbar"]{box-shadow:none}
    [data-theme="light"] [data-workspace="planning"] [class*="monthRow"]{background:#e5edf7!important}
    [data-theme="light"] [data-workspace="planning"] [class*="months"]>div{background:#e5edf7!important;color:#294b70}
    [data-theme="light"] [data-workspace="planning"] :is([class*="weekendHead"],[class*="weekendCell"]){background:#f8f0e2!important}
    [data-theme="light"] [data-workspace="planning"] :is([class*="todayHead"],[class*="todayCell"]){background:#dceaf9!important}
    [data-theme="light"] [data-workspace="planning"] [class*="roomHead"]{color:#405b77}
    [data-workspace="planning"] [class*="filters"]{grid-template-columns:minmax(0,1.3fr) repeat(3,minmax(0,.8fr))}
    [data-workspace="planning"] [class*="filters"] label{min-width:0}
    [data-workspace="reservations"] [class*="heading"]{align-items:flex-start;flex-wrap:wrap;gap:12px}
    [data-workspace="reservations"] [class*="heading"] h1{margin:4px 0;line-height:1.15}
    [data-workspace="reservations"] [class*="heading"] [class*="tools"]{min-width:0;width:100%;flex-wrap:wrap;justify-content:flex-start}
    [data-workspace="reservations"] [class*="heading"] [class*="search"]{min-width:160px;flex:1 1 180px}
    [data-workspace="reservations"] [class*="heading"] select{min-width:0;max-width:180px}
    [data-workspace="reservations"] [class*="heading"] button{white-space:nowrap;padding-inline:10px}
    @container hl-workspace (max-width:520px){
      [data-workspace="reservations"] [class*="heading"] [class*="tools"]{display:flex}
      [data-workspace="reservations"] [class*="heading"] [class*="search"]{flex-basis:100%}
    }
    [data-workspace="reservations"] [class*="tableWrap"]{border-radius:14px}
    [data-theme="light"] [data-workspace="reservations"] [class*="table"] thead th{background:#e9eef5!important;color:#40546e!important}
    [data-workspace="reservations"] [class*="tableWrap"] table td{height:60px;padding-inline:10px}
    [data-workspace="reservations"] [class*="tableWrap"] [class*="actions"] button{white-space:nowrap;flex-shrink:0}
    [data-workspace="finance"] [class*="header"]{align-items:flex-start;flex-wrap:wrap;gap:12px}
    [data-workspace="finance"] [class*="header"]>div:first-child{min-width:0}
    [data-workspace="finance"] [class*="heroMetrics"]{grid-template-columns:repeat(4,minmax(0,1fr))}
    [data-workspace="finance"] [class*="heroMetrics"] article{min-width:0;border-radius:14px;box-shadow:none}
    [data-workspace="finance"] [class*="heroMetrics"] article b{overflow-wrap:anywhere}
    [data-theme="light"] [data-workspace="finance"] [class*="heroMetrics"] article{background:#fff!important}
    [data-theme] [data-workspace="finance"] [class*="heroMetrics"] article:nth-child(2){background:#194c45!important;color:#fff!important;--muted:#c5e7df;border-color:#32675f!important}
    [data-workspace="finance"] [class*="heroMetrics"] article:after{display:none}
    [data-theme="light"] [data-workspace="finance"] [class*="header"] small{color:#247d76!important}
    [data-workspace="housekeeping"] [class*="overview"]{grid-template-columns:repeat(4,minmax(0,1fr))}
    [data-workspace="housekeeping"] [class*="overview"] article{border-radius:13px;border-top-width:4px;min-width:0}
    [data-workspace="housekeeping"] [class*="overview"] article[data-tone="red"]{border-top-color:#be5353}
    [data-workspace="housekeeping"] [class*="overview"] article[data-tone="orange"]{border-top-color:#c57638}
    [data-workspace="housekeeping"] [class*="overview"] article[data-tone="yellow"]{border-top-color:#c4a16b}
    [data-workspace="housekeeping"] [class*="overview"] article[data-tone="green"]{border-top-color:#247d76}
    [data-theme="light"] [data-workspace="housekeeping"] [class*="header"] small{color:#247d76!important}
    [data-workspace="housekeeping"] [class*="stats"]{grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr))}
    [data-workspace="housekeeping"] [class*="roomGrid"]{grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr))}
    [data-workspace="housekeeping"] [class*="header"]{flex-wrap:wrap;align-items:flex-start}
    [data-workspace="housekeeping"] [class*="toolbar"] label{min-width:0;max-width:100%}
    @container hl-workspace (max-width:1380px){
      [data-workspace="dashboard"] [class*="metricGrid"]{grid-template-columns:repeat(3,minmax(0,1fr))!important}
      [data-workspace="dashboard"] [class*="insightGrid"]{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      [data-workspace="dashboard"] [class*="insightGrid"]>[class*="operationCard"]{grid-column:1/-1!important}
    }
    @container hl-workspace (max-width:820px){
      [data-workspace="dashboard"] [class*="metricGrid"],[data-workspace="finance"] [class*="heroMetrics"],[data-workspace="housekeeping"] [class*="overview"]{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      [data-workspace="dashboard"] :is([class*="insightGrid"],[class*="vizGrid"]){grid-template-columns:minmax(0,1fr)!important}
      [data-workspace="dashboard"] [class*="insightGrid"]>article{grid-column:auto!important}
      [data-workspace="planning"] [class*="filters"]{grid-template-columns:repeat(2,minmax(0,1fr))}
    }
    @container hl-workspace (max-width:430px){
      [data-workspace="dashboard"] [class*="metricGrid"],[data-workspace="finance"] [class*="heroMetrics"]{grid-template-columns:minmax(0,1fr)!important}
      [data-workspace="planning"] [class*="filters"]{grid-template-columns:minmax(0,1fr)}
    }
    @media(min-width:641px) and (max-width:1180px){
      [data-theme][data-sidebar]>main>header{grid-template-columns:minmax(100px,150px) minmax(0,1fr) auto!important;gap:6px}
      [data-theme][data-sidebar]>main>header [class*="globalSearch"] kbd{display:none}
    }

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
    [data-theme][data-sidebar]>aside [class*="navItemCompact"][class*="navItemActive"]>[class*="navIcon"]{color:#fff!important}
    [data-theme][data-sidebar]>aside [class*="brandBlockCompact"] [class*="brandButton"]>span{
      display:grid!important;place-items:center!important;width:36px;height:36px;flex:none;
    }
    [data-theme][data-sidebar]>aside [class*="navScrollCompact"]{min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin}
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
  `}</style></>
}
