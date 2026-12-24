import React,{createContext,useContext,useEffect,useState,type ReactNode,type FormEvent} from 'react';
import {BookOpen,CheckCircle2,ImagePlus,Palette,RefreshCw,Trash2} from 'lucide-react';
export type Branding={color:string;logo:string|null};
const DEFAULT:Branding={color:'#065F46',logo:null};
const BrandingContext=createContext<{branding:Branding;setBranding:(b:Branding)=>void}>({branding:DEFAULT,setBranding:()=>{}});
export function useBranding(){return useContext(BrandingContext)}
const valid=(value:string)=>/^#[0-9a-f]{6}$/i.test(value);
function rgb(hex:string){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function mix(a:string,b:string,t:number){const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('')}
function luminance(hex:string){return rgb(hex).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0)}
export function theme(hex:string){
  const base=valid(hex)?hex:DEFAULT.color;let primary=base;
  // Darken light colors just enough to keep white button labels legible.
  while((1.05/(luminance(primary)+0.05))<4.6)primary=mix(primary,'#000000',0.08);
  let accent=mix(primary,'#ffffff',0.13);
  while((1.05/(luminance(accent)+0.05))<4.5)accent=mix(accent,'#000000',0.045);
  return {base,primary,dark:mix(primary,'#000000',0.24),accent,mid:mix(primary,'#000000',0.12),background:mix(base,'#ffffff',0.975),soft:mix(base,'#ffffff',0.92),tint:mix(base,'#ffffff',0.86),border:mix(base,'#ffffff',0.8),pale:mix(base,'#ffffff',0.73),text:mix(primary,'#000000',0.42),banner:mix(primary,'#ffffff',0.15)};
}
async function get():Promise<Branding>{const r=await fetch('/api/branding',{credentials:'same-origin'});if(!r.ok)throw Error('Pengaturan tampilan belum dapat dimuat.');return await r.json() as Branding}
export function BrandingProvider({children}:{children:ReactNode}){
  const [branding,setBranding]=useState<Branding>(DEFAULT);
  useEffect(()=>{get().then(setBranding).catch(()=>{});},[]);
  useEffect(()=>{let active=true;const t=theme(branding.color),root=document.documentElement;const props:Record<string,string>={'--brand-base':t.base,'--app-bg':t.background,'--green':t.primary,'--accent':t.accent,'--brand-dark':t.dark,'--brand-mid':t.mid,'--soft':t.soft,'--brand-tint':t.tint,'--brand-border':t.border,'--brand-pale':t.pale,'--brand-text':t.text,'--brand-banner':t.banner};Object.entries(props).forEach(([k,v])=>root.style.setProperty(k,v));const meta=document.querySelector('meta[name="theme-color"]');meta?.setAttribute('content',t.primary);const icon=document.querySelector('link[rel="icon"]');if(icon){icon.setAttribute('href',branding.logo||'/icon.svg');icon.setAttribute('type',branding.logo?'image/png':'image/svg+xml');}const touch=document.querySelector('link[rel="apple-touch-icon"]');if(touch){const url='/api/pwa/icon-192.png';touch.setAttribute('href',url);if(crypto.subtle)void crypto.subtle.digest('SHA-256',new TextEncoder().encode('pwa04:'+branding.color+':'+(branding.logo||''))).then(hash=>{const version=Array.from(new Uint8Array(hash).subarray(0,12),b=>b.toString(16).padStart(2,'0')).join('');if(active)touch.setAttribute('href',url+'?v='+version)}).catch(()=>{});}return()=>{active=false};},[branding]);
  return <BrandingContext.Provider value={{branding,setBranding}}>{children}</BrandingContext.Provider>;
}
export function BrandMark({logo,className=''}:{logo:string|null;className?:string}){return <span className={'brand-icon '+(logo?'with-logo ':'')+className}>{logo?<img src={logo} alt="Logo organisasi"/>:<BookOpen/>}</span>}
async function convertLogo(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)&&!(file.type===''&&/\.(png|jpe?g|webp)$/i.test(file.name)))throw Error('Pilih logo PNG, JPEG, atau WebP.');
  if(file.size>10*1024*1024)throw Error('Ukuran gambar maksimal 10 MB.');
  const src=URL.createObjectURL(file);
  try{const img=new Image();img.src=src;await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('Gambar tidak dapat dibuka.'));});if(!img.naturalWidth||!img.naturalHeight)throw Error('Gambar tidak valid.');
    for(const size of [384,320,256,192,128]){const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');if(!ctx)throw Error('Browser tidak mendukung pengolahan gambar.');ctx.drawImage(img,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/png');if(result.length<=180000)return result;}
    throw Error('Logo terlalu kompleks. Gunakan gambar yang lebih sederhana.');
  }finally{URL.revokeObjectURL(src)}
}
const palettes=[{color:'#065F46',name:'Hijau zamrud'},{color:'#164E63',name:'Biru laut'},{color:'#1D4ED8',name:'Biru'},{color:'#7C3AED',name:'Ungu'},{color:'#9A3412',name:'Terakota'},{color:'#475569',name:'Abu batu'}];
export function BrandingEditor(){const {branding,setBranding}=useBranding(),[color,setColor]=useState(branding.color),[logo,setLogo]=useState(branding.logo),[error,setError]=useState(''),[success,setSuccess]=useState(false),[busy,setBusy]=useState(false),[processing,setProcessing]=useState(false);
  useEffect(()=>{setColor(branding.color);setLogo(branding.logo)},[branding]);
  const t=theme(color);
  async function save(e:FormEvent){e.preventDefault();setError('');setSuccess(false);setBusy(true);try{const r=await fetch('/api/admin/branding',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({color,logo})});const data=await r.json() as Branding&{error?:string};if(!r.ok)throw Error(data.error||'Gagal menyimpan pengaturan.');setBranding(data);setSuccess(true)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <section className="panel branding-panel"><div className="panel-title"><div><h2>Warna & logo aplikasi</h2><p className="muted">Pengaturan ini berlaku untuk semua pengguna.</p></div><Palette size={23} className="theme-icon"/></div><form className="form branding-form" onSubmit={save}>
  <div className="branding-preview" style={{background:t.primary}}><BrandMark logo={logo}/><div><strong>ABSENSI TARBIYAH</strong><small>DPC Wahdah Islamiyah Kabaena Barat</small></div></div>
  <div><label className="setting-label">Warna utama</label><div className="color-options">{palettes.map(p=><button key={p.color} type="button" title={p.name} aria-label={p.name} aria-pressed={color.toUpperCase()===p.color} onClick={()=>{setColor(p.color);setSuccess(false)}} style={{background:p.color}} className={'color-option '+(color.toUpperCase()===p.color?'active':'')}>{color.toUpperCase()===p.color&&<CheckCircle2 size={19}/>}</button>)}</div><div className="color-field"><input type="color" aria-label="Pilih warna sendiri" value={valid(color)?color:'#065F46'} onChange={e=>{setColor(e.target.value.toUpperCase());setSuccess(false)}}/><input aria-label="Kode HEX warna" value={color} onChange={e=>{setColor(e.target.value);setSuccess(false)}} placeholder="#065F46" maxLength={7}/></div><small className="muted">Warna terang disesuaikan sedikit agar teks tombol tetap terbaca.</small></div>
  <div><label className="setting-label">Logo organisasi</label><div className="logo-upload"><BrandMark logo={logo}/><div><strong>{logo?'Logo telah dipilih':'Logo bawaan aplikasi'}</strong><small className="muted">PNG, JPG, WebP · maksimal 10 MB</small></div></div><div className="actions"><label className="button secondary upload-button"><ImagePlus size={18}/>{processing?'Memproses…':logo?'Ganti logo':'Unggah logo'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={processing||busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setProcessing(true);setError('');setSuccess(false);try{setLogo(await convertLogo(file))}catch(e){setError((e as Error).message)}finally{setProcessing(false)}}}/></label>{logo&&<button type="button" className="button secondary" onClick={()=>{setLogo(null);setSuccess(false)}}><Trash2 size={17}/> Hapus logo</button>}</div><p className="muted">Logo juga digunakan untuk ikon aplikasi di layar utama HP. Setelah mengganti logo, muat ulang halaman; aplikasi yang sudah terpasang mungkin perlu dipasang ulang.</p></div>
  {error&&<div role="alert" className="error">{error}</div>}{success&&<div role="status" className="branding-success"><CheckCircle2 size={19}/> Pengaturan berhasil disimpan.</div>}
  <div className="actions settings-actions"><button className="button" type="submit" disabled={!valid(color)||busy||processing}>{busy?'Menyimpan…':'Simpan tampilan'}</button><button type="button" className="button secondary" onClick={()=>{setColor(DEFAULT.color);setLogo(DEFAULT.logo);setSuccess(false)}} disabled={busy||processing}><RefreshCw size={17}/> Kembali ke bawaan</button></div></form></section>
}
