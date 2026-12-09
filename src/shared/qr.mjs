/**
 * Local QR generation (qrcode-generator, MIT). No third-party QR API. Returns the module matrix and an SVG path
 * so the same code serves screen cards, print views and PDF drawing.
 */
import qrcode from 'qrcode-generator';

export function qrMatrix(text,level='M'){
 if(typeof text!=='string'||!text||text.length>600)throw new Error('QR_TEXT_INVALID');
 const qr=qrcode(0,level);qr.addData(text,'Byte');qr.make();
 const n=qr.getModuleCount(),rows=[];
 for(let r=0;r<n;r++){const row=[];for(let c=0;c<n;c++)row.push(qr.isDark(r,c));rows.push(row);}
 return rows;
}

/** SVG path (unit modules) plus size including a 4-module quiet zone. */
export function qrSvgPath(text,level='M'){
 const m=qrMatrix(text,level),n=m.length,q=4;let d='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])d+=`M${c+q} ${r+q}h1v1h-1z`;
 return {path:d,size:n+q*2};
}

export function qrSvg(text,{level='M',label='QR code'}={}){
 const {path,size}=qrSvgPath(text,level);
 const safe=String(label).replace(/[<>&"]/g,'');
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${safe}"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
