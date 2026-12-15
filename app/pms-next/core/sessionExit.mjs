// Never redirect on a rejected sign-out; preserve drafts until authentication confirms success.
export async function performSignOut({confirm,signOut,onSuccess}){
 if(!await confirm())return false;
 const result=await signOut();
 if(!result||result.error)throw result?.error||Error("No se pudo cerrar la sesión.");
 onSuccess();
 return true;
}
