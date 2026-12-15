"use client"
import PlanningCalendarCore from"./PlanningCalendarCore"
export default function PlanningCalendar(props){
 return <div className="hlPlanningCalendarHost"><style>{`.hlPlanningCalendarHost{flex:1;min-height:0;width:100%;display:flex;flex-direction:column;overflow:hidden}.hlPlanningCalendarHost>div{flex:1;min-height:0;width:100%}.hlPlanningCalendarHost>div>div:first-child{scrollbar-gutter:stable}`}</style><PlanningCalendarCore {...props}/></div>
}
