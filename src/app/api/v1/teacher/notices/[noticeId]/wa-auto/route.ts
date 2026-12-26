import {noticeWaAutoRoute} from '@/server/sms/production-sms';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;
export async function GET(request:Request,{params}:{params:Promise<{noticeId:string}>}){return noticeWaAutoRoute(request,(await params).noticeId);}
export async function POST(request:Request,{params}:{params:Promise<{noticeId:string}>}){return noticeWaAutoRoute(request,(await params).noticeId);}
