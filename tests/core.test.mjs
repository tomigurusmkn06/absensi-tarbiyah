import {inflateSync} from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['worker/index.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {default:app}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
class DB {
  constructor(){this.db=new DatabaseSync(':memory:');for(const f of ['0001_initial.sql','0002_unique_pin.sql','0003_branding.sql','0004_master_lifecycle.sql','0005_group_marhalah.sql','0006_group_names_per_teacher.sql'])this.db.exec(readFileSync('migrations/'+f,'utf8'));}
  prepare(sql){const db=this.db;return {bind(...args){const s=db.prepare(sql);return {async all(){return{results:s.all(...args)}},async first(){return s.get(...args)||null},async run(){return s.run(...args)}}}}}
  async batch(stmts){this.db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());this.db.exec('COMMIT');return out;}catch(e){this.db.exec('ROLLBACK');throw e;}}
}
const env={DB:new DB(),ADMIN_USERNAME:'admin',ADMIN_PASSWORD:'Test-Long-Password-Only',APP_SECRET:'For-In-Memory-Test-Only-long-secret-32-characters'};
let admin='',group='',group2='';
async function request(path,body,cookie='',expected=200,fixture=env){const r=await app.request('https://example.test/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','Cookie':cookie},body:body===undefined?undefined:JSON.stringify(body)},fixture);let value=await r.json();assert.equal(r.status,expected,JSON.stringify(value));return{value,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}}
const current=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Makassar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const past=n=>{const d=new Date(current+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10)};
test('pendataan, PIN, absensi, koreksi, pembatalan, perpindahan dan pembatasan data',async()=>{
  await request('/admin/overview',undefined,'',401);
  await request('/portal/overview',undefined,'',401);
  const login=await request('/login/admin',{username:'admin',password:env.ADMIN_PASSWORD});admin=login.cookie;
  assert.ok(admin.startsWith('tarbiyah_session='));
  const defaultBrand=(await request('/branding')).value;
  assert.deepEqual(defaultBrand,{color:'#065F46',logo:null});
  await request('/admin/branding',{color:'#123456',logo:null},'',401);
  await request('/admin/branding',{color:'red',logo:null},admin,400);
  await request('/admin/branding',{color:'#123456',logo:'data:image/svg+xml;base64,PHN2Zz4='},admin,400);
  await request('/admin/branding',{color:'#A1B2C3',logo:'data:image/png;base64,YWJj'},admin,400);
  const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXTYAAAAASUVORK5CYII=';
  const branded=(await request('/admin/branding',{color:'#b45309',logo},admin)).value;
  assert.deepEqual(branded,{color:'#B45309',logo});
  assert.deepEqual((await request('/branding')).value,branded);
  assert.deepEqual((await request('/admin/branding',{color:'#065F46',logo:null},admin)).value,defaultBrand);
  const t=(await request('/admin/teachers',{name:'Pengajar Uji'},admin,201)).value.id;
  const g=(await request('/admin/groups',{name:'Kelompok A',leader:'Ketua A',teacher_id:t,weekday:1,meeting_time:'19:30',pin:'564913'},admin,201)).value.id;
  const h=(await request('/admin/groups',{name:'Kelompok B',leader:'Ketua B',teacher_id:t,weekday:3,meeting_time:'18:30',pin:'854721'},admin,201)).value.id;
  await request('/admin/groups',{name:'Kelompok C',leader:'Ketua C',teacher_id:t,weekday:3,meeting_time:'18:30',pin:'564913'},admin,400);
  const publicList=(await request('/public/groups')).value;
  assert.equal(publicList.length,2);assert.ok(!('pin_hash' in publicList[0]));
  await request('/login/group',{group:g,pin:'111111'},'',401);
  group=(await request('/login/group',{group:g,pin:'564913'})).cookie;
  group2=(await request('/login/group',{group:h,pin:'854721'})).cookie;
  const m1=(await request('/portal/members',{name:'Peserta Satu Uji',gender:'L',phone:'081234567890',joined_on:past(28)},group,201)).value.id;
  const m2=(await request('/portal/members',{name:'Peserta Dua Uji',gender:'L',joined_on:past(28)},group,201)).value.id;
  const m3=(await request('/portal/members',{name:'Peserta Kelompok B Uji',gender:'P',joined_on:past(28)},group2,201)).value.id;
  assert.ok(m3);assert.equal((await request('/portal/overview',undefined,group)).value.members.length,2);
  await request('/admin/groups/'+h,undefined,group,401);
  const d=past(14),base={meeting_date:d,state:'held',surah:2,verse:45,material:'Materi Uji'};
  const roster=(await request('/portal/roster?date='+d,undefined,group)).value;
  assert.equal(roster.members.length,2);
  await request('/portal/meetings',{...base,attendance:[{member_id:m1,status:'H'}]},group,400);
  await request('/portal/meetings',{...base,verse:287,attendance:[{member_id:m1,status:'H'},{member_id:m2,status:'H'}]},group,400);
  const first=(await request('/portal/meetings',{...base,attendance:[{member_id:m1,status:'H'},{member_id:m2,status:'I'}]},group)).value;
  assert.equal((await request('/portal/overview',undefined,group)).value.meetings[0].present,1);
  assert.equal((await request('/portal/overview',undefined,group)).value.meetings[0].reporter,'Ketua A');
  await request('/portal/meetings',{...base,attendance:[{member_id:m1,status:'H'},{member_id:m2,status:'H'}]},group,409);
  const amended=(await request('/portal/meetings',{...base,reporter:'Nama buatan',version:first.updated_at,attendance:[{member_id:m1,status:'H'},{member_id:m2,status:'H'}]},group)).value;
  assert.equal(amended.id,first.id);
  assert.equal((await request('/portal/overview',undefined,group)).value.meetings[0].present,2);
  assert.equal((await request('/portal/overview',undefined,group)).value.meetings[0].reporter,'Ketua A');
  await request('/portal/meetings',{meeting_date:past(7),state:'cancelled',reason:'Libur'},group);
  const result=(await request('/portal/overview',undefined,group)).value;
  assert.equal(result.meetings.length,2);assert.equal(result.meetings[0].total,0);assert.equal(result.meetings[0].reporter,'Ketua A');
  await request('/admin/members/'+m1+'/transfer',{group_id:h,date:current},admin);
  const his=(await request('/admin/members/'+m1+'/history',undefined,admin)).value;
  assert.equal(his.memberships.length,2);assert.equal(his.attendance.length,1);
  const g2=(await request('/portal/overview',undefined,group2)).value;
  assert.equal(g2.members.length,2);assert.equal(g2.members.find(m=>m.id===m1).total,0);
  assert.equal((await request('/admin/overview',undefined,admin)).value.members.find(m=>m.id===m1).total,1);
  await request('/admin/groups/'+g+'/pin',{pin:'469523'},admin);
  await request('/portal/overview',undefined,group,401);
  const audit=(await request('/admin/audit',undefined,admin)).value;
  assert.ok(audit.some(x=>x.action==='branding.update'));assert.ok(audit.some(x=>x.action==='meeting.edit'));assert.ok(audit.some(x=>x.action==='member.transfer'));
});

