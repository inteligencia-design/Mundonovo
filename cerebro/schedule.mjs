function values(pattern,min,max) {
  const result=new Set();
  for (const part of pattern.split(',')) {
    const match=/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!match) return null;
    const range=match[1].split('-').map(Number);
    const first=match[1]==='*'?min:range[0];
    const last=match[1]==='*'?max:range[1]??(match[2]?max:first);
    const step=Number(match[2]??1);
    if (first<min || last>max || first>last || step<1) return null;
    for(let value=first;value<=last;value+=step)result.add(value);
  }
  return [...result].sort((a,b)=>a-b);
}

export function nextCron(schedules,now=Date.now()) {
  const ranges=[[0,59],[0,23],[1,31],[1,12],[0,7]];
  const first=new Date(now);
  first.setUTCHours(0,0,0,0);
  let closest=Infinity;
  for (const schedule of schedules??[]) {
    const parts=schedule.trim().split(/\s+/);
    if (parts.length!==ranges.length) continue;
    const parsed=parts.map((pattern,index)=>values(pattern,...ranges[index]));
    if (parsed.some(part=>!part)) continue;
    const [minutes,hours,days,months,weekdays]=parsed;
    for (let offset=0;offset<367;offset+=1) {
      const midnight=first.getTime()+offset*86400000;
      if (midnight>=closest) break;
      const day=new Date(midnight);
      if (!months.includes(day.getUTCMonth()+1)) continue;
      const matchDay=days.includes(day.getUTCDate());
      const matchWeekday=weekdays.includes(day.getUTCDay()) || (day.getUTCDay()===0 && weekdays.includes(7));
      const matchesCalendar=parts[2]==='*'?matchWeekday:parts[4]==='*'?matchDay:matchDay||matchWeekday;
      if (!matchesCalendar) continue;
      for (const hour of hours) {
        for (const minute of minutes) {
          const instant=midnight+(hour*60+minute)*60000;
          if (instant>now && instant<closest) closest=instant;
        }
      }
    }
  }
  return Number.isFinite(closest)?closest:null;
}
