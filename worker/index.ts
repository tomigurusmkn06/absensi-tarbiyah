import {Hono, type Context} from 'hono';
import {getCookie,setCookie,deleteCookie} from 'hono/cookie';
import {today,validDate,weekStart,plusDays} from '../shared/dates';
import {surahs} from '../shared/surahs';
import {loadMemberReport} from './member-report';
import {makeLauncherIcon,brandingVersion} from './pwa-icons';
type Env={DB:D1Database;ADMIN_USERNAME:string;ADMIN_PASSWORD:string;APP_SECRET:string};
type Auth={role:'admin'|'group';group?:string;version?:number;exp:number};
type AppEnv={Bindings:Env;Variables:{auth:Auth}};
type C=Context<AppEnv>;
const app=new Hono<AppEnv>();
const enc=new TextEncoder();
const uid=()=>crypto.randomUUID();
const fail=(message:string,status=400)=>Object.assign(new Error(message),{status});
const req=(x:unknown,label:string,max=200)=>{if(typeof x!=='string'||!x.trim()||x.trim().length>max)throw fail(label+' wajib diisi dengan benar.');return x.trim()};
const opt=(x:unknown,max=2000)=>{if(x==null||x==='')return null;if(typeof x!=='string'||x.trim().length>max)throw fail('Isian terlalu panjang atau tidak valid.');return x.trim()||null;};
// Keep the original HMAC input and exact letter case so existing numeric PINs keep working.
const validPin=(x:unknown)=>{if(typeof x!=='string'||x.length<6||x.length>12||/[^A-Za-z0-9]/.test(x))throw fail('PIN harus 6–12 karakter, menggunakan huruf A–Z/a–z atau angka 0–9 tanpa spasi.');return x;};
const date=(x:unknown)=>{if(typeof x!=='string'||!validDate(x))throw fail('Tanggal tidak valid.');return x;};
const gender=(x:unknown)=>{if(x!=='L'&&x!=='P')throw fail('Pilih jenis kelamin.');return x;};
const phone=(x:unknown)=>{const n=opt(x,25);if(n&&!/^\+?[\d ().-]{8,25}$/.test(n))throw fail('Nomor WhatsApp tidak valid.');return n;};
const rows=async(c:C,sql:string,...b:unknown[])=>(await c.env.DB.prepare(sql).bind(...b).all<any>()).results;
const one=async(c:C,sql:string,...b:unknown[])=>c.env.DB.prepare(sql).bind(...b).first<any>();
const stmt=(c:C,sql:string,...b:unknown[])=>c.env.DB.prepare(sql).bind(...b);
const log=(c:C,group:string|null,actor:string,action:string,id:string,before:unknown,after:unknown)=>stmt(c,'INSERT INTO audit_logs(id,group_id,actor,action,target_id,before_json,after_json) VALUES(?,?,?,?,?,?,?)',uid(),group,actor,action,id,before==null?null:JSON.stringify(before),after==null?null:JSON.stringify(after));
const body=async(c:C)=>{try{return await c.req.json<any>()}catch{throw fail('Format kiriman tidak valid.')}};
function secret(c:C){let s=c.env.APP_SECRET;if(!s||s.length<32||s.startsWith('GANTI_'))throw fail('Server belum dikonfigurasi oleh administrator.',503);return s;}
async function mac(c:C,s:string){const key=await crypto.subtle.importKey('raw',enc.encode(secret(c)),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');}
function equal(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function groupId(c:C){const a=c.get('auth');return a.role==='group'?a.group!:req(c.req.param('id'),'Kelompok');}
function actor(c:C){return c.get('auth').role==='admin'?'Administrator':'Portal kelompok';}
async function throttle(c:C,k:string,max:number){const now=Math.floor(Date.now()/1000), window=Math.floor(now/900)*900;const key=await mac(c,'rate:'+k);
const r=await stmt(c,'INSERT INTO login_attempts(key,window_start,attempts) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window_start=excluded.window_start THEN attempts+1 ELSE 1 END,window_start=excluded.window_start RETURNING attempts',key,window).first<{attempts:number}>();if((r?.attempts??0)>max)throw fail('Terlalu banyak percobaan. Tunggu hingga 15 menit.',429);}
async function session(c:C,a:Omit<Auth,'exp'>){const payload=btoa(JSON.stringify({...a,exp:Math.floor(Date.now()/1000)+28800}));const token=payload+'.'+await mac(c,'session:'+payload);setCookie(c,'tarbiyah_session',token,{httpOnly:true,secure:new URL(c.req.url).protocol==='https:',sameSite:'Strict',path:'/',maxAge:28800});}
async function getAuth(c:C):Promise<Auth|null>{const t=getCookie(c,'tarbiyah_session');if(!t)return null;try{const [p,s,...extra]=t.split('.');if(extra.length||!p||!s||!equal(s,await mac(c,'session:'+p)))return null;const a:Auth=JSON.parse(atob(p));if(a.exp<=Date.now()/1000)return null;if(a.role==='admin')return a;if(a.role==='group'&&a.group){const g=await one(c,'SELECT active,pin_version FROM groups WHERE id=?',a.group);if(g?.active===1&&g.pin_version===a.version)return a;}return null;}catch{return null;}}
app.use('/api/*',async(c,next)=>{const origin=c.req.header('Origin');if(!['GET','HEAD'].includes(c.req.method)&&origin&&origin!==new URL(c.req.url).origin)return c.json({error:'Akses lintas situs ditolak.'},403);await next();c.header('Cache-Control','no-store');c.header('X-Content-Type-Options','nosniff');});
app.onError((e,c)=>{const status=(e as any).status||500;if(status===500)console.error(e.message);return c.json({error:status===500?'Terjadi gangguan server. Silakan coba kembali.':e.message},status);});
const defaultBranding={color:'#065F46',logo:null};
async function getBranding(c:C){const r=await one(c,'SELECT color,logo_data AS logo FROM app_branding WHERE id=1');return r||defaultBranding;}
function validLogo(value:unknown):string|null {
  if(value===null||value==='')return null;
  if(typeof value!=='string'||value.length>180000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw fail('Logo harus berupa PNG yang valid dan maksimal 180 KB setelah dikompresi.');
  try{const bytes=atob(value.slice('data:image/png;base64,'.length));if(bytes.length<33||bytes.slice(0,8)!=='\x89PNG\r\n\x1a\n'||bytes.slice(12,16)!=='IHDR')throw Error();
  const read=(i:number)=>bytes.charCodeAt(i)*16777216+bytes.charCodeAt(i+1)*65536+bytes.charCodeAt(i+2)*256+bytes.charCodeAt(i+3);
  const w=read(16),h=read(20);if(w<1||h<1||w>512||h>512)throw Error();
  }catch{throw fail('Logo PNG tidak valid atau dimensinya terlalu besar.');}return value;
}
app.get('/api/branding',async c=>c.json(await getBranding(c)));
// Public manifest and launcher images use only the already-public admin branding.
// Keep all routes inside /api so the existing Cloudflare assets configuration works.
const launcherIcons={
  'icon-192.png':{size:192,maskable:false,file:'/icons/icon-192.png'},
  'icon-512.png':{size:512,maskable:false,file:'/icons/icon-512.png'},
  'icon-maskable.png':{size:512,maskable:true,file:'/icons/icon-maskable.png'},
} as const;
app.get('/api/pwa/manifest.webmanifest',async c=>{
  const {logo,color}=await getBranding(c),version=await brandingVersion(logo,color);
  const manifest={
    id:'/',name:'ABSENSI TARBIYAH',short_name:'Tarbiyah',
    description:'DPC Wahdah Islamiyah Kabaena Barat',lang:'id',
    start_url:'/',scope:'/',display:'standalone',
    background_color:'#f5f7f6',theme_color:/^#[0-9a-f]{6}$/i.test(color)?color:defaultBranding.color,
    icons:Object.entries(launcherIcons).map(([key,icon])=>({
      src:logo?'/api/pwa/'+key+'?v='+version:icon.file,
      sizes:icon.size+'x'+icon.size,type:'image/png',purpose:icon.maskable?'maskable':'any',
    })),
  };
  return new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/manifest+json; charset=utf-8','Cache-Control':'no-store'}});
});
app.get('/api/pwa/:file',async c=>{
  const file=c.req.param('file');
  if(!Object.prototype.hasOwnProperty.call(launcherIcons,file))throw fail('Ikon tidak ditemukan.',404);
  const icon=launcherIcons[file as keyof typeof launcherIcons],{logo}=await getBranding(c);
  if(!logo)return c.redirect(icon.file,302);
  try{
    const png=await makeLauncherIcon(logo,icon.size,icon.maskable);
    return new Response(png,{headers:{'Content-Type':'image/png','Cache-Control':'no-store'}});
  }catch(e){
    // Retain installability if a pre-existing stored image is damaged.
    console.warn('Unable to render stored PWA logo:',(e as Error).message);
    return c.redirect(icon.file,302);
  }
});

app.get('/api/public/groups',async c=>c.json(await rows(c,'SELECT g.id,g.name,g.marhalah,t.name teacher FROM groups g JOIN teachers t ON t.id=g.teacher_id WHERE g.active=1 ORDER BY g.name,t.name,g.id')));
app.post('/api/login/admin',async c=>{const b=await body(c);const u=req(b.username,'Nama pengguna'),p=req(b.password,'Password',500);const ip=c.req.header('CF-Connecting-IP')||'local';await throttle(c,'admin-ip:'+ip,12);await throttle(c,'admin-total',30);
if(!c.env.ADMIN_USERNAME||!c.env.ADMIN_PASSWORD||c.env.ADMIN_PASSWORD.length<16||c.env.ADMIN_PASSWORD.startsWith('GANTI_'))throw fail('Akun administrator belum disiapkan.',503);
const actual=await mac(c,'admin:'+u+':'+p);const expected=await mac(c,'admin:'+c.env.ADMIN_USERNAME+':'+c.env.ADMIN_PASSWORD);if(!equal(actual,expected))throw fail('Nama pengguna atau password salah.',401);await session(c,{role:'admin'});return c.json({role:'admin'});});
app.post('/api/login/group',async c=>{const b=await body(c);const id=req(b.group,'Kelompok'),pin=validPin(b.pin);const ip=c.req.header('CF-Connecting-IP')||'local';await throttle(c,'group-ip:'+ip,20);await throttle(c,'group:'+id,12);const g=await one(c,'SELECT pin_hash,pin_version FROM groups WHERE id=? AND active=1',id);
if(!g||!equal(await mac(c,'pin:'+pin),g.pin_hash))throw fail('Kelompok atau PIN salah.',401);await session(c,{role:'group',group:id,version:g.pin_version});return c.json({role:'group',group:id});});
app.get('/api/session',async c=>c.json(await getAuth(c)));
app.post('/api/logout',c=>{deleteCookie(c,'tarbiyah_session',{path:'/'});return c.json({ok:true})});
app.use('/api/admin/*',async(c,next)=>{const a=await getAuth(c);if(a?.role!=='admin')return c.json({error:'Login administrator diperlukan.'},401);c.set('auth',a);await next();});
app.use('/api/portal/*',async(c,next)=>{const a=await getAuth(c);if(a?.role!=='group')return c.json({error:'Masukkan PIN kelompok terlebih dahulu.'},401);c.set('auth',a);await next();});
const groupListSql=`SELECT g.id,g.name,g.marhalah,g.teacher_id,t.name teacher,g.leader,g.weekday,g.meeting_time,g.active,(SELECT count(*) FROM memberships x JOIN members m ON m.id=x.member_id WHERE x.group_id=g.id AND x.ended_on IS NULL AND m.archived_on IS NULL) members FROM groups g JOIN teachers t ON t.id=g.teacher_id ORDER BY g.active DESC,g.name,t.name,g.id`;
const meetingsSql=`SELECT m.*,g.name group_name,(SELECT count(*) FROM attendance a WHERE a.meeting_id=m.id) total,(SELECT count(*) FROM attendance a WHERE a.meeting_id=m.id AND a.status='H') present FROM meetings m JOIN groups g ON g.id=m.group_id`;
const latestMembership="x.id=(SELECT xx.id FROM memberships xx WHERE xx.member_id=m.id ORDER BY xx.joined_on DESC,xx.rowid DESC LIMIT 1)";
const participantStatsSql=`SELECT m.id,m.name,m.gender,m.phone,m.archived_on,x.group_id,g.name group_name,t.name group_teacher,x.joined_on,x.ended_on,x.removed_on,(SELECT count(*) FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id WHERE a.member_id=m.id AND mm.deleted_at IS NULL) total,(SELECT count(*) FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id WHERE a.member_id=m.id AND mm.deleted_at IS NULL AND a.status='H') present,(SELECT count(*) FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id WHERE a.member_id=m.id AND mm.deleted_at IS NULL AND a.status='S') sick,(SELECT count(*) FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id WHERE a.member_id=m.id AND mm.deleted_at IS NULL AND a.status='I') excused,(SELECT count(*) FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id WHERE a.member_id=m.id AND mm.deleted_at IS NULL AND a.status='A') absent FROM members m JOIN memberships x ON x.member_id=m.id JOIN groups g ON g.id=x.group_id JOIN teachers t ON t.id=g.teacher_id`;
async function getGroup(c:C,id:string){const g=await one(c,'SELECT g.id,g.name,g.marhalah,g.teacher_id,g.leader,g.weekday,g.meeting_time,g.active,t.name teacher,t.active teacher_active FROM groups g JOIN teachers t ON t.id=g.teacher_id WHERE g.id=?',id);if(!g)throw fail('Kelompok tidak ditemukan.',404);return g;}
async function activeGroup(c:C,id:string){const g=await getGroup(c,id);if(!g.active)throw fail('Kelompok sudah diarsipkan. Aktifkan kembali sebelum melanjutkan.',409);return g;}
async function groupOverview(c:C,id:string){const g=await getGroup(c,id);const [members,meetings,deletedMeetings]=await Promise.all([rows(c,participantStatsSql.replaceAll('AND mm.deleted_at IS NULL','AND mm.deleted_at IS NULL AND mm.group_id=x.group_id')+' WHERE x.group_id=? AND '+latestMembership+' ORDER BY m.archived_on IS NOT NULL,m.name',id),rows(c,meetingsSql+' WHERE m.group_id=? AND m.deleted_at IS NULL ORDER BY meeting_date DESC LIMIT 200',id),rows(c,meetingsSql+' WHERE m.group_id=? AND m.deleted_at IS NOT NULL ORDER BY meeting_date DESC LIMIT 100',id)]);return c.json({group:g,members,meetings,deletedMeetings});}
// The report link is separate from administrator and group authentication.
async function reportShare(c:C){return await one(c,'SELECT key_id,pin_hash,expires_on,show_attendance FROM member_report_share WHERE id=1');}
function shareIsActive(r:any){return !!r?.key_id&&(!r.expires_on||r.expires_on>=today());}
async function shareInfo(c:C,r:any){const active=shareIsActive(r);return {active,expired:!!r?.key_id&&!active,token:active?await mac(c,'member-report-link:'+r.key_id):null,protected:!!r?.pin_hash,expires_on:r?.expires_on||null,show_attendance:r?.show_attendance!==0};}
app.get('/api/admin/member-report',async c=>c.json(await loadMemberReport(c.env.DB,true)));
app.get('/api/admin/member-report/share',async c=>c.json(await shareInfo(c,await reportShare(c))));
app.post('/api/admin/member-report/share',async c=>{
  const b=await body(c),old=await reportShare(c);
  if(!b||typeof b!=='object'||Array.isArray(b))throw fail('Pengaturan laporan tidak valid.');
  if(b.action==='revoke'){
    await c.env.DB.batch([stmt(c,'UPDATE member_report_share SET key_id=NULL,pin_hash=NULL,expires_on=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=1'),log(c,null,'Administrator','member_report.revoke','member-report',null,{active:false})]);
    return c.json(await shareInfo(c,await reportShare(c)));
  }
  if(b.action!=='create'||typeof b.show_attendance!=='boolean')throw fail('Pengaturan laporan tidak valid.');
  const key_id=uid(),expires_on=b.expires_on?date(b.expires_on):null;
  if(expires_on&&expires_on<today())throw fail('Tanggal akhir tidak boleh sudah lewat.');
  const pin=b.pin===null||b.pin===''?null:validPin(b.pin),pin_hash=pin?await mac(c,'member-report-pin:'+key_id+':'+pin):null;
  const settings={protected:!!pin_hash,expires_on,show_attendance:b.show_attendance};
  await c.env.DB.batch([stmt(c,'UPDATE member_report_share SET key_id=?,pin_hash=?,expires_on=?,show_attendance=?,updated_at=CURRENT_TIMESTAMP WHERE id=1',key_id,pin_hash,expires_on,b.show_attendance?1:0),log(c,null,'Administrator',old?.key_id?'member_report.rotate':'member_report.create','member-report',null,settings)]);
  return c.json(await shareInfo(c,await reportShare(c)));
});
app.post('/api/shared/member-report',async c=>{
  c.header('Referrer-Policy','no-referrer');c.header('X-Robots-Tag','noindex, nofollow');c.header('Cache-Control','no-store');
  const b=await body(c);
  if(!b||typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))throw fail('Link laporan tidak tersedia atau sudah tidak aktif.',404);
  const r=await reportShare(c);
  if(!shareIsActive(r)||!equal(b.token,await mac(c,'member-report-link:'+r.key_id)))throw fail('Link laporan tidak tersedia atau sudah tidak aktif.',404);
  if(r.pin_hash){
    if(typeof b.pin!=='string'||!b.pin)throw fail('Masukkan PIN khusus laporan.',401);
    const ip=c.req.header('CF-Connecting-IP')||'local';
    await throttle(c,'report-pin:'+r.key_id+':'+ip,12);
    await throttle(c,'report-pin-total:'+r.key_id,90);
    if(!/^[A-Za-z0-9]{6,12}$/.test(b.pin)||!equal(await mac(c,'member-report-pin:'+r.key_id+':'+b.pin),r.pin_hash))throw fail('PIN laporan salah.',401);
  }
  return c.json(await loadMemberReport(c.env.DB,r.show_attendance===1));
});
app.post('/api/admin/branding',async c=>{const b=await body(c);if(typeof b.color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(b.color))throw fail('Kode warna tidak valid.');const color=b.color.toUpperCase(),logo=validLogo(b.logo),before=await getBranding(c);await c.env.DB.batch([stmt(c,'UPDATE app_branding SET color=?,logo_data=?,updated_at=CURRENT_TIMESTAMP WHERE id=1',color,logo),log(c,null,'Administrator','branding.update','1',{color:before.color,has_logo:!!before.logo},{color,has_logo:!!logo})]);return c.json({color,logo});});
app.get('/api/admin/overview',async c=>{const [teachers,groups,members,meetings]=await Promise.all([rows(c,'SELECT * FROM teachers ORDER BY name'),rows(c,groupListSql),rows(c,participantStatsSql+' WHERE '+latestMembership+' ORDER BY m.archived_on IS NOT NULL,m.name'),rows(c,meetingsSql+' WHERE m.deleted_at IS NULL ORDER BY meeting_date DESC LIMIT 500')]);return c.json({teachers,groups,members,meetings,today:today()});});
app.post('/api/admin/teachers',async c=>{const b=await body(c),id=uid(),t={name:req(b.name,'Nama pengajar'),phone:phone(b.phone)};await c.env.DB.batch([stmt(c,'INSERT INTO teachers(id,name,phone) VALUES(?,?,?)',id,t.name,t.phone),log(c,null,'Administrator','teacher.create',id,null,t)]);return c.json({id},201);});
app.post('/api/admin/groups',async c=>{const b=await body(c),id=uid(),name=req(b.name,'Nama kelompok'),teacher=req(b.teacher_id,'Pengajar'),leader=req(b.leader,'Ketua kelompok'),weekday=Number(b.weekday),time=req(b.meeting_time,'Jam'),pin=validPin(b.pin),marhalah=opt(b.marhalah,100);
if(!Number.isInteger(weekday)||weekday<1||weekday>7||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw fail('Jadwal tidak valid.');if(!await one(c,'SELECT id FROM teachers WHERE id=? AND active=1',teacher))throw fail('Pengajar tidak ditemukan.');const hash=await mac(c,'pin:'+pin);if(await one(c,'SELECT id FROM groups WHERE pin_hash=?',hash))throw fail('PIN sudah digunakan kelompok lain.');if(await one(c,'SELECT id FROM groups WHERE teacher_id=? AND name=? COLLATE NOCASE',teacher,name))throw fail('Nama kelompok sudah digunakan oleh pengajar ini.');
await c.env.DB.batch([stmt(c,'INSERT INTO groups(id,legacy_name,name,teacher_id,leader,weekday,meeting_time,pin_hash,marhalah) VALUES(?,?,?,?,?,?,?,?,?)',id,'group:'+id,name,teacher,leader,weekday,time,hash,marhalah),log(c,id,'Administrator','group.create',id,null,{name,teacher,leader,weekday,time,marhalah})]);return c.json({id},201);});
app.post('/api/admin/groups/:id/pin',async c=>{const id=groupId(c),b=await body(c),pin=validPin(b.pin);await getGroup(c,id);const hash=await mac(c,'pin:'+pin);if(await one(c,'SELECT id FROM groups WHERE pin_hash=? AND id<>?',hash,id))throw fail('PIN sudah digunakan kelompok lain.');await c.env.DB.batch([stmt(c,'UPDATE groups SET pin_hash=?,pin_version=pin_version+1 WHERE id=?',hash,id),log(c,id,'Administrator','group.pin_reset',id,null,{reset:true})]);return c.json({ok:true});});
async function addMember(c:C,id:string){await activeGroup(c,id);const b=await body(c),mid=uid(),m={name:req(b.name,'Nama lengkap'),gender:gender(b.gender),phone:phone(b.phone),joined_on:date(b.joined_on)};if(m.joined_on>today())throw fail('Tanggal bergabung tidak boleh di masa depan.');await c.env.DB.batch([stmt(c,'INSERT INTO members(id,name,gender,phone) VALUES(?,?,?,?)',mid,m.name,m.gender,m.phone),stmt(c,'INSERT INTO memberships(id,member_id,group_id,joined_on) VALUES(?,?,?,?)',uid(),mid,id,m.joined_on),log(c,id,actor(c),'member.create',mid,null,m)]);return c.json({id:mid},201);}
app.post('/api/admin/groups/:id/members',c=>addMember(c,groupId(c)));
app.post('/api/portal/members',c=>addMember(c,groupId(c)));
app.post('/api/admin/members/:id/transfer',async c=>{const mid=c.req.param('id'),b=await body(c),to=req(b.group_id,'Kelompok tujuan'),d=date(b.date);const current=await one(c,'SELECT x.* FROM memberships x JOIN members m ON m.id=x.member_id WHERE x.member_id=? AND x.ended_on IS NULL AND m.archived_on IS NULL',mid);if(!current||current.group_id===to)throw fail('Pilih kelompok tujuan yang berbeda.');if(d<=current.joined_on||d>today())throw fail('Tanggal pindah harus setelah tanggal bergabung dan tidak di masa depan.');await activeGroup(c,to);if(await one(c,'SELECT 1 FROM attendance a JOIN meetings m ON m.id=a.meeting_id WHERE a.member_id=? AND m.group_id=? AND m.meeting_date>=? AND m.deleted_at IS NULL',mid,current.group_id,d))throw fail('Tanggal pindah bertabrakan dengan riwayat absensi. Pilih tanggal setelah pertemuan terakhir.');await c.env.DB.batch([stmt(c,'UPDATE memberships SET ended_on=? WHERE id=?',d,current.id),stmt(c,'INSERT INTO memberships(id,member_id,group_id,joined_on) VALUES(?,?,?,?)',uid(),mid,to,d),log(c,to,'Administrator','member.transfer',mid,current,{group_id:to,joined_on:d})]);return c.json({ok:true});});
app.get('/api/admin/groups/:id',c=>groupOverview(c,groupId(c)));
app.get('/api/portal/overview',c=>groupOverview(c,groupId(c)));
// Derive the target from the verified group session, never from the request body.
app.post('/api/portal/schedule',async c=>{
  const id=groupId(c),old=await activeGroup(c,id),b=await body(c);
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['weekday','meeting_time'].includes(k)))throw fail('Hanya hari dan jam tarbiyah yang dapat diubah.');
  const weekday=b.weekday,meeting_time=b.meeting_time;
  if(!Number.isInteger(weekday)||weekday<1||weekday>7||typeof meeting_time!=='string'||meeting_time.length!==5||!/^([01]\d|2[0-3]):[0-5]\d$/.test(meeting_time))throw fail('Hari atau jam tarbiyah tidak valid.');
  if(weekday!==old.weekday||meeting_time!==old.meeting_time){
    await c.env.DB.batch([
      stmt(c,'UPDATE groups SET weekday=?,meeting_time=? WHERE id=?',weekday,meeting_time,id),
      log(c,id,actor(c)+' — '+old.leader,'group.schedule_update',id,{weekday:old.weekday,meeting_time:old.meeting_time},{weekday,meeting_time})
    ]);
  }
  return c.json({ok:true,weekday,meeting_time});
});
app.get('/api/admin/members/:id/history',async c=>{const id=c.req.param('id');return c.json({memberships:await rows(c,'SELECT x.*,g.name group_name,t.name group_teacher FROM memberships x JOIN groups g ON g.id=x.group_id JOIN teachers t ON t.id=g.teacher_id WHERE x.member_id=? ORDER BY joined_on DESC',id),attendance:await rows(c,'SELECT a.status,m.meeting_date,g.name group_name,m.teacher_name FROM attendance a JOIN meetings m ON m.id=a.meeting_id JOIN groups g ON g.id=m.group_id WHERE a.member_id=? AND m.deleted_at IS NULL ORDER BY m.meeting_date DESC',id)});});
async function roster(c:C,id:string){const d=date(c.req.query('date'));const g=await getGroup(c,id);const old=await one(c,'SELECT * FROM meetings WHERE group_id=? AND week_start=?',id,weekStart(d));const members=await rows(c,'SELECT DISTINCT m.id,m.name FROM members m JOIN memberships x ON x.member_id=m.id WHERE x.group_id=? AND x.joined_on<=? AND (x.ended_on IS NULL OR x.ended_on>?) AND (x.removed_on IS NULL OR x.removed_on>?) ORDER BY m.name',id,d,d,d);if(old?.deleted_at)return c.json({group:g,members,meeting:old,records:[],archived:true});const records=old?await rows(c,'SELECT member_id,status FROM attendance WHERE meeting_id=?',old.id):[];if(old?.meeting_date===d&&old.state==='held'){const prior=await rows(c,'SELECT m.id,m.name FROM attendance a JOIN members m ON m.id=a.member_id WHERE a.meeting_id=? ORDER BY m.name',old.id);return c.json({group:g,members:prior,meeting:old,records});}return c.json({group:g,members,meeting:old,records});}
app.get('/api/admin/groups/:id/roster',c=>roster(c,groupId(c)));
app.get('/api/portal/roster',c=>roster(c,groupId(c)));
async function saveMeeting(c:C,id:string){const g=await getGroup(c,id),b=await body(c),d=date(b.meeting_date),week=weekStart(d),reporter=g.leader,state=b.state;if(d>today())throw fail('Tanggal pertemuan tidak boleh di masa depan.');if(state!=='held'&&state!=='cancelled')throw fail('Status kegiatan tidak valid.');
const previous=await one(c,'SELECT * FROM meetings WHERE group_id=? AND week_start=?',id,week),mid=previous?.id||uid();if(previous?.deleted_at)throw fail('Laporan minggu ini ada di arsip. Pulihkan melalui Riwayat Kegiatan terlebih dahulu.',409);if(!g.active&&!previous)throw fail('Kelompok sudah diarsipkan; tidak dapat membuat pertemuan baru.',409);const previousAttendance=previous?await rows(c,'SELECT member_id,status FROM attendance WHERE meeting_id=? ORDER BY member_id',mid):[];
if(previous&&b.version!==previous.updated_at)throw fail('Laporan telah berubah. Muat ulang sebelum menyimpan.',409);if(!previous&&b.version)throw fail('Laporan tidak ditemukan. Muat ulang.',409);
let surah=null,verse=null,material=null,notes=opt(b.notes),reason=null;let records:{member_id:string,status:string}[]=[];
if(state==='held'){surah=Number(b.surah);verse=Number(b.verse);if(!Number.isInteger(surah)||!surahs[surah-1]||!Number.isInteger(verse)||verse<1||verse>surahs[surah-1].verses)throw fail('Surah atau nomor ayat tidak valid.');material=req(b.material,'Materi',3000);const members=previous?.state==='held'&&previous.meeting_date===d?previousAttendance:await rows(c,'SELECT member_id FROM memberships WHERE group_id=? AND joined_on<=? AND (ended_on IS NULL OR ended_on>?) AND (removed_on IS NULL OR removed_on>?)',id,d,d,d);if(!members.length)throw fail('Tidak ada anggota untuk pertemuan ini. Tambahkan anggota dahulu.');if(!Array.isArray(b.attendance)||b.attendance.length!==members.length)throw fail('Seluruh status hadir anggota wajib diisi.');const valid=new Set(members.map(m=>m.member_id));for(const a of b.attendance){if(!valid.delete(a.member_id)||!['H','S','I','A'].includes(a.status))throw fail('Kehadiran tidak valid.');records.push({member_id:a.member_id,status:a.status});}if(valid.size)throw fail('Seluruh status hadir anggota wajib diisi.');}else reason=req(b.reason,'Alasan pembatalan',2000);
const stamp=new Date().toISOString(),record={group_id:id,week_start:week,meeting_date:d,teacher_name:g.teacher,reporter,state,surah,verse,material,notes,reason,updated_at:stamp};
const meetingWrite=previous?[
stmt(c,'UPDATE meetings SET meeting_date=?,teacher_name=?,reporter=?,state=?,surah=?,verse=?,material=?,notes=?,reason=?,updated_at=? WHERE id=? AND updated_at=?',d,g.teacher,reporter,state,surah,verse,material,notes,reason,stamp,mid,previous.updated_at),
stmt(c,"INSERT INTO audit_logs(id,actor,action,target_id) SELECT ?,NULL,'guard',? WHERE changes()=0",uid(),mid)
]:[stmt(c,'INSERT INTO meetings(id,group_id,week_start,meeting_date,teacher_name,reporter,state,surah,verse,material,notes,reason,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',mid,id,week,d,g.teacher,reporter,state,surah,verse,material,notes,reason,stamp)];
const statements=[...meetingWrite,stmt(c,'DELETE FROM attendance WHERE meeting_id=?',mid),...records.map(a=>stmt(c,'INSERT INTO attendance(meeting_id,member_id,status) VALUES(?,?,?)',mid,a.member_id,a.status)),log(c,id,actor(c)+' — '+reporter,previous?'meeting.edit':'meeting.create',mid,previous?{meeting:previous,attendance:previousAttendance}:null,{meeting:record,attendance:records})];await c.env.DB.batch(statements);return c.json({id:mid,updated_at:stamp});}
app.post('/api/admin/groups/:id/meetings',c=>saveMeeting(c,groupId(c)));
app.post('/api/portal/meetings',c=>saveMeeting(c,groupId(c)));
// Data master lifecycle — soft deletion and audit logs keep historical records intact.
async function teacherRow(c:C,id:string){const t=await one(c,'SELECT id,name,phone,active FROM teachers WHERE id=?',id);if(!t)throw fail('Pengajar tidak ditemukan.',404);return t;}
app.post('/api/admin/teachers/:id/update',async c=>{const id=c.req.param('id'),old=await teacherRow(c,id),b=await body(c),next={name:req(b.name,'Nama pengajar'),phone:phone(b.phone)};await c.env.DB.batch([stmt(c,'UPDATE teachers SET name=?,phone=? WHERE id=?',next.name,next.phone,id),log(c,null,'Administrator','teacher.edit',id,old,{...old,...next})]);return c.json({ok:true});});
app.post('/api/admin/teachers/:id/archive',async c=>{const id=c.req.param('id'),old=await teacherRow(c,id);if(!old.active)throw fail('Pengajar sudah diarsipkan.');if(await one(c,'SELECT id FROM groups WHERE teacher_id=? AND active=1',id))throw fail('Pengajar masih membina kelompok aktif. Ganti pengajar kelompok atau arsipkan kelompok terlebih dahulu.',409);await c.env.DB.batch([stmt(c,'UPDATE teachers SET active=0 WHERE id=?',id),log(c,null,'Administrator','teacher.archive',id,old,{...old,active:0})]);return c.json({ok:true});});
app.post('/api/admin/teachers/:id/restore',async c=>{const id=c.req.param('id'),old=await teacherRow(c,id);if(old.active)throw fail('Pengajar sudah aktif.');await c.env.DB.batch([stmt(c,'UPDATE teachers SET active=1 WHERE id=?',id),log(c,null,'Administrator','teacher.restore',id,old,{...old,active:1})]);return c.json({ok:true});});
app.post('/api/admin/groups/:id/update',async c=>{const id=groupId(c),old=await getGroup(c,id),b=await body(c),name=req(b.name,'Nama kelompok'),teacher_id=req(b.teacher_id,'Pengajar'),leader=req(b.leader,'Ketua kelompok'),weekday=Number(b.weekday),meeting_time=req(b.meeting_time,'Jam'),marhalah=b.marhalah===undefined?old.marhalah:opt(b.marhalah,100);
if(!Number.isInteger(weekday)||weekday<1||weekday>7||!/^([01]\d|2[0-3]):[0-5]\d$/.test(meeting_time))throw fail('Jadwal tidak valid.');if(!await one(c,'SELECT id FROM teachers WHERE id=? AND active=1',teacher_id))throw fail('Pilih pengajar aktif.');if(await one(c,'SELECT id FROM groups WHERE teacher_id=? AND name=? COLLATE NOCASE AND id<>?',teacher_id,name,id))throw fail('Nama kelompok sudah digunakan oleh pengajar ini.');
await c.env.DB.batch([stmt(c,'UPDATE groups SET name=?,teacher_id=?,leader=?,weekday=?,meeting_time=?,marhalah=? WHERE id=?',name,teacher_id,leader,weekday,meeting_time,marhalah,id),log(c,id,'Administrator','group.edit',id,old,{...old,name,teacher_id,leader,weekday,meeting_time,marhalah})]);return c.json({ok:true});});
app.post('/api/admin/groups/:id/archive',async c=>{const id=groupId(c),old=await getGroup(c,id);if(!old.active)throw fail('Kelompok sudah diarsipkan.');if(await one(c,'SELECT x.id FROM memberships x JOIN members m ON m.id=x.member_id WHERE x.group_id=? AND x.ended_on IS NULL AND m.archived_on IS NULL',id))throw fail('Kelompok masih memiliki anggota aktif. Pindahkan atau arsipkan anggota terlebih dahulu.',409);await c.env.DB.batch([stmt(c,'UPDATE groups SET active=0,pin_version=pin_version+1 WHERE id=?',id),log(c,id,'Administrator','group.archive',id,old,{...old,active:0})]);return c.json({ok:true});});
app.post('/api/admin/groups/:id/restore',async c=>{const id=groupId(c),old=await getGroup(c,id);if(old.active)throw fail('Kelompok sudah aktif.');if(!old.teacher_active)throw fail('Aktifkan atau ganti pengajar terlebih dahulu.',409);await c.env.DB.batch([stmt(c,'UPDATE groups SET active=1,pin_version=pin_version+1 WHERE id=?',id),log(c,id,'Administrator','group.restore',id,old,{...old,active:1})]);return c.json({ok:true});});
async function memberRow(c:C,id:string){const m=await one(c,'SELECT m.id,m.name,m.gender,m.phone,m.archived_on,x.id membership_id,x.group_id,x.joined_on,x.ended_on,x.removed_on FROM members m JOIN memberships x ON x.member_id=m.id WHERE m.id=? ORDER BY x.joined_on DESC,x.rowid DESC LIMIT 1',id);if(!m)throw fail('Peserta tidak ditemukan.',404);const a=c.get('auth');if(a.role==='group'&&m.group_id!==a.group)throw fail('Peserta tidak ditemukan dalam kelompok ini.',404);return m;}
async function editMember(c:C,id:string){const old=await memberRow(c,id),b=await body(c),name=req(b.name,'Nama lengkap'),sex=gender(b.gender),wa=phone(b.phone),joined=b.joined_on===undefined?old.joined_on:date(b.joined_on);
if(joined>today())throw fail('Tanggal bergabung tidak boleh di masa depan.');if(joined!==old.joined_on){if(old.archived_on)throw fail('Aktifkan anggota sebelum mengubah tanggal bergabung.');const prior=await one(c,'SELECT MAX(ended_on) ended FROM memberships WHERE member_id=? AND id<>?',id,old.membership_id);if(prior?.ended&&joined<prior.ended)throw fail('Tanggal bergabung bertabrakan dengan riwayat kelompok sebelumnya.');if(await one(c,'SELECT a.member_id FROM attendance a JOIN meetings m ON m.id=a.meeting_id WHERE a.member_id=? AND m.group_id=? AND m.deleted_at IS NULL AND m.meeting_date>=? AND m.meeting_date<?',id,old.group_id,old.joined_on,joined))throw fail('Tanggal bergabung tidak boleh melewati riwayat absensi yang sudah ada.');}
await c.env.DB.batch([stmt(c,'UPDATE members SET name=?,gender=?,phone=? WHERE id=?',name,sex,wa,id),stmt(c,'UPDATE memberships SET joined_on=? WHERE id=?',joined,old.membership_id),log(c,old.group_id,actor(c),'member.edit',id,old,{...old,name,gender:sex,phone:wa,joined_on:joined})]);return c.json({ok:true});}
async function archiveMember(c:C,id:string){const old=await memberRow(c,id);if(old.archived_on)throw fail('Peserta sudah diarsipkan.');if(old.ended_on)throw fail('Keanggotaan aktif tidak ditemukan.',409);const d=today(),ended=d<=old.joined_on?plusDays(old.joined_on,1):d;await c.env.DB.batch([stmt(c,'UPDATE memberships SET ended_on=?,removed_on=? WHERE id=? AND ended_on IS NULL',ended,d,old.membership_id),stmt(c,'UPDATE members SET archived_on=? WHERE id=?',d,id),log(c,old.group_id,actor(c),'member.archive',id,old,{...old,ended_on:ended,removed_on:d,archived_on:d})]);return c.json({ok:true});}
async function restoreMember(c:C,id:string){const old=await memberRow(c,id);if(!old.archived_on)throw fail('Peserta sudah aktif.');const b=await body(c),a=c.get('auth'),target=a.role==='admin'&&b.group_id?req(b.group_id,'Kelompok tujuan'):old.group_id;await activeGroup(c,target);const d=today();const same=target===old.group_id&&old.archived_on===d;const statements=[stmt(c,'UPDATE members SET archived_on=NULL WHERE id=?',id)];if(same){statements.push(stmt(c,'UPDATE memberships SET ended_on=NULL,removed_on=NULL WHERE id=?',old.membership_id));}else{const joined=old.ended_on&&old.ended_on>d?old.ended_on:d;if(joined>d)throw fail('Untuk pindah kelompok pada hari pengarsipan, pulihkan pada kelompok semula terlebih dahulu atau tunggu hari berikutnya.');statements.push(stmt(c,'INSERT INTO memberships(id,member_id,group_id,joined_on) VALUES(?,?,?,?)',uid(),id,target,joined));}statements.push(log(c,target,actor(c),'member.restore',id,old,{group_id:target,archived_on:null,joined_on:same?old.joined_on:d}));await c.env.DB.batch(statements);return c.json({ok:true});}
for(const prefix of ['/api/admin/members','/api/portal/members']){
  app.post(prefix+'/:id/update',c=>editMember(c,req(c.req.param('id'),'Peserta')));
  app.post(prefix+'/:id/archive',c=>archiveMember(c,req(c.req.param('id'),'Peserta')));
  app.post(prefix+'/:id/restore',c=>restoreMember(c,req(c.req.param('id'),'Peserta')));
}
async function changeMeetingArchive(c:C,id:string,group:string,restore:boolean){const old=await one(c,'SELECT * FROM meetings WHERE id=? AND group_id=?',id,group);if(!old)throw fail('Laporan tidak ditemukan.',404);if(restore?!old.deleted_at:!!old.deleted_at)throw fail(restore?'Laporan masih aktif.':'Laporan sudah diarsipkan.');const b=await body(c),why=restore?null:req(b.reason,'Alasan penghapusan',500),stamp=new Date().toISOString();
await c.env.DB.batch([stmt(c,'UPDATE meetings SET deleted_at=?,deleted_reason=?,updated_at=? WHERE id=? AND updated_at=?',restore?null:stamp,why,stamp,id,old.updated_at),stmt(c,"INSERT INTO audit_logs(id,actor,action,target_id) SELECT ?,NULL,'guard',? WHERE changes()=0",uid(),id),log(c,group,actor(c),restore?'meeting.restore':'meeting.archive',id,old,{...old,deleted_at:restore?null:stamp,deleted_reason:why,updated_at:stamp})]);return c.json({ok:true});}
app.post('/api/admin/groups/:id/meetings/:mid/archive',c=>changeMeetingArchive(c,c.req.param('mid'),groupId(c),false));
app.post('/api/admin/groups/:id/meetings/:mid/restore',c=>changeMeetingArchive(c,c.req.param('mid'),groupId(c),true));
app.post('/api/portal/meetings/:mid/archive',c=>changeMeetingArchive(c,c.req.param('mid'),groupId(c),false));
app.post('/api/portal/meetings/:mid/restore',c=>changeMeetingArchive(c,c.req.param('mid'),groupId(c),true));
app.get('/api/admin/audit',async c=>c.json(await rows(c,'SELECT a.id,a.actor,a.action,a.target_id,a.created_at,a.before_json,a.after_json,g.name group_name,t.name group_teacher FROM audit_logs a LEFT JOIN groups g ON g.id=a.group_id LEFT JOIN teachers t ON t.id=g.teacher_id ORDER BY a.created_at DESC LIMIT 200')));
app.get('/api/portal/audit',async c=>c.json(await rows(c,'SELECT action,actor,created_at,target_id FROM audit_logs WHERE group_id=? ORDER BY created_at DESC LIMIT 50',groupId(c))));
app.all('/api/*',c=>c.json({error:'Endpoint tidak ditemukan.'},404));
export default app;
