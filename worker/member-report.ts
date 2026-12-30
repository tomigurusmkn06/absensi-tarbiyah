import {today} from '../shared/dates';

// Three calendar months back, clamped to the last day of the target month.
// Dates are ISO calendar dates in WITA, so time-of-day/DST never changes the result.
export function reportWindow(to=today()){
  const [y,m,d]=to.split('-').map(Number);
  const month=new Date(Date.UTC(y,m-1-3,1));
  const end=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
  month.setUTCDate(Math.min(d,end));
  return {from:month.toISOString().slice(0,10),to};
}
type Person={name:string;present?:number;total?:number;rate?:number|null};
type Group={name:string;teacher:string;marhalah:string|null;members:Person[]};
type ReportRow={group_id:string;group_name:string;teacher:string;marhalah:string|null;member_name:string|null;present:number;total:number};
export async function loadMemberReport(db:D1Database,showAttendance:boolean,to=today()){
  const period=reportWindow(to);
  const result=await db.prepare(`
    SELECT g.id group_id,g.name group_name,g.marhalah,t.name teacher,m.name member_name,
      COALESCE(s.present,0) present,COALESCE(s.total,0) total
    FROM groups g
    JOIN teachers t ON t.id=g.teacher_id
    LEFT JOIN memberships x ON x.group_id=g.id AND x.ended_on IS NULL
    LEFT JOIN members m ON m.id=x.member_id AND m.archived_on IS NULL
    LEFT JOIN (
      SELECT mm.group_id,a.member_id,
        SUM(CASE WHEN a.status='H' THEN 1 ELSE 0 END) present,COUNT(*) total
      FROM attendance a JOIN meetings mm ON mm.id=a.meeting_id
      WHERE mm.state='held' AND mm.deleted_at IS NULL AND mm.meeting_date BETWEEN ? AND ?
      GROUP BY mm.group_id,a.member_id
    ) s ON s.group_id=g.id AND s.member_id=m.id
    WHERE g.active=1
    ORDER BY COALESCE(NULLIF(TRIM(g.marhalah),''),'Belum diatur') COLLATE NOCASE,
      t.name COLLATE NOCASE,g.name COLLATE NOCASE,g.id,m.name COLLATE NOCASE,m.id
  `).bind(period.from,period.to).all<ReportRow>();
  const groups=new Map<string,Group>();
  for(const r of result.results){
    let g=groups.get(r.group_id);
    if(!g){g={name:r.group_name,teacher:r.teacher,marhalah:r.marhalah,members:[]};groups.set(r.group_id,g)}
    if(r.member_name!==null){
      const m:Person={name:r.member_name};
      if(showAttendance){m.present=Number(r.present);m.total=Number(r.total);m.rate=m.total?Math.round(100*m.present/m.total):null;}
      g.members.push(m);
    }
  }
  return {period,show_attendance:showAttendance,groups:[...groups.values()]};
}
