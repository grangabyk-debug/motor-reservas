export {reservationEvents as buildReservationAlerts} from "./shiftAlerts.mjs"
export const isBookingNew=row=>String(row?.event_type||"").toLowerCase()==="booking_new"
