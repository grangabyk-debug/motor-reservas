// Signals carry only a topic. Each reader reloads under its own authenticated RLS.
export function createRefreshBus(client, env = globalThis) {
  const listeners = new Set()
  let channel, online = false, generation = 0, retry, peer, uid, auth
  const otherChecks = new Map()
  const now = () => env.Date.now()
  function dispatch(topic) {
    for (const item of listeners) if (!topic || item.topic === topic) item.schedule()
  }
  function identify(user) {
    if (uid === user) return
    uid = user
    peer?.close()
    peer = null
    otherChecks.clear()
    if (!uid || !env.BroadcastChannel) return
    try {
      peer = new env.BroadcastChannel("hl-refresh-v1-" + uid)
      peer.onmessage = ({data}) => {
        if (typeof data === "string" && [...listeners].some(i => i.topic === data))
          otherChecks.set(data, now())
      }
    } catch { /* independent reconciliation when channels are unavailable */ }
  }
  function status(connected) {
    if (online === connected) { if(connected) dispatch(); return }
    online = connected
    for (const item of listeners) item.arm()
    dispatch()
  }
  async function connect() {
    const id = ++generation
    env.clearTimeout(retry)
    if (channel) client.removeChannel(channel).catch(()=>{})
    const failed = () => {
      if (id !== generation) return
      status(false)
      env.clearTimeout(retry)
      retry = env.setTimeout(connect, 30000)
    }
    try {
      const {error} = await client.from("hl_refresh_signals").select("topic").limit(1)
      if (generation !== id) return
      if (error) { failed(); return }
      channel = client.channel("hl-refresh-v1-" + id)
      channel.on("postgres_changes", {event:"*", schema:"public", table:"hl_refresh_signals"}, event => {
        if (generation === id && event.new?.topic) dispatch(event.new.topic)
      }).subscribe(state => {
        if (generation !== id) return
        if (state === "SUBSCRIBED") {
          env.clearTimeout(retry)
          status(true)
        } else if (["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(state)) failed()
      })
    } catch { failed() }
  }
  function resume() {
    if (env.document.visibilityState === "visible") dispatch()
  }
  function recover() {
    if (!online) connect()
    dispatch()
  }
  function offline() { status(false) }
  function start() {
    env.addEventListener("focus", resume)
    env.addEventListener("online", recover)
    env.addEventListener("offline", offline)
    env.addEventListener("pageshow", recover)
    env.document.addEventListener("visibilitychange", resume)
    auth = client.auth.onAuthStateChange((_, session) => identify(session?.user?.id)).data.subscription
    connect()
  }
  function stop() {
    generation++
    env.clearTimeout(retry)
    env.removeEventListener("focus", resume)
    env.removeEventListener("online", recover)
    env.removeEventListener("offline", offline)
    env.removeEventListener("pageshow", recover)
    env.document.removeEventListener("visibilitychange", resume)
    auth?.unsubscribe()
    identify(null)
    if (channel) client.removeChannel(channel).catch(()=>{})
    channel = null
    online = false
  }
  return function watch(topic, reload, fallbackMs, syncMs = 60000) {
    let timer, pending, busy = false, queued = false, last = now()
    async function run() {
      pending = null
      if (!listeners.has(item)) return
      if (busy) { queued = true; return }
      busy = true
      try {
        await reload()
        last = now()
      } catch { /* next event or reconciliation retries */ }
      finally {
        busy = false
        if (queued && listeners.has(item)) { queued = false; item.schedule() }
      }
    }
    const item = {
      topic,
      schedule() {
        if (pending == null) pending = env.setTimeout(run, 80)
      },
      arm() {
        env.clearInterval(timer)
        timer = env.setInterval(() => {
          if (online) {
            // Peers only suppress redundant background timers, never events or recovery.
            if (env.document.visibilityState === "hidden" && now()-last < 3*syncMs &&
                now()-(otherChecks.get(topic) ?? -Infinity) < syncMs*0.95) return
            try { peer?.postMessage(topic) } catch {}
          }
          item.schedule()
        }, online ? syncMs : fallbackMs)
      }
    }
    listeners.add(item)
    item.arm()
    if (listeners.size === 1) start()
    return () => {
      if (!listeners.delete(item)) return
      env.clearInterval(timer)
      env.clearTimeout(pending)
      if (!listeners.size) stop()
    }
  }
}
