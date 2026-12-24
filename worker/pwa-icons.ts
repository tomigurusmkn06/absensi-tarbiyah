// PWA launcher icons from the saved public branding. Web-standard Streams only:
// no paid image transformation, node compatibility flag, or extra dependency.
const SIG = new Uint8Array([137,80,78,71,13,10,26,10]);
const invalid = () => new Error('PNG logo tidak didukung');
const concat = (list:Uint8Array[]) => {
  const out = new Uint8Array(list.reduce((sum,x)=>sum+x.length,0));
  let offset=0;for(const x of list){out.set(x,offset);offset+=x.length;}return out;
};
async function inflateBounded(data:Uint8Array, expected:number){
  const stream=new Response(new Uint8Array(data)).body!.pipeThrough(new DecompressionStream('deflate'));
  const reader=stream.getReader(), out=new Uint8Array(expected);
  let offset=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      if(offset+value.length>expected)throw invalid();
      out.set(value,offset);offset+=value.length;
    }
    if(offset!==expected)throw invalid();return out;
  }catch(e){await reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
}
function paeth(a:number,b:number,c:number){
  const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);
  return x<=y&&x<=z?a:y<=z?b:c;
}
async function decodeLogo(dataURL:string){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataURL)||dataURL.length>180000)throw invalid();
  const binary=atob(dataURL.slice('data:image/png;base64,'.length)), bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  if(bytes.length<33||SIG.some((v,i)=>bytes[i]!==v))throw invalid();
  const view=new DataView(bytes.buffer), parts:Uint8Array[]=[];
  let w=0,h=0,depth=0,type=0,channels=0,palette:Uint8Array|undefined,alpha:Uint8Array|undefined,ended=false;
  for(let i=8;i+12<=bytes.length;){
    const n=view.getUint32(i), tag=String.fromCharCode(...bytes.subarray(i+4,i+8)),start=i+8,end=start+n;
    if(end+4>bytes.length)throw invalid();
    const chunk=bytes.subarray(start,end);
    if(tag==='IHDR'){
      if(i!==8||n!==13)throw invalid();
      w=view.getUint32(start);h=view.getUint32(start+4);depth=chunk[8];type=chunk[9];
      channels=({0:1,2:3,3:1,4:2,6:4} as Record<number,number>)[type]||0;
      // Browser-canvas PNGs are non-interlaced. Also accept packed grayscale/palette PNG.
      if(!w||!h||w>512||h>512||!channels||![0,0,0].every((x,j)=>chunk[10+j]===x)||
        !(type===3?[1,2,4,8]:type===0?[1,2,4,8,16]:[8,16]).includes(depth))throw invalid();
    }else if(tag==='IDAT')parts.push(chunk);
    else if(tag==='PLTE')palette=chunk;
    else if(tag==='tRNS')alpha=chunk;
    else if(tag==='IEND'){ended=true;break}
    i=end+4;
  }
  if(!ended||!w||!h||!parts.length||type===3&&(!palette||palette.length%3!==0||palette.length>768))throw invalid();
  const stride=Math.ceil(w*channels*depth/8), bpp=Math.max(1,Math.ceil(channels*depth/8));
  const filtered=await inflateBounded(concat(parts),h*(stride+1));
  const scan=new Uint8Array(h*stride);
  // Invert the five PNG scanline filters.
  for(let y=0;y<h;y++){
    const row=y*stride,src=y*(stride+1),filter=filtered[src];
    if(filter>4)throw invalid();
    for(let x=0;x<stride;x++){
      const a=x>=bpp?scan[row+x-bpp]:0,b=y?scan[row+x-stride]:0,c=y&&x>=bpp?scan[row+x-stride-bpp]:0;
      const f=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>>1:paeth(a,b,c);
      scan[row+x]=(filtered[src+1+x]+f)&255;
    }
  }
  const rgb=new Uint8Array(w*h*3),max=(1<<depth)-1;
  const raw=(row:number,k:number)=>{
    if(depth===8)return scan[row+k];
    if(depth===16)return (scan[row+k*2]<<8)|scan[row+k*2+1];
    const bit=k*depth;return (scan[row+(bit>>>3)]>>>(8-depth-(bit&7)))&max;
  };
  const transparent=(k:number)=>alpha&&alpha.length>=k+2?(alpha[k]<<8)|alpha[k+1]:-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const row=y*stride,k=x*channels,s=raw(row,k),d=(y*w+x)*3;
    let r=0,g=0,b=0,a=255;
    if(type===3){
      const i=s*3;if(!palette||i+2>=palette.length)throw invalid();
      r=palette[i];g=palette[i+1];b=palette[i+2];a=alpha?.[s]??255;
    }else if(type===0||type===4){
      r=g=b=Math.round(s*255/max);
      a=type===4?Math.round(raw(row,k+1)*255/max):s===transparent(0)?0:255;
    }else{
      const gs=raw(row,k+1),bs=raw(row,k+2);
      r=Math.round(s*255/max);g=Math.round(gs*255/max);b=Math.round(bs*255/max);
      a=type===6?Math.round(raw(row,k+3)*255/max):s===transparent(0)&&gs===transparent(2)&&bs===transparent(4)?0:255;
    }
    // An opaque white canvas preserves transparent organization logos on launchers.
    rgb[d]=Math.round(255+(r-255)*a/255);rgb[d+1]=Math.round(255+(g-255)*a/255);rgb[d+2]=Math.round(255+(b-255)*a/255);
  }
  return {w,h,rgb};
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  let v=i;for(let j=0;j<8;j++)v=(v&1)?(0xedb88320^(v>>>1)):v>>>1;return v>>>0;
});
function pngChunk(tag:string,data:Uint8Array){
  const out=new Uint8Array(data.length+12),view=new DataView(out.buffer);
  view.setUint32(0,data.length);out.set(new TextEncoder().encode(tag),4);out.set(data,8);
  let crc=0xffffffff;for(let i=4;i<out.length-4;i++)crc=crcTable[(crc^out[i])&255]^(crc>>>8);
  view.setUint32(out.length-4,(crc^0xffffffff)>>>0);return out;
}
async function encodePNG(rgb:Uint8Array,size:number){
  const row=size*3,filtered=new Uint8Array(size*(row+1));
  // Sub filter makes the white background and smooth edges compact.
  for(let y=0;y<size;y++){const dst=y*(row+1),src=y*row;filtered[dst]=1;
    for(let x=0;x<row;x++)filtered[dst+1+x]=(rgb[src+x]-(x>=3?rgb[src+x-3]:0))&255;
  }
  const stream=new Response(filtered).body!.pipeThrough(new CompressionStream('deflate'));
  const compressed=new Uint8Array(await new Response(stream).arrayBuffer());
  const hdr=new Uint8Array(13),view=new DataView(hdr.buffer);
  view.setUint32(0,size);view.setUint32(4,size);hdr[8]=8;hdr[9]=2;
  return concat([SIG,pngChunk('IHDR',hdr),pngChunk('IDAT',compressed),pngChunk('IEND',new Uint8Array(0))]);
}
export async function makeLauncherIcon(logo:string,size:number,maskable:boolean){
  const {w,h,rgb}=await decodeLogo(logo);
  // A rectangular logo is never stretched or cropped. The maskable variant fits
  // the inner safe circle even if a home-screen launcher applies a rounded mask.
  const max=Math.floor(size*(maskable?0.55:0.86)),scale=max/Math.max(w,h);
  const iw=Math.max(1,Math.round(w*scale)),ih=Math.max(1,Math.round(h*scale)),left=Math.floor((size-iw)/2),top=Math.floor((size-ih)/2);
  const canvas=new Uint8Array(size*size*3).fill(255);
  for(let y=0;y<ih;y++){
    const sy=Math.min(h-1,Math.max(0,(y+0.5)*h/ih-0.5)),y0=Math.floor(sy),y1=Math.min(h-1,y0+1),fy=sy-y0;
    for(let x=0;x<iw;x++){
      const sx=Math.min(w-1,Math.max(0,(x+0.5)*w/iw-0.5)),x0=Math.floor(sx),x1=Math.min(w-1,x0+1),fx=sx-x0;
      const a=(y0*w+x0)*3,b=(y0*w+x1)*3,c=(y1*w+x0)*3,d=(y1*w+x1)*3,dst=((top+y)*size+left+x)*3;
      for(let j=0;j<3;j++)canvas[dst+j]=Math.round((rgb[a+j]*(1-fx)+rgb[b+j]*fx)*(1-fy)+(rgb[c+j]*(1-fx)+rgb[d+j]*fx)*fy);
    }
  }
  return encodePNG(canvas,size);
}
export async function brandingVersion(logo:string|null,color:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('pwa04:'+color+':'+(logo||''))));
  return Array.from(bytes.subarray(0,12),b=>b.toString(16).padStart(2,'0')).join('');
}
