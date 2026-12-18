import { NextResponse } from "next/server"
import {channelFailure, requirePropertyRole} from "../../../../../lib/channexServer"
import {ensureHub,provisionInventoryModel} from "../../../../../lib/channelProvision"
export const runtime = "nodejs"
export async function POST(request) {
  let db
  let propertyId
  try {
    const body = await request.json().catch(() => ({}))
    propertyId = body?.property_id
    if (!propertyId) return NextResponse.json({ error: "Falta property_id." }, { status: 400 })

    const auth = await requirePropertyRole(request, propertyId)
    db = auth.db
    const { data: settingsRow, error: settingsError } = await auth.viewer
      .from("property_settings")
      .select("settings")
      .eq("property_id", propertyId)
      .maybeSingle()
    if (settingsError) throw settingsError

    const hub = await ensureHub(db, auth.user, auth.property, settingsRow?.settings || {})
    const model = await provisionInventoryModel(db, auth.viewer, propertyId, hub, settingsRow?.settings || {})
    const diagnostics = {
      ...(hub.diagnostics || {}),
      ...model,
      prepared_at: new Date().toISOString(),
    }
    const { data: updatedHub, error: updateError } = await db
      .from("hotel_channel_hubs")
      .update({ status: ["active","paused"].includes(hub.status)?hub.status:"staging", diagnostics, last_error: null, updated_at: new Date().toISOString() })
      .eq("id", hub.id)
      .select("*")
      .single()
    if (updateError) throw updateError

    return NextResponse.json({ model })
  } catch (error) {
    return channelFailure(error)
  }
}
