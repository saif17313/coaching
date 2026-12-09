import {sslReturnRoute} from '@/server/payments/production-online-payments';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=sslReturnRoute;
export const POST=sslReturnRoute;
