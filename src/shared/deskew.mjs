/**
 * Estimates the tilt of a photographed text page (projection-profile method; no OpenCV).
 * Input: grayscale pixels (0–255) of a downscaled image. Returns the angle in degrees by which the content is
 * rotated counter-clockwise (positive) — rotate by the negative of it to straighten. Range ±maxDeg.
 */
export function estimateSkew(gray,width,height,{maxDeg=10,threshold}={}){
 if(!gray||width<20||height<20)return 0;
 let sum=0;for(let i=0;i<gray.length;i++)sum+=gray[i];
 const th=threshold??Math.min(200,sum/gray.length-40);
 const xs=[],ys=[];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(gray[y*width+x]<th){xs.push(x);ys.push(y);}
 if(xs.length<200)return 0;
 // Subsample dark pixels for speed on large pages.
 const step=Math.max(1,Math.floor(xs.length/60000));
 const cx=width/2,cy=height/2,bins=new Float64Array(Math.ceil(height*1.6)+4),off=Math.floor(height*0.3)+2;
 const score=deg=>{
  const t=Math.tan(deg*Math.PI/180);bins.fill(0);
  for(let i=0;i<xs.length;i+=step){const yy=Math.round((ys[i]-cy)+(xs[i]-cx)*t+cy)+off;if(yy>=0&&yy<bins.length)bins[yy]++;}
  let s=0;for(let i=1;i<bins.length;i++){const d=bins[i]-bins[i-1];s+=d*d;}return s;
 };
 let best=0,bestScore=-1;
 for(let a=-maxDeg;a<=maxDeg+1e-9;a+=0.5){const s=score(a);if(s>bestScore){bestScore=s;best=a;}}
 for(let a=best-0.5;a<=best+0.5+1e-9;a+=0.1){const s=score(a);if(s>bestScore){bestScore=s;best=a;}}
 return Math.round(best*10)/10;
}
