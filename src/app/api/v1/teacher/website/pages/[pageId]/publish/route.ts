import {withPublicRefresh} from '@/server/website/public-cache';
import {cmsRoute} from '@/server/http/production-cms-core';
export const POST=withPublicRefresh(cmsRoute('publish'));
