export function quickBlockDecision(request,range,{busy=false,blocked=false}={}){
 if(!request||!range||request.range!==range||busy)return"ignore";
 if(blocked)return"conflict";
 if(!Array.isArray(range.roomIds)||!range.roomIds.length||!range.start||!range.end||range.start>=range.end)return"ignore";
 return"open";
}