test('CRUD pengajar, kelompok, peserta dan laporan; arsip aman, pulihkan, isolasi portal',async()=>{
  const t=(await request('/admin/teachers',{name:'Pengajar CRUD'},admin,201)).value.id;
  const t2=(await request('/admin/teachers',{name:'Pengajar Pengganti'},admin,201)).value.id;
  const g=(await request('/admin/groups',{name:'Kelompok CRUD',leader:'Ketua CRUD',teacher_id:t,weekday:2,meeting_time:'19:00',pin:'634172'},admin,201)).value.id;
  const g2=(await request('/admin/groups',{name:'Kelompok CRUD 2',leader:'Ketua CRUD 2',teacher_id:t2,weekday:4,meeting_time:'18:00',pin:'643172'},admin,201)).value.id;
  const a=(await request('/login/group',{group:g,pin:'634172'})).cookie;
  const b=(await request('/login/group',{group:g2,pin:'643172'})).cookie;
  await request('/admin/teachers/'+t+'/update',{name:'Pengajar CRUD Ubah',phone:'08123456789'},admin);
  await request('/admin/teachers/'+t+'/archive',{},admin,409);
  await request('/admin/groups/'+g+'/update',{name:'Kelompok CRUD Ubah',teacher_id:t,leader:'Ketua Baru',weekday:5,meeting_time:'20:00'},admin);
  assert.equal((await request('/portal/overview',undefined,a)).value.group.leader,'Ketua Baru');
  const m=(await request('/portal/members',{name:'Anggota CRUD',gender:'L',joined_on:past(21)},a,201)).value.id;
  const same=(await request('/portal/members',{name:'Anggota Hari Ini',gender:'P',joined_on:current},a,201)).value.id;
  await request('/admin/groups/'+g+'/archive',{},admin,409);
  await request('/portal/members/'+m+'/archive',{},b,404);
  await request('/portal/members/'+m+'/update',{name:'Nama Salah',gender:'L'},b,404);
  await request('/portal/members/'+m+'/update',{name:'Anggota Ubah',gender:'P',phone:'081234567890',joined_on:past(21)},a);
  const meeting=(await request('/portal/meetings',{meeting_date:past(14),state:'held',surah:1,verse:7,material:'Akhlak',attendance:[{member_id:m,status:'H'}]},a)).value;
  await request('/portal/meetings/'+meeting.id+'/archive',{reason:'Laporan salah'},b,404);
  await request('/portal/meetings/'+meeting.id+'/archive',{reason:''},a,400);
  await request('/portal/meetings/'+meeting.id+'/archive',{reason:'Laporan salah'},a);
  let detail=(await request('/portal/overview',undefined,a)).value;
  assert.equal(detail.meetings.length,0);assert.equal(detail.deletedMeetings.length,1);assert.equal(detail.members.find(x=>x.id===m).total,0);
  await request('/portal/meetings',{meeting_date:past(14),state:'cancelled',reason:'Libur'},a,409);
  await request('/portal/meetings/'+meeting.id+'/restore',{},a);
  detail=(await request('/portal/overview',undefined,a)).value;
  assert.equal(detail.meetings.length,1);assert.equal(detail.deletedMeetings.length,0);assert.equal(detail.members.find(x=>x.id===m).present,1);
  await request('/portal/members/'+m+'/archive',{},a);
  await request('/portal/members/'+same+'/archive',{},a);
  detail=(await request('/portal/overview',undefined,a)).value;
  assert.equal(detail.members.filter(x=>!x.archived_on).length,0);
  assert.equal(detail.members.find(x=>x.id===m).total,1);
  assert.equal((await request('/portal/roster?date='+current,undefined,a)).value.members.length,0);
  assert.equal((await request('/portal/roster?date='+past(14),undefined,a)).value.members.length,1);
  await request('/portal/members/'+m+'/restore',{},a);
  await request('/admin/members/'+same+'/restore',{},admin);
  assert.equal((await request('/portal/roster?date='+current,undefined,a)).value.members.length,2);
  assert.equal((await request('/admin/members/'+m+'/history',undefined,admin)).value.attendance.length,1);
  await request('/admin/members/'+m+'/archive',{},admin);
  await request('/admin/members/'+same+'/archive',{},admin);
  await request('/admin/groups/'+g+'/archive',{},admin);
  assert.equal((await request('/public/groups')).value.some(x=>x.id===g),false);
  await request('/portal/overview',undefined,a,401);
  await request('/login/group',{group:g,pin:'634172'},'',401);
  await request('/admin/teachers/'+t+'/archive',{},admin);
  await request('/admin/groups/'+g+'/restore',{},admin,409);
  await request('/admin/teachers/'+t+'/restore',{},admin);
  await request('/admin/groups/'+g+'/restore',{},admin);
  await request('/admin/members/'+m+'/restore',{},admin);
  const newSession=(await request('/login/group',{group:g,pin:'634172'})).cookie;
  detail=(await request('/portal/overview',undefined,newSession)).value;
  assert.equal(detail.members.find(x=>x.id===m).archived_on,null);
  assert.equal(detail.members.find(x=>x.id===m).present,1);
  const audit=(await request('/admin/audit',undefined,admin)).value;
  for(const action of ['teacher.edit','teacher.archive','teacher.restore','group.edit','group.archive','group.restore','member.edit','member.archive','member.restore','meeting.archive','meeting.restore'])assert.ok(audit.some(x=>x.action===action),action);
});

