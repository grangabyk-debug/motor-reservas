// Query order in PmsNotificationCenter. Include both read lists for every event.
const groups = {
  hotel_operational_notifications:[0,2,8],
  reservas:[0,2,3,4,8,9],
  pagos:[2,3,9],
  habitaciones:[2,4],
  hotel_maintenance_tickets:[4,5],
  hotel_withdrawal_requests:[6]
}
export function notificationIndexes(tables){
  const indexes=new Set([1,7])
  for(const table of tables){
    if(!Object.hasOwn(groups,table))return null
    for(const i of groups[table])indexes.add(i)
  }
  return indexes
}
