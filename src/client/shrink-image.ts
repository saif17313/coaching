/**
 * Shrinks a large JPEG/WebP photo in the browser before upload (longest side 1600 px, JPEG quality 0.82).
 * Keeps storage small (Supabase free plan: 1 GB) and lets phone photos over 4 MB be uploaded.
 * PNG/AVIF and small files are returned unchanged (PNG may need transparency).
 */
export async function shrinkImage(file:File,maxSide=1600,quality=0.82):Promise<File>{
 if(!['image/jpeg','image/webp'].includes(file.type)||file.size<=350*1024||typeof createImageBitmap!=='function')return file;
 try{
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx){bitmap.close();return file;}
  ctx.drawImage(bitmap,0,0,width,height);bitmap.close();
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
  if(!blob||blob.type!=='image/jpeg'||blob.size>=file.size)return file;
  return new File([blob],file.name.replace(/\.[a-z0-9]+$/i,'')+'.jpg',{type:'image/jpeg',lastModified:Date.now()});
 }catch{return file;}
}