test('PWA manifest dan ikon publik mengikuti logo admin, dengan ukuran yang benar',async()=>{
  const base='https://example.test';
  const read=path=>app.request(base+path,{},env);
  let response=await read('/api/pwa/manifest.webmanifest');
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/application\/manifest\+json/);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const before=await response.json();
  assert.equal(before.id,'/');assert.equal(before.scope,'/');assert.equal(before.start_url,'/');
  assert.equal(before.icons[0].src,'/icons/icon-192.png');
  const fallback=await read('/api/pwa/icon-192.png');assert.equal(fallback.status,302);assert.equal(fallback.headers.get('location'),'/icons/icon-192.png');
  const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAoCAYAAABpYH0BAAAAfUlEQVR4nO3WsQ2AMAwAQcIIWYztWJeMkOIKhPirXVgvFx7HxryvZzfzZ+fbC3xdAVEBUQFRAVEB0ehNMV0gKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiBaHZQEO5+JcOcAAAAASUVORK5CYII=';
  const other='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAoCAYAAABpYH0BAAAAfUlEQVR4nO3WsQ2AMAwAQcIqaZidJckIKa5AiL/ahfVy4XFs3PN6djN/dr69wNcVEBUQFRAVEBUQjd4U0wWiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqICogKiAqIFaDkEN/6WrDAAAAAASUVORK5CYII=';
  await request('/admin/branding',{color:'#123456',logo},admin);
  const manifest=await (await read('/api/pwa/manifest.webmanifest')).json();
  assert.equal(manifest.theme_color,'#123456');assert.equal(manifest.display,'standalone');assert.equal(manifest.icons.length,3);
  const rgbAt=(png,x,y)=>{
    const width=png.readUInt32BE(16),row=width*3+1,parts=[];
    for(let offset=8;offset+12<=png.length;){const n=png.readUInt32BE(offset),type=png.toString('ascii',offset+4,offset+8);if(type==='IDAT')parts.push(png.subarray(offset+8,offset+8+n));offset+=12+n;}
    const scan=inflateSync(Buffer.concat(parts));
    assert.equal(scan[row*y],1);
    const out=[0,0,0];
    for(let i=0;i<=x;i++)for(let c=0;c<3;c++)out[c]=(out[c]+scan[row*y+1+i*3+c])&255;
    return out;
  };
  for(const icon of manifest.icons){
    assert.match(icon.src,/^\/api\/pwa\/icon-/);
    const r=await read(icon.src);assert.equal(r.status,200,icon.src);assert.equal(r.headers.get('content-type'),'image/png');assert.equal(r.headers.get('cache-control'),'no-store');
    const png=Buffer.from(await r.arrayBuffer()),size=Number(icon.sizes.split('x')[0]);
    assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
    assert.deepEqual(rgbAt(png,0,0),[255,255,255]);
    assert.deepEqual(rgbAt(png,Math.floor(size/2),Math.floor(size/2)),[18,150,79]);
    assert.deepEqual(rgbAt(png,2,Math.floor(size/2)),[255,255,255]);
    if(icon.purpose==='maskable')assert.deepEqual(rgbAt(png,Math.floor(size*0.19),Math.floor(size/2)),[255,255,255]);
  }
  // A color/logo change changes the image URL, preventing stale HTTP icon reuse.
  await request('/admin/branding',{color:'#654321',logo:other},admin);
  const updated=await (await read('/api/pwa/manifest.webmanifest')).json();
  assert.notEqual(updated.icons[0].src,manifest.icons[0].src);
  const changed=Buffer.from(await (await read(updated.icons[0].src)).arrayBuffer());
  assert.deepEqual(rgbAt(changed,96,96),[170,35,40]);
  assert.equal((await read('/api/pwa/invalid.png')).status,404);
  await request('/admin/branding',{color:'#065F46',logo:null},admin);
  assert.equal((await (await read('/api/pwa/manifest.webmanifest')).json()).icons[0].src,'/icons/icon-192.png');
});

