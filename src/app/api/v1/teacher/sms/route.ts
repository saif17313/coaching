import {smsAdminRoute} from '@/server/sms/production-sms';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=smsAdminRoute;
export const POST=smsAdminRoute;
