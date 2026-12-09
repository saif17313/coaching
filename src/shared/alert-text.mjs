// Human text for Student alerts (coaching_student_alert_list). Used by the Student portal, guardian link and office.
const taka=m=>'৳'+(Number(m||0)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const date=d=>d?new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'}):'';
/** @returns {{title:string,bn:string,detail:string,tone:'danger'|'warn'}} */
export function alertText(a){
 switch(a?.kind){
  case 'absence':return {title:`Absent ${a.count} classes in a row`,bn:`টানা ${a.count}টি ক্লাসে অনুপস্থিত`,detail:a.since?`Last class: ${date(a.since)}`:'',tone:'danger'};
  case 'missed_exam':return {title:`Missed the last ${a.count} exams`,bn:`শেষ ${a.count}টি পরীক্ষায় অংশ নেয়নি`,detail:'Please contact the office about make-up tests.',tone:'danger'};
  case 'low_result':return {title:`Result below ${a.belowPercent}% in the last ${a.count} exams`,bn:`শেষ ${a.count}টি পরীক্ষায় ${a.belowPercent}%-এর কম নম্বর`,detail:a.lowestPercent!=null?`Lowest: ${Math.round(Number(a.lowestPercent))}%`:'',tone:'warn'};
  case 'low_attendance':return {title:`Attendance ${a.ratePct}% (below ${a.belowPercent}%)`,bn:`উপস্থিতি ${a.ratePct}% — নির্ধারিত সীমার নিচে`,detail:`${a.counted} classes counted`,tone:'warn'};
  case 'overdue_fees':return {title:`Fee overdue: ${taka(a.overdueMinor)}`,bn:`বকেয়া বেতন: ${taka(a.overdueMinor)}`,detail:a.dueSince?`Payment day passed on ${date(a.dueSince)}`:'',tone:'danger'};
  default:return {title:'Notice',bn:'নোটিশ',detail:'',tone:'warn'};
 }
}