test('Migrasi marhalah menjaga kelompok, peserta, PIN dan riwayat lama',()=>{
  const db=new DatabaseSync(':memory:');
  for(const f of ['0001_initial.sql','0002_unique_pin.sql','0003_branding.sql','0004_master_lifecycle.sql'])db.exec(readFileSync('migrations/'+f,'utf8'));
  db.exec(`
    INSERT INTO teachers(id,name) VALUES('t','Pengajar Lama');
    INSERT INTO groups(id,name,teacher_id,leader,weekday,meeting_time,pin_hash) VALUES('g','Kelompok Lama','t','Ketua Lama',1,'19:30','hash-lama');
    INSERT INTO members(id,name,gender) VALUES('p','Peserta Lama','L');
    INSERT INTO memberships(id,member_id,group_id,joined_on) VALUES('a','p','g','2026-01-01');
    INSERT INTO meetings(id,group_id,week_start,meeting_date,teacher_name,reporter,state,surah,verse,material) VALUES('m','g','2026-01-05','2026-01-05','Pengajar Lama','Ketua Lama','held',1,7,'Materi lama');
    INSERT INTO attendance(meeting_id,member_id,status) VALUES('m','p','H');
  `);
  const before=db.prepare('SELECT * FROM groups WHERE id=?').get('g');
  db.exec(readFileSync('migrations/0005_group_marhalah.sql','utf8'));
  const after=db.prepare('SELECT * FROM groups WHERE id=?').get('g');
  assert.deepEqual({...after},{...before,marhalah:null});
  assert.equal(db.prepare('SELECT group_id FROM memberships WHERE member_id=?').get('p').group_id,'g');
  assert.equal(db.prepare('SELECT material FROM meetings WHERE id=?').get('m').material,'Materi lama');
  assert.equal(db.prepare('SELECT status FROM attendance WHERE meeting_id=?').get('m').status,'H');
  db.close();
});

