import {welcomeSmsRoute} from '@/server/sms/production-sms';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request,{params}:{params:Promise<{studentId:string}>}){return welcomeSmsRoute(request,(await params).studentId);}
