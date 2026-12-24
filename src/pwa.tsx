/// <reference types="vite/client" />
import React,{useState,useEffect,useContext,createContext,type ReactNode} from 'react';
import {Download,Smartphone,X} from 'lucide-react';

type InstallEvent = Event & {
  prompt():Promise<void>;
  userChoice:Promise<{outcome:'accepted'|'dismissed'}>;
};
const InstallContext=createContext<{prompt:InstallEvent|null;installed:boolean;clear:()=>void}>({prompt:null,installed:false,clear:()=>{}});
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & {standalone?:boolean}).standalone;
let pending:InstallEvent|null=null;
let notifyPrompt:((value:InstallEvent|null)=>void)|null=null;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  pending=event as InstallEvent;
  notifyPrompt?.(pending);
});
export function PwaProvider({children}:{children:ReactNode}){
  const [prompt,setPrompt]=useState<InstallEvent|null>(pending);
  const [installed,setInstalled]=useState(standalone);
  useEffect(()=>{
    notifyPrompt=setPrompt;
    setPrompt(pending);
    const media=window.matchMedia('(display-mode: standalone)');
    const changed=()=>setInstalled(standalone());
    const complete=()=>{pending=null;setPrompt(null);setInstalled(true)};
    media.addEventListener('change',changed);
    window.addEventListener('appinstalled',complete);
    if('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(console.error);
    return()=>{notifyPrompt=null;media.removeEventListener('change',changed);window.removeEventListener('appinstalled',complete)};
  },[]);
  return <InstallContext.Provider value={{prompt,installed,clear:()=>{pending=null;setPrompt(null)}}}>{children}</InstallContext.Provider>;
}
export function InstallPwa(){
  const {prompt,installed,clear}=useContext(InstallContext);
  const [open,setOpen]=useState(false);
  if(installed)return null;
  async function install(){
    if(prompt){
      try{await prompt.prompt();await prompt.userChoice;clear()}catch{clear();setOpen(true)}
    }else setOpen(true);
  }
  return <><button type="button" className="button secondary pwa-install" onClick={install}><Download size={17}/> Pasang aplikasi</button>{open&&<div className="modal-backdrop" onClick={()=>setOpen(false)}><div className="modal pwa-guide" role="dialog" aria-modal="true" aria-label="Pasang aplikasi" onClick={e=>e.stopPropagation()}><div className="panel-title"><h2><Smartphone size={21}/> Pasang di perangkat</h2><button className="icon-btn" onClick={()=>setOpen(false)} aria-label="Tutup"><X/></button></div><div className="pwa-instructions"><h3>Android (Chrome)</h3><p>Buka menu titik tiga, lalu pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.</p><h3>iPhone / iPad (Safari)</h3><p>Ketuk tombol Bagikan, lalu pilih <b>Tambah ke Layar Utama</b>.</p><h3>Komputer (Chrome / Edge)</h3><p>Gunakan ikon instal di bilah alamat atau menu browser.</p><p className="muted">Aplikasi tetap membutuhkan internet untuk mengakses dan menyimpan data absensi. Ikon mengikuti logo administrator saat pemasangan. Jika ikon lama masih muncul, hapus aplikasi dari perangkat lalu pasang kembali dari browser.</p></div><button className="button" onClick={()=>setOpen(false)}>Mengerti</button></div></div>}</>;
}
