/** Responsive URLs for published CMS images (served resized as WebP by /api/v1/public/media/<id>/w/<width>). */
const WIDTHS=[320,480,640,800,960,1280,1920];
const fit=(width:number)=>WIDTHS.find(w=>w>=width)??1920;

/**
 * Cloudinary (owner, 2026-12-14): when NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_SITE_ORIGIN are set, published
 * website images are delivered through Cloudinary "fetch" (global CDN, automatic AVIF/WebP and quality, resizing).
 * The originals stay in Supabase Storage; only images already public on the website pass through Cloudinary
 * (Student photos and ID cards never do). Without the two settings nothing changes.
 */
const CLOUD=(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME??'').trim();
const SITE=(process.env.NEXT_PUBLIC_SITE_ORIGIN??'').trim().replace(/\/$/,'');
export const cloudinaryOn=/^[a-z0-9_-]{1,64}$/i.test(CLOUD)&&/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(SITE);
export function cloudinaryUrl(id:string,width:number,{cloud=CLOUD,site=SITE}:{cloud?:string;site?:string}={}){
 const w=fit(width);
 // The source is the site's own 1920px WebP (small, already public); Cloudinary resizes and picks the best format.
 return `https://res.cloudinary.com/${cloud}/image/fetch/f_auto,q_auto,c_limit,w_${w}/${site}/api/v1/public/media/${id}/w/1920`;
}
export const mediaAt=(id:string,width:number)=>cloudinaryOn?cloudinaryUrl(id,width):`/api/v1/public/media/${id}/w/${fit(width)}`;
export const mediaSrcSet=(id:string,max=1920)=>WIDTHS.filter(w=>w<=max).map(w=>`${mediaAt(id,w)} ${w}w`).join(', ');
