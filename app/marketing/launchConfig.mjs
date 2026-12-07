// El lanzamiento es explícito y requiere un canal comercial real configurado.
export function getPublicLaunchConfig(env=process.env){
  const email=String(env.HL_SALES_EMAIL||"").trim();
  if(env.HL_PUBLIC_LAUNCH_ENABLED!=="1"||email.length>254||! /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(email))return null;
  return {email};
}
