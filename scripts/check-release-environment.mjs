import{validateReleaseEnv}from"./release-environment.mjs";
const problem=validateReleaseEnv(process.env);
if(problem){console.error("Release environment: "+problem);process.exit(1);}
console.log("Release environment guard OK");
