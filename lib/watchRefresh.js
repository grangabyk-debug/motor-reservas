import { supabase } from "./supabase"
import { createRefreshBus } from "./refreshBus.mjs"

export const watchRefresh = createRefreshBus(supabase)
