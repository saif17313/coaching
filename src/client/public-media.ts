/** Responsive URLs for published CMS images (served resized as WebP by /api/v1/public/media/<id>/w/<width>). */
const WIDTHS=[320,480,640,800,960,1280,1920];
export const mediaAt=(id:string,width:number)=>`/api/v1/public/media/${id}/w/${WIDTHS.find(w=>w>=width)??1920}`;
export const mediaSrcSet=(id:string,max=1920)=>WIDTHS.filter(w=>w<=max).map(w=>`/api/v1/public/media/${id}/w/${w} ${w}w`).join(', ');