test('Marhalah dapat dibuat, diubah, dilihat dan dikosongkan tanpa mengubah laporan',async()=>{
  const teacher=(await request('/admin/teachers',{name:'Pengajar Marhalah'},admin,201)).value.id;
  const draft={name:'Kelompok Marhalah',leader:'Ketua Marhalah',teacher_id:teacher,weekday:1,meeting_time:'19:30',pin:'753159'};
  await request('/admin/groups',{...draft,marhalah:42},admin,400);
  await request('/admin/groups',{...draft,marhalah:'x'.repeat(101)},admin,400);
  const id=(await request('/admin/groups',{...draft,marhalah:'  Tingkatan uji 1  '},admin,201)).value.id;
  const adminPath='/admin/groups/'+id;
  let d=(await request(adminPath,undefined,admin)).value;
  assert.equal(d.group.marhalah,'Tingkatan uji 1');
  assert.equal((await request('/admin/overview',undefined,admin)).value.groups.find(g=>g.id===id).marhalah,'Tingkatan uji 1');
  assert.equal((await request('/public/groups')).value.find(g=>g.id===id).marhalah,'Tingkatan uji 1');
  const session=(await request('/login/group',{group:id,pin:'753159'})).cookie;
  assert.equal((await request('/portal/overview',undefined,session)).value.group.marhalah,'Tingkatan uji 1');
  await request(adminPath+'/update',{...draft,marhalah:'Tingkatan uji 2'},session,401);
  await request(adminPath+'/update',{...draft,marhalah:'x'.repeat(101)},admin,400);
  await request(adminPath+'/update',{...draft,marhalah:'Tingkatan uji 2'},admin);
  assert.equal((await request('/portal/overview',undefined,session)).value.group.marhalah,'Tingkatan uji 2');
  // Older clients can edit a group without accidentally clearing the new property.
  await request(adminPath+'/update',{...draft,leader:'Ketua pengganti'},admin);
  assert.equal((await request(adminPath,undefined,admin)).value.group.marhalah,'Tingkatan uji 2');
  await request(adminPath+'/update',{...draft,marhalah:'   '},admin);
  assert.equal((await request(adminPath,undefined,admin)).value.group.marhalah,null);
  const audit=(await request('/admin/audit',undefined,admin)).value;
  assert.ok(audit.some(x=>x.action==='group.edit'&&x.target_id===id&&JSON.parse(x.after_json).marhalah==='Tingkatan uji 2'));
});

