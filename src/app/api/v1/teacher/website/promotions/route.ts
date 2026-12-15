import {withPublicRefresh} from '@/server/website/public-cache';
import {teacherPromotionsRoute} from '@/server/http/production-promotions';
export const runtime='nodejs';
export const GET=teacherPromotionsRoute;
export const POST=withPublicRefresh(teacherPromotionsRoute);
