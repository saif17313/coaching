/**
 * Browser image helpers for question images and Smart Scan. Re-encoding through a canvas applies the photo's
 * orientation and drops EXIF/GPS metadata. Nothing leaves the device except an explicit upload of a final
 * JPEG/PNG to the private question-media store.
 */
export const ACCEPTED=['image/jpeg','image/png','image/webp'];
export type Loaded={bitmap:ImageBitmap;width:number;height:number;name:string;size:number};

export async function loadImageFile(file:File,{maxMb=12,maxMegapixels=24}:{maxMb?:number;maxMegapixels?:number}={}):Promise<Loaded>{
 if(!ACCEPTED.includes(file.type))throw new Error('Choose a JPG, PNG or WebP image.');
 if(file.size>maxMb*1024*1024)throw new Error(`This photo is larger than ${maxMb} MB.`);
 let bitmap:ImageBitmap;
 try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{throw new Error('This file could not be read as an image.');}
 if(bitmap.width<200||bitmap.height<200){bitmap.close();throw new Error('This image is too small to read. Take a closer photo.');}
 if(bitmap.width*bitmap.height>maxMegapixels*1e6){bitmap.close();throw new Error(`This photo is larger than ${maxMegapixels} megapixels. Use a lower camera resolution.`);}
 return {bitmap,width:bitmap.width,height:bitmap.height,name:file.name,size:file.size};
}

export function canvasOf(w:number,h:number){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;}

/** Crop a region (in source pixels) from any drawable into a new canvas, optionally scaled down. */
export function cropTo(src:CanvasImageSource,sx:number,sy:number,sw:number,sh:number,maxDim=2400){
 const scale=Math.min(1,maxDim/Math.max(sw,sh)),c=canvasOf(sw*scale,sh*scale);
 const g=c.getContext('2d')!;g.imageSmoothingQuality='high';g.drawImage(src,sx,sy,sw,sh,0,0,c.width,c.height);return c;
}

/** Re-encodes for upload: JPEG for photos, PNG for line drawings; shrinks until under the size limit. */
export async function encodeForUpload(canvas:HTMLCanvasElement,{maxKb=600,png=false,maxDim=1600}:{maxKb?:number;png?:boolean;maxDim?:number}={}):Promise<Blob>{
 let c=canvas;
 if(Math.max(c.width,c.height)>maxDim)c=cropTo(c,0,0,c.width,c.height,maxDim);
 const blob=(type:string,q?:number)=>new Promise<Blob>((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('Image encoding failed.')),type,q));
 if(png){const b=await blob('image/png');if(b.size<=maxKb*1024)return b;}
 for(const q of [0.88,0.8,0.7,0.6]){const b=await blob('image/jpeg',q);if(b.size<=maxKb*1024)return b;}
 for(let i=0;i<4;i++){c=cropTo(c,0,0,c.width,c.height,Math.round(Math.max(c.width,c.height)*0.75));const b=await blob('image/jpeg',0.7);if(b.size<=maxKb*1024)return b;}
 throw new Error('The image is still too large after compression. Crop it smaller.');
}

/** Uploads a final JPEG/PNG to private question storage and returns its media id. */
export async function uploadQuestionImage(blob:Blob,alt:string):Promise<{id:string;width:number;height:number}>{
 if(!['image/jpeg','image/png'].includes(blob.type))throw new Error('Only JPEG or PNG can be stored.');
 const id=crypto.randomUUID();
 const r=await fetch('/api/v1/teacher/questions/media',{method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':blob.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':id,'x-media-alt':encodeURIComponent(alt.slice(0,200))},body:blob});
 const body=await r.json().catch(()=>null) as {success?:boolean;data?:{id:string;width:number;height:number};error?:{code?:string}}|null;
 if(!r.ok||!body?.success||!body.data)throw new Error(body?.error?.code==='WRITE_SERVICE_UNAVAILABLE'?'Saving is temporarily unavailable.':'The image could not be uploaded.');
 return body.data;
}

/** Image enhancement for OCR on a canvas (grayscale, brightness/contrast, optional threshold). */
export function enhance(src:CanvasImageSource,w:number,h:number,{rotate=0,skew=0,brightness=0,contrast=0,gray=true,threshold=false}:{rotate?:number;skew?:number;brightness?:number;contrast?:number;gray?:boolean;threshold?:boolean}){
 const turn=((rotate%360)+360)%360,swap=turn===90||turn===270;
 const rad=(skew*Math.PI)/180,cw=swap?h:w,ch=swap?w:h;
 const ow=Math.abs(cw*Math.cos(rad))+Math.abs(ch*Math.sin(rad)),oh=Math.abs(cw*Math.sin(rad))+Math.abs(ch*Math.cos(rad));
 const c=canvasOf(ow,oh),g=c.getContext('2d',{willReadFrequently:true})!;
 g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.translate(c.width/2,c.height/2);g.rotate(rad+(turn*Math.PI)/180);g.drawImage(src,-w/2,-h/2,w,h);g.setTransform(1,0,0,1,0,0);
 if(gray||brightness||contrast||threshold){
  const img=g.getImageData(0,0,c.width,c.height),d=img.data,k=(259*(contrast+255))/(255*(259-contrast));
  for(let i=0;i<d.length;i+=4){let r=d[i],gg=d[i+1],b=d[i+2];
   if(gray){const y=0.299*r+0.587*gg+0.114*b;r=gg=b=y;}
   r=k*(r-128)+128+brightness;gg=k*(gg-128)+128+brightness;b=k*(b-128)+128+brightness;
   if(threshold){const y=(r+gg+b)/3>=150?255:0;r=gg=b=y;}
   d[i]=Math.max(0,Math.min(255,r));d[i+1]=Math.max(0,Math.min(255,gg));d[i+2]=Math.max(0,Math.min(255,b));}
  g.putImageData(img,0,0);
 }
 return c;
}

/** Rough sharpness score (variance of a Laplacian on a small grayscale copy). Low values suggest a blurry photo. */
export function sharpness(src:CanvasImageSource,w:number,h:number){
 const s=Math.min(1,480/Math.max(w,h)),c=canvasOf(w*s,h*s),g=c.getContext('2d',{willReadFrequently:true})!;g.drawImage(src,0,0,c.width,c.height);
 const {data}=g.getImageData(0,0,c.width,c.height),W=c.width,H=c.height,y=new Float32Array(W*H);
 for(let i=0;i<W*H;i++)y[i]=0.299*data[i*4]+0.587*data[i*4+1]+0.114*data[i*4+2];
 let sum=0,sq=0,n=0;for(let r=1;r<H-1;r++)for(let x=1;x<W-1;x++){const i=r*W+x;const l=4*y[i]-y[i-1]-y[i+1]-y[i-W]-y[i+W];sum+=l;sq+=l*l;n++;}
 const mean=sum/n;return sq/n-mean*mean;
}