test('PIN alfanumerik: kompatibilitas PIN lama, validasi, keunikan dan reset',async()=>{
  const fixture={...env,DB:new DB()};
  const call=(path,body,cookie='',expected=200)=>request(path,body,cookie,expected,fixture);
  const adminCookie=(await call('/login/admin',{username:'admin',password:fixture.ADMIN_PASSWORD})).cookie;
  const teacher=(await call('/admin/teachers',{name:'Pengajar PIN'},adminCookie,201)).value.id;
  const draft={name:'Kelompok Alpha',leader:'Ketua Alpha',teacher_id:teacher,weekday:1,meeting_time:'19:30',marhalah:'Tamhidiyah'};
  // Pre-existing PIN encoded by v0.5, including the original HMAC namespace.
  const legacyPin='001287';
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(fixture.APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('pin:'+legacyPin))).toString('hex');
  fixture.DB.db.prepare('INSERT INTO groups(id,legacy_name,name,teacher_id,leader,weekday,meeting_time,pin_hash) VALUES(?,?,?,?,?,?,?,?)').run('legacy','legacy-pin-key','Kelompok Lama',teacher,'Ketua Lama',1,'19:30',hash);
  const legacy=(await call('/login/group',{group:'legacy',pin:legacyPin})).cookie;
  assert.equal((await call('/portal/overview',undefined,legacy)).value.group.name,'Kelompok Lama');
  assert.equal(fixture.DB.db.prepare('SELECT pin_hash FROM groups WHERE id=?').get('legacy').pin_hash,hash);

  const initialPin='AbC123';
  const groupId=(await call('/admin/groups',{...draft,pin:initialPin},adminCookie,201)).value.id;
  const session=(await call('/login/group',{group:groupId,pin:initialPin})).cookie;
  await call('/login/group',{group:groupId,pin:'abc123'},'',401);
  await call('/admin/groups',{...draft,name:'Duplikat PIN',pin:initialPin},adminCookie,400);
  await call('/admin/groups',{...draft,name:'Duplikat Lama',pin:legacyPin},adminCookie,400);
  const alphaOnly=(await call('/admin/groups',{...draft,name:'PIN Huruf',pin:'ABCDEFGH'},adminCookie,201)).value.id;
  await call('/login/group',{group:alphaOnly,pin:'ABCDEFGH'});
  const maxLength='AbCdEf123456';
  const longer=(await call('/admin/groups',{...draft,name:'PIN Dua Belas',pin:maxLength},adminCookie,201)).value.id;
  await call('/login/group',{group:longer,pin:maxLength});
  for(const invalid of ['','abc12','AbCdEf1234567','ABC 123','ABC-123','ABC123\n','ＡＢＣ123',123456,null]){
    await call('/admin/groups',{...draft,name:'PIN Invalid',pin:invalid},adminCookie,400);
    await call('/admin/groups/'+groupId+'/pin',{pin:invalid},adminCookie,400);
    await call('/login/group',{group:groupId,pin:invalid},'',400);
  }
  await call('/admin/groups/'+groupId+'/pin',{pin:legacyPin},adminCookie,400);
  await call('/admin/groups/'+groupId+'/pin',{pin:'New987a'},session,401);
  const replacementPin='New987a';
  await call('/admin/groups/'+groupId+'/pin',{pin:replacementPin},adminCookie);
  await call('/portal/overview',undefined,session,401);
  await call('/login/group',{group:groupId,pin:initialPin},'',401);
  const replacement=(await call('/login/group',{group:groupId,pin:replacementPin})).cookie;
  const detail=(await call('/portal/overview',undefined,replacement)).value;
  assert.equal(detail.group.marhalah,'Tamhidiyah');
  assert.ok(!('pin_hash' in detail.group));
  const stored=fixture.DB.db.prepare('SELECT pin_hash,pin_version FROM groups WHERE id=?').get(groupId);
  assert.match(stored.pin_hash,/^[a-f0-9]{64}$/);
  assert.equal(stored.pin_version,2);
  const audit=JSON.stringify((await call('/admin/audit',undefined,adminCookie)).value);
  assert.ok(!audit.includes(initialPin)&&!audit.includes(replacementPin));
  // A numeric reset remains supported.
  await call('/admin/groups/'+groupId+'/pin',{pin:'008942'},adminCookie);
  await call('/login/group',{group:groupId,pin:'008942'});
  // Login throttling still applies to alphanumeric credentials.
  for(let i=0;i<8;i++)await call('/login/group',{group:longer,pin:'Wrong8'},'',401);
  for(let i=0;i<3;i++)await call('/login/group',{group:longer,pin:'Wrong8'},'',401);
  await call('/login/group',{group:longer,pin:'Wrong8'},'',429);
});

