import type {MetadataRoute} from 'next';
import {siteOrigin} from '@/server/website/site-origin';
/** Search engines may read the public website; the portal, APIs and private previews stay out. */
export default function robots():MetadataRoute.Robots{
 return {rules:[{userAgent:'*',allow:'/',disallow:['/portal','/api/','/exams','/verify','/share']}],sitemap:`${siteOrigin()}/sitemap.xml`};
}
