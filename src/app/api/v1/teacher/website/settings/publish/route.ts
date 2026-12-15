import {withPublicRefresh} from '@/server/website/public-cache';
import {cmsSettingsRoute} from '@/server/http/production-cms-settings-navigation';
export const POST=withPublicRefresh(cmsSettingsRoute('settingsPublish'));