test('Migrasi nama kelompok mempertahankan semua data, indeks, PIN, dan foreign key',()=>{
  const db=new DatabaseSync(':memory:');
  for(const f of ['0001_initial.sql','0002_unique_pin.sql','0003_branding.sql','0004_master_lifecycle.sql','0005_group_marhalah.sql'])db.exec(readFileSync('migrations/'+f,'utf8'));
  db.exec(`
    INSERT INTO teachers(id,name) VALUES('t1','Pengajar Satu'),('t2','Pengajar Dua');
    INSERT INTO groups(id,name,teacher_id,leader,weekday,meeting_time,pin_hash,pin_version,marhalah) VALUES('g','Kelompok Sama','t1','Ketua Lama',4,'18:30','hash-lama',3,'Tamhidiyah');
    INSERT INTO members(id,name,gender) VALUES('p','Peserta Lama','L');
    INSERT INTO memberships(id,member_id,group_id,joined_on) VALUES('a','p','g','2026-01-01');
    INSERT INTO meetings(id,group_id,week_start,meeting_date,teacher_name,reporter,state,surah,verse,material) VALUES('m','g','2026-01-05','2026-01-05','Pengajar Satu','Ketua Lama','held',1,7,'Materi lama');
    INSERT INTO attendance(meeting_id,member_id,status) VALUES('m','p','H');
    INSERT INTO audit_logs(id,group_id,actor,action,target_id) VALUES('l','g','Administrator','group.create','g');
  `);
  const before=db.prepare('SELECT * FROM groups WHERE id=?').get('g');
  const tables=['teachers','members','memberships','meetings','attendance','audit_logs'];
  const snapshot=Object.fromEntries(tables.map(t=>[t,db.prepare('SELECT * FROM '+t).all()]));
  db.exec('BEGIN');db.exec(readFileSync('migrations/0006_group_names_per_teacher.sql','utf8'));db.exec('COMMIT');
  const {legacy_name,...after}=db.prepare('SELECT * FROM groups WHERE id=?').get('g');
  assert.equal(legacy_name,before.name);
  assert.deepEqual({...after},{...before});
  for(const t of tables)assert.deepEqual(db.prepare('SELECT * FROM '+t).all(),snapshot[t]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  const insert=db.prepare('INSERT INTO groups(id,legacy_name,name,teacher_id,leader,weekday,meeting_time,pin_hash) VALUES(?,?,?,?,?,?,?,?)');
  insert.run('g2','new-key','Kelompok Sama','t2','Ketua Dua',2,'20:00','hash-baru');
  assert.throws(()=>insert.run('g3','another-key','kelompok sama','t2','Ketua Tiga',2,'20:00','hash-3'),/UNIQUE/);
  assert.throws(()=>insert.run('g4','key4','Kelompok lain','t2','Ketua Empat',2,'20:00','hash-lama'),/UNIQUE/);
  assert.throws(()=>db.prepare('UPDATE groups SET active=0 WHERE id=?').run('g'),/Kelompok masih memiliki anggota aktif/);
  assert.throws(()=>db.prepare('UPDATE teachers SET active=0 WHERE id=?').run('t2'),/Pengajar masih membina kelompok aktif/);
  assert.throws(()=>db.prepare('UPDATE groups SET name=? WHERE id=?').run('','g2'),/Nama kelompok wajib diisi/);
  db.close();
});

test('Ketua dapat mengatur jadwal kelompok sendiri dan nama kelompok dapat sama pada pengajar berbeda',async()=>{
  const fixture={...env,DB:new DB()};
  const call=(path,body,cookie='',expected=200)=>request(path,body,cookie,expected,fixture);
  const adm=(await call('/login/admin',{username:'admin',password:fixture.ADMIN_PASSWORD})).cookie;
  const t1=(await call('/admin/teachers',{name:'Pengajar A'},adm,201)).value.id;
  const t2=(await call('/admin/teachers',{name:'Pengajar B'},adm,201)).value.id;
  const draft={name:'Al-Fatih',teacher_id:t1,leader:'Ketua A',weekday:1,meeting_time:'19:30',marhalah:'Tamhidiyah',pin:'Abc123X9'};
  const a=(await call('/admin/groups',draft,adm,201)).value.id;
  const b=(await call('/admin/groups',{...draft,teacher_id:t2,leader:'Ketua B',pin:'Abc124X9'},adm,201)).value.id;
  assert.notEqual(a,b);
  await call('/admin/groups',{...draft,name:'al-fatih',pin:'Abc125X9'},adm,400);
  await call('/admin/groups',{...draft,teacher_id:t2,name:'Kelompok lain'},adm,400);
  await call('/admin/groups/'+b+'/update',{...draft,pin:''},adm,400);
  const list=(await call('/public/groups')).value;
  assert.deepEqual(list.map(g=>({name:g.name,teacher:g.teacher})),[{name:'Al-Fatih',teacher:'Pengajar A'},{name:'Al-Fatih',teacher:'Pengajar B'}]);
  assert.ok(list.every(g=>!('pin_hash' in g)&&!('legacy_name' in g)));
  const ac=(await call('/login/group',{group:a,pin:draft.pin})).cookie;
  const bc=(await call('/login/group',{group:b,pin:'Abc124X9'})).cookie;
  const mid=(await call('/portal/members',{name:'Peserta A',gender:'L',joined_on:past(35)},ac,201)).value.id;
  const report=(await call('/portal/meetings',{meeting_date:past(14),state:'held',surah:1,verse:7,material:'Materi sebelum jadwal diubah',attendance:[{member_id:mid,status:'H'}]},ac)).value;
  const before=(await call('/portal/overview',undefined,ac)).value;
  const other=(await call('/portal/overview',undefined,bc)).value;
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15'},'',401);
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15'},adm,401);
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15',group_id:b},ac,400);
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15',marhalah:'Other'},ac,400);
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15',teacher_id:t2},ac,400);
  for(const invalid of [{weekday:0,meeting_time:'20:00'},{weekday:8,meeting_time:'20:00'},{weekday:true,meeting_time:'20:00'},{weekday:1.5,meeting_time:'20:00'},{weekday:3,meeting_time:'25:00'},{weekday:3,meeting_time:'19:60'},{weekday:3,meeting_time:'7:30'},{weekday:3,meeting_time:null},null]){
    await call('/portal/schedule',invalid,ac,400);
  }
  const saved=(await call('/portal/schedule',{weekday:3,meeting_time:'20:15'},ac)).value;
  assert.deepEqual(saved,{ok:true,weekday:3,meeting_time:'20:15'});
  const updated=(await call('/portal/overview',undefined,ac)).value;
  assert.deepEqual(updated.group,{...before.group,weekday:3,meeting_time:'20:15'});
  assert.deepEqual(updated.meetings,before.meetings);
  assert.deepEqual(updated.members,before.members);
  assert.deepEqual((await call('/portal/overview',undefined,bc)).value,other);
  const overview=(await call('/admin/overview',undefined,adm)).value;
  assert.equal(overview.groups.find(g=>g.id===a).meeting_time,'20:15');
  assert.equal(overview.groups.find(g=>g.id===a).weekday,3);
  assert.equal(overview.members.find(m=>m.id===mid).group_teacher,'Pengajar A');
  assert.equal(overview.meetings.find(m=>m.id===report.id).teacher_name,'Pengajar A');
  const audit=(await call('/admin/audit',undefined,adm)).value.find(r=>r.action==='group.schedule_update');
  assert.equal(audit.target_id,a);
  assert.equal(audit.actor,'Portal kelompok — Ketua A');
  assert.equal(audit.group_teacher,'Pengajar A');
  assert.deepEqual(JSON.parse(audit.before_json),{weekday:1,meeting_time:'19:30'});
  assert.deepEqual(JSON.parse(audit.after_json),{weekday:3,meeting_time:'20:15'});
  // Existing credentials are unchanged; a no-op save does not generate duplicate audit logs.
  await call('/login/group',{group:a,pin:draft.pin});
  await call('/portal/schedule',{weekday:3,meeting_time:'20:15'},ac);
  assert.equal((await call('/admin/audit',undefined,adm)).value.filter(r=>r.action==='group.schedule_update').length,1);
});
