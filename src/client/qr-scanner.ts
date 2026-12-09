/**
 * Camera QR scanning for staff screens. Uses the browser's BarcodeDetector when available and lazily loads
 * jsQR (Apache-2.0) otherwise. Nothing is sent anywhere: decoding happens on the device. Always call stop()
 * (the hook does it on unmount) so the camera light turns off when the screen closes.
 */
type Detector={detect:(source:CanvasImageSource)=>Promise<{rawValue:string}[]>};
type DetectorCtor=new(options:{formats:string[]})=>Detector;

export type ScannerHandle={stop:()=>void};
export type ScannerError='NO_CAMERA'|'PERMISSION_DENIED'|'INSECURE_CONTEXT'|'CAMERA_FAILED';

export function cameraErrorText(code:ScannerError){
 return {NO_CAMERA:'No camera was found on this device. Use the roster or type the Student ID instead.',
  PERMISSION_DENIED:'Camera permission was denied. Allow camera access in the browser settings, or use the roster instead.',
  INSECURE_CONTEXT:'The camera only works on a secure (https) address.',
  CAMERA_FAILED:'The camera could not be started. Close other apps using the camera and try again.'}[code];
}

/** Extracts a Student ID token from a scanned value: the card URL /verify/student/<token> or a bare token. */
export function studentTokenFrom(value:string):string|null{
 const text=value.trim();
 const m=/\/verify\/student\/([A-Za-z0-9_-]{40,64})(?:[/?#]|$)/.exec(text);if(m)return m[1];
 return /^[A-Za-z0-9_-]{40,64}$/.test(text)?text:null;
}
/** Extracts a paper-set token from /exams/sets/verify/<token>. */
export function paperTokenFrom(value:string):string|null{
 const text=value.trim();
 const m=/\/exams\/sets\/verify\/([A-Za-z0-9_-]{40,64})(?:[/?#]|$)/.exec(text);if(m)return m[1];
 return /^[A-Za-z0-9_-]{40,64}$/.test(text)?text:null;
}

export async function startScanner(video:HTMLVideoElement,onValue:(value:string)=>void,onError:(code:ScannerError)=>void):Promise<ScannerHandle>{
 let stopped=false,stream:MediaStream|null=null,timer=0;
 const stop=()=>{stopped=true;window.clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;try{video.pause();video.srcObject=null;}catch{}};
 if(!window.isSecureContext){onError('INSECURE_CONTEXT');return {stop};}
 if(!navigator.mediaDevices?.getUserMedia){onError('NO_CAMERA');return {stop};}
 try{
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
 }catch(e){
  const name=(e as DOMException)?.name;
  onError(name==='NotAllowedError'||name==='SecurityError'?'PERMISSION_DENIED':name==='NotFoundError'||name==='OverconstrainedError'?'NO_CAMERA':'CAMERA_FAILED');
  return {stop};
 }
 if(stopped){stop();return {stop};}
 video.srcObject=stream;video.setAttribute('playsinline','true');video.muted=true;
 try{await video.play();}catch{onError('CAMERA_FAILED');stop();return {stop};}
 const Native=(globalThis as unknown as {BarcodeDetector?:DetectorCtor}).BarcodeDetector;
 let detector:Detector|null=null;
 if(Native){try{detector=new Native({formats:['qr_code']});}catch{detector=null;}}
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 let jsqr:((data:Uint8ClampedArray,w:number,h:number,o?:{inversionAttempts?:'dontInvert'|'onlyInvert'|'attemptBoth'|'invertFirst'})=>{data:string}|null)|null=null;
 if(!detector){jsqr=(await import('jsqr')).default;}
 const tick=async()=>{
  if(stopped)return;
  try{
   if(video.readyState>=2){
    if(detector){const found=await detector.detect(video);if(found[0]?.rawValue)onValue(found[0].rawValue);}
    else if(jsqr&&ctx){
     const scale=Math.min(1,640/Math.max(video.videoWidth,1));canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
     ctx.drawImage(video,0,0,canvas.width,canvas.height);const img=ctx.getImageData(0,0,canvas.width,canvas.height);
     const found=jsqr(img.data,img.width,img.height,{inversionAttempts:'dontInvert'});if(found?.data)onValue(found.data);
    }
   }
  }catch{/* a single failed frame is ignored */}
  if(!stopped)timer=window.setTimeout(()=>void tick(),detector?120:160);
 };
 void tick();
 return {stop};
}

/** Short confirmation feedback (optional per settings). */
export function scanFeedback(ok:boolean,{sound,vibrate}:{sound:boolean;vibrate:boolean}){
 if(vibrate&&'vibrate' in navigator)try{navigator.vibrate(ok?60:[40,60,40]);}catch{}
 if(!sound)return;
 try{const AC=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;const ac=new AC();const o=ac.createOscillator(),g=ac.createGain();
  o.frequency.value=ok?880:330;g.gain.value=0.06;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+(ok?0.09:0.18));o.onended=()=>void ac.close();}catch{}
}
