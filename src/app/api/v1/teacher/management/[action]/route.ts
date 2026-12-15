import {withPublicRefresh} from '@/server/website/public-cache';
import {managementCommand,managementRead} from '@/server/http/management-route';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=managementRead('teacher');
// Website-visible commands (courses shown on the site, review approval) clear the public page cache.
const WEBSITE_ACTIONS=new Set(['batch-website','review-decide','batch-write','fee-rule']);
export const POST=withPublicRefresh(managementCommand,async(context:{params:Promise<{action:string}>})=>WEBSITE_ACTIONS.has((await context.params).action));
