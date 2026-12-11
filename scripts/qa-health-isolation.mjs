// Offline health-center isolation test using the actual checked-out load function.
import {readFileSync} from "node:fs";
async function testHealth(source) {
  const start=source.indexOf("  const load=useCallback(async(silent=false)=>{");
  const end=source.indexOf("\n  useEffect(()=>{if(open)load();",start);
  if(start<0||end<0)throw Error("Health load not found");
  const code=source.slice(start,end)+"\nreturn load;";
  function run(enabled=[],responses={}) {
    const queries=[],state={},readSequence={current:0};
    const setters=["Error","Loading","ModuleErrors","ModulePending","Hub","Notices","ChannelStates","Engine","Website","PaymentConnection","Payments","Reservations","LastReadAt"];
    const supabase={from(table) {
      queries.push(table);
      const q={};
      for(const method of ["select","eq","gte","order","limit","maybeSingle"])q[method]=()=>q;
      q.then=(resolve,reject)=>Promise.resolve(Object.hasOwn(responses,table)?responses[table]:{data:[],error:null}).then(resolve,reject);
      return q;
    }};
    const names=["propertyId","open","readSequence","useCallback","channelEnabled","websiteEnabled","paymentsEnabled","supabase"];
    const vals=["hotel",true,readSequence,fn=>fn,enabled.includes("channel"),enabled.includes("engine"),enabled.includes("payments"),supabase];
    for(const k of setters){names.push("set"+k);vals.push(v=>{state[k]=v;});}
    const load=new Function(...names,code)(...vals);
    return {load,queries,state,readSequence};
  }
  const check=(v,msg)=>{if(!v)throw Error(msg)};
  const flush=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
  let h=run();await h.load();await flush();
  check(h.queries.length===2&&h.queries.includes("reservas")&&h.queries.includes("pagos"),"Basic queried optional sources");
  check(h.state.Error===""&&h.state.Loading===false,"Core failed in basic");
  let resolve;const pending=new Promise(r=>{resolve=r;});
  h=run(["channel"],{hotel_channel_hubs:pending});
  await h.load();check(h.state.Loading===false&&h.state.ModulePending===true&&!!h.state.LastReadAt,"Optional latency blocked core");
  resolve({data:null,error:null});await flush();check(h.state.ModulePending===false,"Pending module not completed");
  h=run(["channel","engine","payments"],{hotel_channel_hubs:{data:null,error:{message:"channel down"}},hotel_websites:{data:null,error:{message:"web down"}},hotel_payment_connections:{data:null,error:{message:"payments down"}}});
  await h.load();await flush();check(h.state.Error===""&&!!h.state.LastReadAt,"Optional error poisoned core");
  check(h.state.ModuleErrors.channel==="channel down"&&h.state.ModuleErrors.engine==="web down"&&h.state.ModuleErrors.payments==="payments down","Module errors not separated");
  h=run(["engine"],{reservas:{data:null,error:{message:"core down"}}});await h.load();await flush();
  check(h.state.Error==="core down"&&!h.state.LastReadAt,"Core failure not detected");
  let resolveOld;const pendingOld=new Promise(r=>{resolveOld=r;});
  h=run(["channel"],{hotel_channel_hubs:pendingOld});await h.load();
  h.readSequence.current++;resolveOld({data:{id:"old"},error:null});await flush();check(!h.state.Hub,"Stale module result applied");
  return {cases:5,passed:5};
}
console.log(JSON.stringify(await testHealth(readFileSync(new URL("../app/pms-next/features/operations/HealthCenterPanel.jsx",import.meta.url),"utf8")),null,2));
