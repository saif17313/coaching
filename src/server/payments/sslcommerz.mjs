// SSLCommerz (Bangladesh payment gateway: bKash, Nagad, Rocket, cards, net banking).
// Env: SSLCZ_STORE_ID, SSLCZ_STORE_PASSWORD, SSLCZ_SANDBOX=true|false. Off until both credentials are set.
// The browser never decides anything: every success/IPN is re-validated server-to-server with the validation API.

export function sslConfig(env){
 const ready=Boolean(env.SSLCZ_STORE_ID&&env.SSLCZ_STORE_PASSWORD);
 const sandbox=String(env.SSLCZ_SANDBOX??'true').toLowerCase()!=='false';
 const host=sandbox?'https://sandbox.sslcommerz.com':'https://securepay.sslcommerz.com';
 return {ready,sandbox,init:host+'/gwprocess/v4/api.php',validate:host+'/validator/api/validationserverAPI.php'};
}
const taka=minor=>(Number(minor)/100).toFixed(2);
const TRAN=/^BM[0-9A-Z]{10,30}$/;

/** Opens a gateway session. @returns {Promise<{url:string}|{error:string}>} */
export async function sslInit({tranId,amountMinor,name,phone,email,address,product,origin},{env=process.env,fetchImpl=fetch}={}){
 const cfg=sslConfig(env);if(!cfg.ready)return {error:'GATEWAY_NOT_CONFIGURED'};
 if(!TRAN.test(tranId))return {error:'INVALID_TRANSACTION'};
 const back=`${origin}/api/payments/sslcommerz/return`;
 const body=new URLSearchParams({store_id:env.SSLCZ_STORE_ID,store_passwd:env.SSLCZ_STORE_PASSWORD,total_amount:taka(amountMinor),currency:'BDT',tran_id:tranId,
  success_url:`${back}?result=success`,fail_url:`${back}?result=fail`,cancel_url:`${back}?result=cancel`,ipn_url:`${origin}/api/payments/sslcommerz/ipn`,
  cus_name:String(name||'Student').slice(0,50),cus_email:email||'no-reply@example.invalid',cus_add1:String(address||'Bangladesh').slice(0,50),cus_city:'Dhaka',cus_country:'Bangladesh',cus_phone:phone||'01700000000',
  shipping_method:'NO',product_name:String(product||'Coaching fee').slice(0,100),product_category:'Education',product_profile:'non-physical-goods',num_of_item:'1'});
 try{
  const r=await fetchImpl(cfg.init,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  const j=await r.json().catch(()=>null);
  if(j?.status==='SUCCESS'&&typeof j.GatewayPageURL==='string'&&/^https:\/\/[a-z0-9.-]*sslcommerz\.com\//i.test(j.GatewayPageURL))return {url:j.GatewayPageURL};
  return {error:'GATEWAY_REJECTED'};
 }catch{return {error:'GATEWAY_UNREACHABLE'};}
}

/** Server-to-server validation of a val_id. Returns the facts to record, or null when it cannot be trusted. */
export async function sslValidate(valId,{env=process.env,fetchImpl=fetch}={}){
 const cfg=sslConfig(env);if(!cfg.ready||typeof valId!=='string'||!/^[A-Za-z0-9_-]{4,100}$/.test(valId))return null;
 const u=new URL(cfg.validate);u.search=new URLSearchParams({val_id:valId,store_id:env.SSLCZ_STORE_ID,store_passwd:env.SSLCZ_STORE_PASSWORD,format:'json',v:'1'}).toString();
 try{
  const r=await fetchImpl(u,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});const j=await r.json().catch(()=>null);
  if(!j||!TRAN.test(String(j.tran_id??'')))return null;
  const valid=(j.status==='VALID'||j.status==='VALIDATED')&&j.currency_type==='BDT'&&j.currency==='BDT';
  const amountMinor=Math.round(Number(j.currency_amount??j.amount)*100);
  return {tranId:j.tran_id,valid:valid&&Number.isFinite(amountMinor),amountMinor:Number.isFinite(amountMinor)?amountMinor:-1,valId,bankTranId:String(j.bank_tran_id??'').slice(0,100),cardType:String(j.card_type??'').slice(0,60)};
 }catch{return null;}
}
