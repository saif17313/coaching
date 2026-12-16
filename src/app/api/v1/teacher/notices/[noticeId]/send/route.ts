import {noticeSendRoute} from '@/server/sms/production-sms';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:Request,{params}:{params:Promise<{noticeId:string}>}){return noticeSendRoute(request,(await params).noticeId);}
