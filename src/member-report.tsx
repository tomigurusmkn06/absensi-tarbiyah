import React,{useEffect,useState,type FormEvent} from 'react';
import {BookOpen,CheckCircle2,Copy,ExternalLink,Link2,LockKeyhole,Printer,RefreshCw,Search,Share2,Table2,Users,X} from 'lucide-react';
import {formatDate,today} from '../shared/dates';
import {BrandMark,useBranding} from './branding';

type Person={name:string;present?:number;total?:number;rate?:number|null};
type Group={name:string;teacher:string;marhalah:string|null;members:Person[]};
type Report={period:{from:string;to:string};show_attendance:boolean;groups:Group[]};
type ShareInfo={active:boolean;expired:boolean;token:string|null;protected:boolean;expires_on:string|null;show_attendance:boolean};
class ApiError extends Error{constructor(message:string,public status:number){super(message)}}
async function query<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch('/api'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const value:any=await r.json().catch(()=>null);
  if(!r.ok)throw new ApiError(value?.error||'Laporan belum dapat dimuat.',r.status);
  return value as T;
}
const organization='DPC Wahdah Islamiyah Kabaena Barat';
const levelOf=(g:Group)=>g.marhalah?.trim()||'Belum diatur';
const compare=(a:string,b:string)=>a.localeCompare(b,'id');
const unique=(v:string[])=>[...new Set(v)].sort(compare);
const dateLabel=(d:string)=>formatDate(d);
function ReportError({message}:{message:string}){return message?<div className="error" role="alert">{message}</div>:null;}
function ReportHeader({report,attendance}:{report:Report;attendance:boolean}){
  const {branding}=useBranding();
  return <div className="member-report-heading"><BrandMark logo={branding.logo}/><div><h1>Rekapitulasi Data Tarbiyah</h1><p>{organization}</p>{attendance&&<strong>Periode kehadiran: {dateLabel(report.period.from)} – {dateLabel(report.period.to)} (WITA)</strong>}{!attendance&&<small>Data anggota aktif per {dateLabel(report.period.to)}</small>}</div></div>;
}
function ReportTable({report,allowToggle=false}:{report:Report;allowToggle?:boolean}){
  const [level,setLevel]=useState(''),[teacher,setTeacher]=useState(''),[q,setQ]=useState(''),[attendance,setAttendance]=useState(report.show_attendance);
  const show=report.show_attendance&&attendance;
  const levels=unique(report.groups.map(levelOf)),teachers=unique(report.groups.map(g=>g.teacher));
  const needle=q.trim().toLocaleLowerCase('id');
  const groups=report.groups.filter(g=>(!level||levelOf(g)===level)&&(!teacher||g.teacher===teacher)).map(g=>({...g,members:g.members.filter(m=>!needle||m.name.toLocaleLowerCase('id').includes(needle))})).filter(g=>!needle||g.members.length);
  const shownLevels=unique(groups.map(levelOf));
  const total=groups.reduce((n,g)=>n+g.members.length,0);
  return <section className="member-report-paper">
    <ReportHeader report={report} attendance={show}/>
    <div className="member-report-filters no-report-print">
      <label><span>Marhalah</span><select value={level} onChange={e=>setLevel(e.target.value)}><option value="">Semua marhalah</option>{levels.map(m=><option key={m} value={m}>{m}</option>)}</select></label>
      <label><span>Pengajar</span><select value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">Semua pengajar</option>{teachers.map(t=><option key={t}>{t}</option>)}</select></label>
      <label><span>Cari nama anggota</span><div className="search"><Search size={17}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Nama anggota…"/></div></label>
    </div>
    <div className="member-report-summary"><span><Users size={18}/> <b>{total}</b> anggota</span><span><b>{groups.length}</b> kelompok</span><span><b>{unique(groups.map(g=>g.teacher)).length}</b> pengajar</span>{allowToggle&&report.show_attendance&&<label className="member-report-check no-report-print"><input type="checkbox" checked={attendance} onChange={e=>setAttendance(e.target.checked)}/> Tampilkan kehadiran</label>}</div>
    {shownLevels.map((levelName,i)=>{
      const sections=groups.filter(g=>levelOf(g)===levelName).sort((a,b)=>compare(a.teacher,b.teacher)||compare(a.name,b.name));
      return <section className="member-report-level" key={levelName}>
        <div className="member-report-level-title"><span><BookOpen size={17}/> {levelName}</span><small>{sections.reduce((n,g)=>n+g.members.length,0)} anggota · {sections.length} kelompok</small></div>
        <table className="member-report-table"><thead><tr><th scope="col" className="report-no">No.</th><th scope="col">Nama anggota</th>{show&&<th scope="col" className="report-percent">Kehadiran 3 bulan</th>}</tr></thead>
        <tbody>{sections.map((g,j)=><React.Fragment key={i+':'+j}>
          <tr className="report-group-row"><th colSpan={show?3:2} scope="rowgroup"><div><b>{g.name}</b><span>Pengajar: {g.teacher}</span><small>{g.members.length} anggota</small></div></th></tr>
          {g.members.length?g.members.map((m,k)=><tr key={k}><td className="report-no">{k+1}</td><td>{m.name}</td>{show&&<td className="report-percent">{m.rate===null||m.rate===undefined?<span className="muted">—</span>:<><strong>{m.rate}%</strong><small>{m.present}/{m.total} tercatat</small></>}</td>}</tr>):<tr><td colSpan={show?3:2} className="muted">Belum ada anggota aktif.</td></tr>}
        </React.Fragment>)}</tbody></table>
      </section>
    })}
    {!groups.length&&<div className="member-report-empty">Tidak ada anggota atau kelompok sesuai pilihan.</div>}
    {show&&<p className="member-report-note">Kehadiran = jumlah Hadir ÷ jumlah absensi tercatat (Hadir, Sakit, Izin, Alpha) × 100% pada kelompok ini. Libur/batal dan laporan arsip tidak dihitung. Tanda — berarti belum ada catatan dalam periode.</p>}
  </section>;
}
function shareUrl(token:string){return location.origin+'/laporan-anggota#'+token;}
function SharePanel(){
  const [info,setInfo]=useState<ShareInfo|null>(null),[loading,setLoading]=useState(true),[editing,setEditing]=useState(false),[protect,setProtect]=useState(true),[pin,setPin]=useState(''),[expires,setExpires]=useState(''),[attendance,setAttendance]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
  async function load(){setLoading(true);setError('');try{const v=await query<ShareInfo>('/admin/member-report/share');setInfo(v);setEditing(!v.active);setAttendance(v.show_attendance);setExpires(v.expires_on&&!v.expired?v.expires_on:'');}catch(e){setError((e as Error).message)}finally{setLoading(false)}}
  useEffect(()=>{load()},[]);
  async function save(e:FormEvent){e.preventDefault();if(info?.active&&!confirm('Ganti link? Link yang lama akan langsung tidak berlaku.'))return;setBusy(true);setError('');try{setInfo(await query<ShareInfo>('/admin/member-report/share',{action:'create',pin:protect?pin:null,expires_on:expires||null,show_attendance:attendance}));setEditing(false);setPin('');setCopied(false)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  async function revoke(){if(!confirm('Nonaktifkan link laporan ini? Penerima link tidak akan dapat memuat data lagi.'))return;setBusy(true);setError('');try{setInfo(await query<ShareInfo>('/admin/member-report/share',{action:'revoke'}));setEditing(true);setPin('');setExpires('');setCopied(false)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  const link=info?.active&&info.token?shareUrl(info.token):'';
  async function copy(){try{await navigator.clipboard.writeText(link);setCopied(true)}catch{setError('Tidak dapat menyalin otomatis. Pilih dan salin link pada kolom.')}}
  return <section className="member-report-share no-report-print">
    <div className="member-report-share-heading"><Link2 size={20}/><div><h3>Link laporan khusus pengurus</h3><p>Hanya-baca, tanpa akses administrator. Bagikan kepada pihak yang berwenang; nama anggota adalah data pribadi.</p></div></div>
    <ReportError message={error}/>
    {loading?<p>Memuat pengaturan link…</p>:!info?<button type="button" className="button secondary" onClick={load}>Coba lagi</button>:<>
      {info.active&&<div className="member-report-link"><div className="member-report-link-info"><span className="badge green">Aktif</span><small>{info.protected?'Dilindungi PIN':'Siapa pun yang memiliki link dapat membukanya'} · {info.expires_on?'Berlaku sampai '+dateLabel(info.expires_on):'Tanpa batas tanggal'} · {info.show_attendance?'Dengan kehadiran':'Nama saja'}</small></div><input aria-label="Link laporan" readOnly value={link} onFocus={e=>e.target.select()}/><div className="actions"><button type="button" className="button" onClick={copy}><Copy size={16}/>{copied?'Link disalin':'Salin link'}</button><a className="button secondary" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/> Buka laporan</a><button type="button" className="button secondary" disabled={busy} onClick={()=>{setEditing(!editing);setProtect(true);setPin('')}}>Ganti link</button><button type="button" className="button danger-outline" disabled={busy} onClick={revoke}>Nonaktifkan</button></div></div>}
      {info.expired&&<p className="muted">Link sebelumnya sudah kedaluwarsa. Buat link baru.</p>}
      {editing&&<form className="form report-share-form" onSubmit={save}>
        <label className="member-report-check"><input type="checkbox" checked={protect} onChange={e=>setProtect(e.target.checked)}/> Lindungi dengan PIN khusus laporan (disarankan)</label>
        {protect?<label className="field"><span>PIN laporan baru</span><input required type="password" minLength={6} maxLength={12} pattern="[A-Za-z0-9]{6,12}" autoCapitalize="none" autoComplete="new-password" value={pin} onChange={e=>setPin(e.target.value)} placeholder="6–12 huruf/angka"/><small>Bagikan PIN secara terpisah dari link. PIN tidak ditampilkan kembali.</small></label>:<p className="notice">Tanpa PIN, siapa pun yang mendapatkan link dapat melihat nama anggota. Bagikan secara terbatas.</p>}
        <label className="field"><span>Berlaku sampai (opsional)</span><input type="date" min={today()} value={expires} onChange={e=>setExpires(e.target.value)}/><small>Kosongkan agar aktif sampai dinonaktifkan.</small></label>
        <label className="member-report-check"><input type="checkbox" checked={attendance} onChange={e=>setAttendance(e.target.checked)}/> Sertakan persentase kehadiran 3 bulan terakhir</label>
        <div className="actions"><button type="submit" className="button" disabled={busy}>{busy?'Menyimpan…':info.active?'Buat link pengganti':'Aktifkan link'}</button>{info.active&&<button type="button" className="button secondary" disabled={busy} onClick={()=>setEditing(false)}>Batal</button>}</div>
      </form>}
    </>}
  </section>;
}
export function MemberReportModal({onClose}:{onClose:()=>void}){
  const [report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[share,setShare]=useState(false);
  async function load(){setBusy(true);setError('');try{setReport(await query<Report>('/admin/member-report'))}catch(e){setReport(null);setError((e as Error).message)}finally{setBusy(false)}}
  useEffect(()=>{load();const old=document.body.style.overflow;document.body.style.overflow='hidden';const close=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',close);return()=>{document.body.style.overflow=old;window.removeEventListener('keydown',close)}},[]);
  return <div className="modal-backdrop member-report-backdrop"><section className="modal member-report-modal" role="dialog" aria-modal="true" aria-labelledby="member-report-title"><header className="member-report-toolbar no-report-print"><div><Table2 size={21}/><h2 id="member-report-title">Laporan Pendataan Tarbiyah</h2></div><button className="icon-btn" type="button" aria-label="Tutup laporan" autoFocus onClick={onClose}><X/></button></header>
    <div className="member-report-actions no-report-print"><button type="button" className="button secondary" disabled={busy} onClick={load}><RefreshCw size={16}/> Muat ulang</button><button type="button" className="button secondary" disabled={!report||busy} onClick={()=>window.print()}><Printer size={16}/> Cetak</button><button type="button" className="button" onClick={()=>setShare(!share)}><Share2 size={16}/> {share?'Tutup pengaturan':'Bagikan laporan'}</button></div>
    {share&&<SharePanel/>}<ReportError message={error}/>{busy?<p>Memuat laporan…</p>:report?<ReportTable report={report} allowToggle/>:null}
  </section></div>;
}
export function SharedMemberReport(){
  const [token]=useState(()=>location.hash.slice(1)),[report,setReport]=useState<Report|null>(null),[pin,setPin]=useState(''),[needsPin,setNeedsPin]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('');
  async function load(value:string){setBusy(true);setReport(null);setError('');try{const r=await query<Report>('/shared/member-report',{token,pin:value});setReport(r);setNeedsPin(false)}catch(e){const protectedLink=e instanceof ApiError&&e.status===401;setNeedsPin(protectedLink);setError(protectedLink&&!value?'':(e as Error).message)}finally{setBusy(false)}}
  useEffect(()=>{document.title='Laporan Pendataan Tarbiyah';const meta=document.createElement('meta');meta.name='robots';meta.content='noindex,nofollow';document.head.appendChild(meta);load('');return()=>{meta.remove()}},[]);
  const {branding}=useBranding();
  return <main className="shared-member-report">
    {busy?<div className="panel">Memuat laporan…</div>:report?<><div className="member-report-actions no-report-print"><button className="button secondary" onClick={()=>load(pin)}><RefreshCw size={16}/> Muat ulang</button><button className="button secondary" onClick={()=>window.print()}><Printer size={16}/> Cetak</button><span className="badge green"><CheckCircle2 size={14}/> Hanya-baca</span></div><ReportTable report={report}/></>:<div className="panel shared-report-access"><BrandMark logo={branding.logo}/><h1>Laporan Pendataan Tarbiyah</h1><p className="muted">{organization}</p><ReportError message={error}/>{needsPin?<form className="form" onSubmit={e=>{e.preventDefault();load(pin)}}><label className="field"><span><LockKeyhole size={15}/> PIN khusus laporan</span><input required type="password" value={pin} onChange={e=>setPin(e.target.value)} minLength={6} maxLength={12} pattern="[A-Za-z0-9]{6,12}" autoCapitalize="none" autoComplete="off" placeholder="Masukkan PIN"/></label><button className="button" type="submit">Lihat laporan</button></form>:<><p className="muted">Hubungi administrator untuk memastikan link masih berlaku.</p><button className="button secondary" onClick={()=>load(pin)}>Coba lagi</button></>}</div>}
  </main>;
}
