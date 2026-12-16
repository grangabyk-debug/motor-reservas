"use client"
import ReservationsWorkspaceBase from"./ReservationsWorkspaceBase"
export default function ReservationsWorkspace(props){return <ReservationsWorkspaceBase key={String(props.propertyId??"")} {...props}/>}
