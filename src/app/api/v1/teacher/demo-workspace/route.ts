export const dynamic='force-dynamic';
const retired=()=>Response.json({success:false,error:{code:'FEATURE_REMOVED'}},{status:410,headers:{'Cache-Control':'no-store'}});
export const GET=retired;
export const POST=retired;
