// The database RPC remains the security authority; this gates mounting private UI.
export async function platformAdminAccess(client) {
  try {
    const {data,error}=await client.auth.getUser();
    if(!data?.user?.id)return "login";
    if(error)return "denied";
    const result=await client.rpc("hl_is_platform_admin");
    return !result.error&&result.data===true?"allowed":"denied";
  } catch {
    return "denied";
  }
}

// Default destination follows verified database authorization, not editable profile metadata.
export async function platformLoginDestination(client,explicitNext="",internalQa=false){
  if(explicitNext)return explicitNext;
  if(internalQa)return "/pms-next";
  return (await platformAdminAccess(client))==="allowed"?"/pms-admin":"/pms-next";
}
