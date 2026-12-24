import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['worker/index.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {default:app}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
class DB {
  constructor(){this.db=new DatabaseSync(':memory:');for(const f of ['0001_initial.sql','0002_unique_pin.sql','0003_branding.sql'])this.db.exec(readFileSync('migrations/'+f,'utf8'));}
  prepare(sql){const db=this.db;return {bind(...args){const s=db.prepare(sql);return {async all(){return{results:s.all(...args)}},async first(){return s.get(...args)||null},async run(){return s.run(...args)}}}}}
  async batch(stmts){this.db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());this.db.exec('COMMIT');return out;}catch(e){this.db.exec('ROLLBACK');throw e;}}
}
const env={DB:new DB(),ADMIN_USERNAME:'admin',ADMIN_PASSWORD:'Test-Long-Password-Only',APP_SECRET:'For-In-Memory-Test-Only-long-secret-32-characters'};
let admin='',group='',group2='';
async function request(path,body,cookie='',expected=200){const r=await app.request('https://example.test/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','Cookie':cookie},body:body===undefined?undefined:JSON.stringify(body)},env);let value=await r.json();assert.equal(r.status,expected,JSON.stringify(value));return{value,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}}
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
