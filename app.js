
"use strict";
function winterScore(sets) {
  if (!Array.isArray(sets) || sets.length !== 3) return null;
  let a = 0, pointsA = 0, pointsB = 0;
  for (const [index, set] of sets.entries()) {
    if (!Array.isArray(set) || set.length !== 2 ||
        !set.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
    const [left, right] = set;
    const high = Math.max(left, right), low = Math.min(left, right);
    const valid = index < 2
      ? high === 25 && low <= 23 || high > 25 && high - low === 2
      : high === 15 && low < 15;
    if (!valid) return null;
    a += Number(left > right);
    pointsA += left;
    pointsB += right;
  }
  if (!Number.isSafeInteger(pointsA) || !Number.isSafeInteger(pointsB)) return null;
  return {a, b:3-a, pointsA, pointsB};
}
function matchDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return false;
  const parsed = new Date(value + "Z");
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,16) === value;
}
function pairKey(home, away) {
  return [home,away].sort().join("/");
}
function slotConflict(matches, fixture) {
  const venueKey = value => (value ?? "").trim().replace(/\s+/g," ").toLocaleLowerCase("ru");
  const venue = venueKey(fixture.venue);
  let courtBusy = false;
  for (const match of matches) {
    if ((fixture.id && match.id === fixture.id) || match.date !== fixture.date) continue;
    if ([match.home,match.away].some(id=>id===fixture.home || id===fixture.away)) return "team";
    if (venue && venueKey(match.venue) === venue) courtBusy = true;
  }
  return courtBusy ? "venue" : "";
}
function parseMatchList(text, season, mode) {
  const entries = [], errors = [], seen = new Set();
  const normalize = value => value.trim().replace(/\s+/g," ").toLocaleLowerCase("ru").replace(/ё/g,"е");
  const months = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
  const winterRange = season.name.match(/\b(\d{4})\s*\/\s*(\d{4})\b/);
  const twoDigits = value => String(value).padStart(2,"0");
  if (text.length > 30000) return {entries, errors:["Сократите список до 30 000 символов."]};
  let day = "", group = "";
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    let line = raw.trim();
    if (!line) continue;
    const error = message => errors.push("Строка "+(index+1)+". "+message);
    line = line.replace(/^\s*(?:расписание|результаты)\s+(?:на|за)\s+/i,"");
    const iso = line.match(/^(\d{4})-(\d{2})-(\d{2})(?=\s|$)/);
    const numeric = line.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?=\s|$)/);
    const russian = line.match(/^(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?(?=\s|$)/i);
    const monthIndex = russian ? months.indexOf(normalize(russian[2])) : -1;
    if (iso || numeric || monthIndex >= 0) {
      const month = iso ? Number(iso[2]) : numeric ? Number(numeric[2]) : monthIndex+1;
      const dateNumber = iso ? iso[3] : (numeric || russian)[1];
      const defaultYear = winterRange && month < 7 ? winterRange[2] : season.year;
      const year = iso?.[1] ?? (numeric || russian)?.[3] ?? defaultYear;
      const nextDay = year+"-"+twoDigits(month)+"-"+twoDigits(dateNumber);
      day = "";
      group = "";
      if (!matchDate(nextDay+"T00:00")) {error("Некорректная дата."); continue;}
      day = nextDay;
      line = line.slice((iso || numeric || russian)[0].length).trim();
      line = line.replace(/^(?:понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)(?=\s|$)/i,"").trim();
      if (!line) continue;
    }
    const groupHeader = line.match(/^группа\s+.+$/i);
    if (groupHeader && !/\s[-–—]\s/.test(line)) {
      group = "";
      const groupName = normalize(line.replace(/:$/,""));
      const item = (season.groups ?? []).find(g=>normalize(g.name)===groupName);
      if (!item) error("Группа «"+line+"» не найдена в сезоне.");
      else group = item.id;
      continue;
    }
    const clock = line.match(/^(\d{1,2}):(\d{2})\s+/);
    const time = clock ? twoDigits(clock[1])+":"+clock[2] : "";
    if (clock) {
      line = line.slice(clock[0].length);
      if (!matchDate((day || "2000-01-01")+"T"+time)) {error("Некорректное время."); continue;}
    }

    let venue = "", sets = null, result = null;
    if (mode === "schedule") {
      const fields = line.split("|").map(part=>part.trim());
      [line, venue = ""] = fields;
      if (fields.length > 2 || venue.length > 150) {error("Укажите один зал после знака |, до 150 символов."); continue;}
      if (!day || !time) {error("Для расписания нужны дата и время."); continue;}
    } else {
      const scores = line.match(/(?:\s|[:|])+(\d+\s*[:\-–]\s*\d+(?:(?:\s*[,;]\s*|\s+)\d+\s*[:\-–]\s*\d+)*)\s*$/);
      if (!scores) {error("Укажите счёт после названий команд."); continue;}
      line = line.slice(0,scores.index).trim().replace(/\s*[:|]\s*$/,"");
      const pairs = [...scores[1].matchAll(/(\d+)\s*[:\-–]\s*(\d+)/g)].map(([,a,b])=>[Number(a),Number(b)]);
      if (season.scoring === "winter") {
        sets = pairs;
        result = winterScore(sets);
        if (!result) {error("Нужен корректный счёт трёх партий. Две до 25 с разницей в два при 24:24, третья до 15."); continue;}
      } else {
        const [a,b] = pairs[0];
        if (pairs.length !== 1 || a===b || Math.max(a,b)!==season.target) {error("Укажите итог по партиям, например "+season.target+":1."); continue;}
        result = {a,b};
      }
    }

    const names = line.split(/\s+[-–—]\s+/);
    if (names.length !== 2) {error("Разделите названия команд тире с пробелами."); continue;}
    const teams = names.map(title=>season.teams.filter(team=>normalize(team.name)===normalize(title) && (!group || team.groupId===group)));
    if (teams.some(items=>items.length!==1)) {error("Проверьте названия команд и группу: "+names.join(" — ")+"."); continue;}
    const [[home],[away]] = teams;
    if (home.id===away.id) {error("Укажите две разные команды."); continue;}
    const dateTime = day && time ? day+"T"+time : "";
    const pair = match => (match.home===home.id && match.away===away.id) || (match.home===away.id && match.away===home.id);
    const key = pairKey(home.id,away.id)+"/"+dateTime;
    if (mode === "schedule") {
      if (seen.has(key) || season.matches.some(match=>match.date===dateTime && pair(match))) {
        entries.push({line:index+1, status:"skip", home:home.id, away:away.id, date:dateTime});
        continue;
      }
      const fixture={home:home.id, away:away.id, date:dateTime, venue, groupId:home.groupId===away.groupId ? home.groupId || "" : "", a:null, b:null};
      const conflict = slotConflict(season.matches, fixture) || slotConflict(entries.filter(item=>item.status==="add"), fixture);
      if (conflict) {error(conflict==="team" ? "Одна из команд уже играет в это время." : "Площадка уже занята в это время."); continue;}
      const repeat=season.matches.some(pair) || entries.some(item=>item.status==="add" && pair(item));
      seen.add(key);
      entries.push({line:index+1, status:"add", repeat, ...fixture});
    } else {
      const matches = season.matches.filter(match=>pair(match) && (!day || match.date.startsWith(day)) && (!time || match.date.slice(11)===time));
      if (matches.length!==1) {
        error(matches.length ? "У этой пары несколько матчей. Укажите дату и время." : "Матч не найден в расписании. Проверьте дату и время или сначала добавьте матч.");
        continue;
      }
      const match = matches[0];
      if (seen.has(match.id)) {error("Результат этого матча уже указан в списке."); continue;}
      seen.add(match.id);
      const reverse = match.home!==home.id;
      const a = reverse ? result.b : result.a, b = reverse ? result.a : result.b;
      const orderedSets = sets && (reverse ? sets.map(([left,right])=>[right,left]) : sets);
      const same = match.a===a && match.b===b && JSON.stringify(match.sets ?? null)===JSON.stringify(orderedSets);
      entries.push({line:index+1, status:same?"skip":match.a===null?"score":"update", id:match.id, home:match.home, away:match.away, date:match.date, a,b, sets:orderedSets});
    }
  }
  if (!entries.length && !errors.length) errors.push("Вставьте хотя бы один матч.");
  return {entries,errors};
}
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const demo = {
  id:"demo",year:2026,name:"Пример сезона",target:3,scoring:"standard",
  teams:[
    {id:"north",name:"Север",roster:"Алексей Орлов\nМихаил Громов\nИван Волков"},
    {id:"tempo",name:"Темп",roster:"Дмитрий Соколов\nПавел Крылов\nАндрей Петров"},
    {id:"block",name:"Блок",roster:"Максим Лебедев\nСергей Котов\nРоман Егоров"},
    {id:"vector",name:"Вектор",roster:"Олег Макаров\nКирилл Фомин\nАнтон Беляев"}
  ],
  matches:[
    {id:"d1",home:"north",away:"tempo",date:"2026-12-05T18:00",venue:"Спортзал «Арена», площадка 1",a:3,b:1},
    {id:"d2",home:"block",away:"vector",date:"2026-12-06T17:00",venue:"Спортзал «Арена», площадка 2",a:2,b:3},
    {id:"d3",home:"north",away:"block",date:"2026-12-19T18:00",venue:"Спортзал «Арена», площадка 1",a:null,b:null},
    {id:"d4",home:"tempo",away:"vector",date:"2026-12-20T17:00",venue:"Спортзал «Арена», площадка 2",a:null,b:null}
  ]
};
let state = {revision:0,seasons:[]};
let admin = false;
let selected = "";
let teamFilter = "";
let groupFilter = "";
let submitEditor;
let adminSection="schedule";
const adminSections=[["schedule","Расписание"],["results","Результаты"],["teams","Команды и сезон"]];
const adminMatches={group:"",team:"",status:"pending",limit:12};
const importDrafts={schedule:"",results:""};
const labels = {overview:"Обзор",schedule:"Расписание",results:"Результаты",table:"Турнирная таблица",teams:"Команды и составы",admin:"Управление турниром"};
const getPage = () => {
  const part=location.hash.slice(1).split("/")[0];
  return Object.hasOwn(labels,part) || ["team","captain","manage"].includes(part) ? part : "overview";
};
const seasons = () => state.seasons.length ? [...state.seasons].sort((a,b)=>b.year-a.year || a.name.localeCompare(b.name,"ru")) : [demo];
const season = () => seasons().find(s=>s.id===selected) || seasons()[0];
const name = (s,id) => s.teams.find(t=>t.id===id)?.name ?? "Команда";
const played = m => m.a !== null;
const date = value => new Intl.DateTimeFormat("ru",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Novosibirsk"}).format(new Date(value+"+07:00"));
const byDate = (a,b) => a.date.localeCompare(b.date);
const empty = text => '<p class="empty">'+esc(text)+'</p>';
const button = (text,action,id="",secondary=false) => '<button type="button" class="'+(secondary?"secondary":"")+'" data-action="'+action+'" data-id="'+esc(id)+'">'+text+'</button>';
const pilotEndpoint="https://enkcxsxszyljtjhenrxk.supabase.co/functions/v1/sva-pilot";
let pilotToken="";
async function pilotFetch(path,options={}) {
  const headers=new Headers(options.headers);
  if (pilotToken) headers.set("Authorization","Bearer "+pilotToken);
  return fetch(pilotEndpoint+path,{...options,headers,credentials:"omit",signal:AbortSignal.timeout(9000)});
}
async function api(path,method="GET",value) {
  const response = await pilotFetch("/api/"+path,{method,headers:value===undefined?{}:{"Content-Type":"application/json"},body:value===undefined?undefined:JSON.stringify(value)});
  const data = await response.json();
  if (response.ok && path==="login") pilotToken=data.accessToken;
  if (response.ok && path==="logout") pilotToken="";
  if (!response.ok) throw new Error(data.error);
  return data;
}
const groupsOf = s => s.groups ?? [];
const groupName = (s,id) => groupsOf(s).find(g=>g.id===id)?.name ?? "";
const seasonLabel = s => s.name.includes(String(s.year)) ? s.name : s.year+" · "+s.name;
function stats(s,groupId="") {
  const members=s.teams.filter(t=>!groupId || t.groupId===groupId);
  const rows = new Map(members.map(t=>[t.id,{...t,g:0,w:0,l:0,for:0,against:0,points:0,rally:0}]));
  for (const m of s.matches.filter(m=>played(m) && (!groupId || m.groupId===groupId) && rows.has(m.home) && rows.has(m.away))) {
    const home = rows.get(m.home), away = rows.get(m.away);
    const [winner, loser] = m.a > m.b ? [home,away] : [away,home];
    home.g++; away.g++; winner.w++; loser.l++;
    home.for+=m.a; home.against+=m.b; away.for+=m.b; away.against+=m.a;
    if (s.scoring === "winter") {
      const score=winterScore(m.sets);
      home.points+=m.a; away.points+=m.b;
      home.rally+=score.pointsA; away.rally+=score.pointsB;
    } else if (s.scoring === "wins") winner.points++;
    else if (Math.min(m.a,m.b) === s.target-1) {winner.points+=2;loser.points++;}
    else winner.points+=3;
  }
  return [...rows.values()].sort((a,b)=>b.points-a.points || b.w-a.w || (s.scoring==="winter" ? b.rally-a.rally : (b.for-b.against)-(a.for-a.against)) || a.name.localeCompare(b.name,"ru"));
}
function teamAnchor(t,layout="") {
  return '<a class="team-link '+layout+'" href="'+teamLink(t.id)+'">'+badge(t)+'<span>'+esc(t.name)+'</span></a>';
}
function table(s,groupId="") {
  const rows=stats(s,groupId);
  if (!rows.length) return empty("Таблица появится после добавления команд.");
  const winter=s.scoring==="winter";
  return '<table class="standings" aria-label="'+esc(groupName(s,groupId)||"Турнирная таблица")+'"><thead><tr><th scope="col">№</th><th scope="col">Команда</th><th scope="col">Игры</th><th scope="col" title="Победы и поражения">В–П</th><th scope="col">Партии</th>'+(winter?'<th scope="col" title="Игровые очки, набранные во всех партиях">Игровые очки</th>':"")+'<th scope="col">Очки</th></tr></thead><tbody>'
    +rows.map((r,i)=>'<tr><td class="position">'+(i+1)+'</td><th scope="row">'+teamAnchor(r)+'</th><td>'+r.g+'</td><td>'+r.w+'–'+r.l+'</td><td>'+r.for+':'+r.against+'</td>'+(winter?'<td>'+r.rally+'</td>':"")+'<td><strong class="points">'+r.points+'</strong></td></tr>').join("")+'</tbody></table>';
}
const calendarDay = value => new Intl.DateTimeFormat("ru",{weekday:"long",day:"numeric",month:"long",timeZone:"Asia/Novosibirsk"}).format(new Date(value+"T12:00:00+07:00"));
function match(s,m,editable="",compact=false) {
  const home=s.teams.find(t=>t.id===m.home),away=s.teams.find(t=>t.id===m.away);
  const caption=[groupName(s,m.groupId),m.venue].filter(Boolean).join(" · ");
  const info=compact?m.date.slice(11,16):date(m.date);
  return '<article class="match fixture"><div class="fixture-meta"><time datetime="'+esc(m.date)+'+07:00">'+esc(info)+'</time>'
    +(caption?'<span>'+esc(caption)+'</span>':"")+'</div><div class="fixture-teams">'
    +teamAnchor(home)+'<strong class="score '+(played(m)?"":"pending-score")+'">'+(played(m)?m.a+" : "+m.b:"—")+'</strong>'+teamAnchor(away,"away")+'</div>'
    +(m.sets?'<div class="set-scores" aria-label="Счёт по партиям">'+m.sets.map(set=>'<span>'+set.join(":")+'</span>').join("")+'</div>':"")
    +(editable?'<div class="fixture-actions actions">'+(editable==="results"
      ? button(played(m)?"Исправить счёт":"Внести счёт","score",m.id)
      : button("Изменить матч","match",m.id,true))+'</div>':"")+'</article>';
}
const matchList = (s,items,message,editable=false) => items.length ? '<div class="stack">'+items.map(m=>match(s,m,editable)).join("")+'</div>' : empty(message);
function matchCalendar(s,items,editable="") {
  const days=new Map();
  for(const item of items) {
    const day=item.date.slice(0,10);
    if(!days.has(day)) days.set(day,[]);
    days.get(day).push(item);
  }
  return '<div class="calendar">'+[...days].map(([day,fixtures])=>'<section class="calendar-day"><h3>'+esc(calendarDay(day))+'</h3><div class="stack">'+fixtures.map(m=>match(s,m,editable,true)).join("")+'</div></section>').join("")+'</div>';
}
const option = (id,name,current) => '<option value="'+esc(id)+'"'+(id===current?" selected":"")+'>'+esc(name)+'</option>';
function groupSelector(s) {
  return groupsOf(s).length ? '<select id="group-filter" aria-label="Фильтр по группе">'+option("","Все группы",groupFilter)
    +groupsOf(s).map(g=>option(g.id,g.name,groupFilter)).join("")+'</select>' : "";
}
function groupTables(s,filter="") {
  const groups=groupsOf(s);
  if (!groups.length) return table(s);
  if (filter) return table(s,filter);
  return groups.map(g=>'<div class="standings-group"><h3>'+esc(g.name)+'</h3>'+table(s,g.id)+'</div>').join("");
}
function overview(s) {
  const upcoming = s.matches.filter(m=>!played(m)).sort(byDate), results = s.matches.filter(played).sort((a,b)=>byDate(b,a));
  const kpis = [["Команды",s.teams.length],["В расписании",upcoming.length],["Сыграно",results.length]];
  return '<div class="grid trio kpis">'+kpis.map(([title,value])=>'<div class="panel kpi"><strong>'+value+'</strong>'+title+'</div>').join("")+'</div><div class="grid"><section class="panel"><div class="head"><h2>Ближайшие матчи</h2><a class="link" href="#schedule">Расписание</a></div>'+matchList(s,upcoming.slice(0,3),"Матчи ещё не запланированы.")+'</section><section class="panel"><div class="head"><h2>Последние результаты</h2><a class="link" href="#results">Все результаты</a></div>'+matchList(s,results.slice(0,3),"Результаты ещё не внесены.")+'</section></div><section class="panel spaced"><div class="head"><h2>Турнирная таблица</h2><a class="link" href="#table">Вся таблица</a></div>'+groupTables(s)+'</section>';
}
function games(s,finished) {
  const filtered = s.matches.filter(m=>played(m)===finished && (!groupFilter || m.groupId===groupFilter) && (!teamFilter || m.home===teamFilter || m.away===teamFilter)).sort(finished?(a,b)=>byDate(b,a):byDate);
  return '<section class="panel"><div class="head"><h2>'+labels[finished?"results":"schedule"]+'</h2><div class="toolbar games-toolbar">'+groupSelector(s)+'<select id="team-filter" aria-label="Фильтр по команде">'+option("","Все команды",teamFilter)+s.teams.filter(t=>!groupFilter || t.groupId===groupFilter).map(t=>option(t.id,t.name,teamFilter)).join("")+'</select></div></div>'+(filtered.length?matchCalendar(s,filtered):empty(finished?"Результатов пока нет.":"Запланированных матчей пока нет."))+'</section>';
}
function adminFixtures(s,mode) {
  const {group,team,status,limit}=adminMatches;
  const pending=status==="pending", results=mode==="results";
  const fixtures=s.matches.filter(m=>(!results || played(m)!==pending) && (!group || m.groupId===group)
    && (!team || m.home===team || m.away===team)).sort(!results || pending?byDate:(a,b)=>byDate(b,a));
  return '<div class="planner-filters admin-filters">'
    +(results?'<label>Счёт<select id="admin-status">'+option("pending","Без счёта",status)
    +option("played","Счёт внесён",status)+'</select></label>':"")
    +'<label>Группа<select id="admin-group">'+option("","Все группы",group)
    +groupsOf(s).map(g=>option(g.id,g.name,group)).join("")+'</select></label>'
    +'<label>Команда<select id="admin-team">'+option("","Все команды",team)
    +s.teams.filter(t=>!group || t.groupId===group).map(t=>option(t.id,t.name,team)).join("")+'</select></label></div>'
    +'<div class="admin-match-list">'
    +(fixtures.length?matchCalendar(s,fixtures.slice(0,limit),mode):empty(!results?"Нет матчей по этим фильтрам.":pending?"Нет матчей без счёта по этим фильтрам.":"Нет результатов по этим фильтрам."))
    +(fixtures.length>limit?'<div class="actions spaced">'+button("Показать ещё · "+(fixtures.length-limit),"admin-more","",true)+'</div>':"")+'</div>';
}
function adminTeamSettings(s) {
  return '<section class="panel"><div class="head"><h2>Настройки сезона</h2>'+button("Создать сезон","season","",true)+'</div>'
    +'<div class="actions">'+button("Настроить сезон","season",s.id,true)+button("Добавить группу","group","",true)
    +button("Добавить команду","team","",true)+'</div>'
    +(groupsOf(s).length?'<div class="actions spaced">'+groupsOf(s).map(g=>button(esc(g.name),"group",g.id,true)).join("")+'</div>':"")
    +'</section><div class="grid admin-settings"><section class="panel"><h2>Команды</h2>'
    +(s.teams.length?s.teams.map(t=>'<div class="admin-row"><div>'+teamAnchor(t)+'<div class="muted">'
      +esc(groupName(s,t.groupId))+'</div></div><div class="actions">'+button("Настроить","team",t.id,true)
      +'<a class="cta ghost" href="#manage/'+esc(t.id)+'">Страница</a></div></div>').join(""):empty("Добавьте команды для первого матча."))
    +'</section>'+reviewPanel()+'</div>';
}
function adminPage(s) {
  if (!admin) return captainSignedIn ? '<section class="panel"><h2>Управление турнирами</h2><p>Доступ предоставляется администраторам лиги.</p><a class="cta ghost" href="#captain">Личный кабинет</a></section>' : accountForm("Личный кабинет",true);
  const title='<div class="admin-heading"><div><h2>Управление турниром</h2><p>'+esc(seasonLabel(s))+'</p></div>'
    +'<div class="admin-heading-actions"><a href="#overview" class="admin-public-link">На сайт</a>'+button("Выйти","logout","",true)+'</div></div>';
  if (s.id==="demo") return '<section class="panel">'+title+button("Создать сезон","season")+'</section>';
  const content={
    schedule:()=>'<div class="admin-workspace-grid">'+schedulingTools(s)+bulkImport(s,"schedule")+'</div>'
      +'<details id="admin-calendar" class="panel admin-calendar"><summary>Календарь и перенос матчей</summary><div id="admin-fixtures">'
      +adminFixtures(s,"schedule")+'</div></details>',
    results:()=>'<div class="admin-workspace-grid"><section class="panel admin-results"><div class="head"><h2>Счёт матчей</h2>'
      +'<button type="button" class="secondary admin-import-shortcut" data-action="focus-import">Вставить результаты</button></div>'
      +'<div id="admin-fixtures">'+adminFixtures(s,"results")+'</div></section>'+bulkImport(s,"results")+'</div>',
    teams:()=>adminTeamSettings(s)
  };
  return '<div class="admin-space"><section class="admin-overview">'+title
    +'<div class="admin-switch" role="group" aria-label="Разделы управления">'
    +adminSections.map(([id,label])=>'<button type="button" id="admin-section-'+id+'" data-action="admin-section" data-id="'+id
      +'" aria-pressed="'+(adminSection===id)+'">'+label+'</button>').join("")+'</div></section>'
    +'<div id="admin-content">'+content[adminSection]()+'</div></div>';
}
function render() {
  const p = getPage();
  document.body.classList.toggle("admin-active",p==="admin" && admin);
  const entry=p==="team"?lookupTeam(routeId()):null;
  if (entry && entry.s.id!==season().id) {
    selected=entry.s.id;
    teamFilter="";
    groupFilter="";
  }
  const s=season();
  $("hero").hidden=p!=="overview";
  $("hero-season").textContent=seasonLabel(s);
  $("season").closest("label").hidden=["captain","manage","team"].includes(p);
  $("season").innerHTML = seasons().map(item=>option(item.id,seasonLabel(item),s.id)).join("");
  for (const el of $("nav").querySelectorAll("a")) {
    if (el.hash === "#"+(p==="team"?"teams":p)) el.setAttribute("aria-current","page");
    else el.removeAttribute("aria-current");
  }
  $("status").textContent = s.id==="demo" && !["admin","captain","manage"].includes(p) ? "Демонстрационный сезон · команды, матчи и результаты приведены для примера" : "";
  const rules = s.scoring==="winter"
    ? "Всегда играются три партии. Первые две — до 25, при 24:24 до преимущества в два очка. Третья — до 15. Победа засчитывается за две или три выигранные партии. Каждая выигранная партия даёт одно очко в таблицу. При равенстве очков учитываются победы, затем сумма игровых очков во всех партиях."
    : (s.scoring==="wins" ? "За каждую победу — 1 очко." : "За победу с разницей в один сет — 2 очка, за поражение — 1. В остальных матчах победитель получает 3 очка.")
      +" При равенстве очков учитываются победы, разница партий и название команды.";
  const views = {overview:()=>overview(s),schedule:()=>games(s,false),results:()=>games(s,true),table:()=>'<section class="panel"><div class="head"><h2>Турнирная таблица</h2><div class="toolbar games-toolbar">'+groupSelector(s)+'</div></div>'+groupTables(s,groupFilter)+'<details class="standings-rules"><summary>Как считается таблица</summary><p>'+rules+' В–П — победы и поражения.</p></details></section>',teams:()=>teamCards(s),team:teamPage,captain:captainPage,manage:()=>profileEditor(routeId()),admin:()=>adminPage(s)};
  $("view").innerHTML = views[p]();
}


const input = (label,key,value,type="text",attributes="") => '<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+esc(value)+'" '+attributes+'></label>';
const select = (label,key,options) => '<label>'+label+'<select name="'+key+'" required>'+options+'</select></label>';
function edit(title,fields,save) {
  $("modal-title").textContent=title;
  $("fields").innerHTML=fields;
  $("form-error").textContent="";
  submitEditor=save;
  $("dialog").showModal();
}
async function commit(change) {
  const draft=structuredClone(state.seasons);
  change(draft,draft.find(s=>s.id===season().id));
  const keepCalendarOpen=$("admin-calendar")?.open;
  const saved=await api("data","PUT",{revision:state.revision,seasons:draft});
  state={...state,...saved};
  render();
  if (keepCalendarOpen && $("admin-calendar")) $("admin-calendar").open=true;
  $("status").textContent="Изменения опубликованы.";
}
const uid=()=>crypto.randomUUID();

function bulkImport(s,mode) {
  const match=s.matches[0];
  const fixture=match?name(s,match.home)+" — "+name(s,match.away):"Команда 1 — Команда 2";
  const group=match?groupName(s,match.groupId):"";
  const day=match?match.date.slice(0,10):s.year+"-12-12";
  const line=(match?match.date.slice(11):"15:00")+" "+fixture;
  const dateParts=new Intl.DateTimeFormat("ru",{day:"numeric",month:"long",weekday:"long",timeZone:"Asia/Novosibirsk"})
    .formatToParts(new Date(day+"T12:00:00+07:00"));
  const part=key=>dateParts.find(item=>item.type===key).value;
  const heading="Расписание на "+part("day")+" "+part("month")+" "+part("weekday");
  const sample=match?s.matches.filter(item=>item.date.slice(0,10)===day && item.groupId===match.groupId).sort(byDate).slice(0,3):[];
  const schedule=[heading,"",group,...(sample.length?sample.map(item=>item.date.slice(11)+" "+name(s,item.home)+" - "+name(s,item.away)):[line])].join("\n");
  const scores=s.scoring==="winter"?" 25:20, 23:25, 15:12":" "+s.target+":1";
  const results=[day,group,line+scores].filter(Boolean).join("\n");
  const isSchedule=mode==="schedule";
  return '<section class="panel bulk-panel" aria-label="Импорт списка"><h2>'+(isSchedule?"Вставить расписание":"Вставить результаты")+'</h2>'
    +'<form id="match-import"><input type="hidden" name="mode" value="'+mode+'"><div class="bulk-fields">'
    +'<label>Список из блокнота<textarea name="text" rows="6" required maxlength="30000" spellcheck="false" '
    +'placeholder="'+esc(isSchedule?schedule:results)+'" aria-describedby="import-help">'+esc(importDrafts[mode])+'</textarea></label></div>'
    +'<details id="import-help"><summary>Формат и пример</summary><pre>'+esc(isSchedule?schedule:results)+'</pre>'
    +(isSchedule?'<p>Вставляйте даты, группы и матчи одним списком. Время по Новосибирску. Зал можно указать в конце строки после знака |.</p>'
      :'<p>Счёт пишется в порядке команд в строке. Дату и время можно пропустить, если в сезоне у этой пары один матч.</p>')+'</details>'
    +'<div class="actions spaced"><button type="submit" value="preview" class="secondary">Проверить список</button>'
    +'<button type="submit" value="apply" disabled>Опубликовать список</button></div>'
    +'<div id="import-preview" aria-live="polite"></div></form></section>';
}
let importPreview;
function clearImportPreview(form) {
  importPreview=undefined;
  form.querySelector('[value="apply"]').disabled=true;
  $("import-preview").replaceChildren();
}
function showImportPreview(form, text, mode) {
  const s=season();
  const {entries,errors}=parseMatchList(text,s,mode);
  const changes=entries.filter(item=>item.status!=="skip").length;
  const repeats=entries.filter(item=>item.repeat).length;
  importPreview={text,mode,seasonId:s.id,revision:state.revision,entries,changes,errors,repeats};
  const actionLabels={skip:"Уже внесён",add:"Новый матч",score:"Результат",update:"Исправление результата"};
  $("import-preview").innerHTML=errors.length
    ? '<div class="import-errors" role="alert"><p>Исправьте строки перед публикацией:</p><ul>'+errors.map(error=>'<li>'+esc(error)+'</li>').join("")+'</ul></div>'
    : '<p class="import-summary">К публикации: '+changes+' · Уже внесено: '+(entries.length-changes)+'</p>'
      +(repeats?'<label class="repeat-check"><input name="confirmRepeats" type="checkbox" value="yes"> Подтверждаю повторные встречи: '+repeats+'</label>':"")
      +'<ol class="import-list">'+entries.map(item=>'<li><small>'+esc(date(item.date))+' · '+(item.repeat?"Повторная встреча":actionLabels[item.status])+'</small><strong>'
      +esc(name(s,item.home)+" — "+name(s,item.away))
      +(item.a==null?"":" · "+item.a+":"+item.b)+'</strong>'
      +(item.sets?'<span>'+item.sets.map(set=>set.join(":")).join(", ")+'</span>':item.venue?'<span>'+esc(item.venue)+'</span>':"")+'</li>').join("")+'</ol>';
  form.querySelector('[value="apply"]').disabled=!changes || Boolean(errors.length) || Boolean(repeats);
}
function editWinterScore(s,m) {
  const [home,away]=[m.home,m.away].map(id=>esc(name(s,id)));
  const fields=[0,1,2].map(i=>'<div class="score-entry-row"><span aria-hidden="true">'+(i+1)+'</span>'
    +'<label><span class="sr-only">'+home+' · партия '+(i+1)+'</span><input type="number" name="left'+i+'" value="'
    +esc(m.sets?.[i][0])+'" min="0" step="1" inputmode="numeric" enterkeyhint="next" placeholder="—"></label>'
    +'<label><span class="sr-only">'+away+' · партия '+(i+1)+'</span><input type="number" name="right'+i+'" value="'
    +esc(m.sets?.[i][1])+'" min="0" step="1" inputmode="numeric" placeholder="—"></label></div>').join("");
  edit("Счёт по трём партиям",
    '<p class="muted score-entry-date">'+esc(date(m.date))+'</p><div class="score-entry-row score-entry-head" aria-hidden="true"><span>Партия</span>'
    +'<strong>'+home+'</strong><strong>'+away+'</strong></div>'+fields
    +(played(m)?'<label>Статус результата<select name="reset"><option value="">Сохранить счёт</option><option value="yes">Сбросить счёт и вернуть в расписание</option></select></label>':""),
    data=>commit((_,current)=>{
      const item=current.matches.find(match=>match.id===m.id);
      if (data.reset==="yes") {item.a=null;item.b=null;delete item.sets;return;}
      const sets=[0,1,2].map(i=>[data["left"+i],data["right"+i]].map(value=>value===""?NaN:Number(value)));
      const score=winterScore(sets);
      if (!score) throw new Error("Проверьте счёт всех трёх партий.");
      Object.assign(item,{sets,a:score.a,b:score.b});
    }));
}
$("view").addEventListener("input",event=>{
  const form=event.target.closest("#match-import");
  if (!form) return;
  if (event.target.name==="confirmRepeats") {
    form.querySelector('[value="apply"]').disabled=!event.target.checked;
    return;
  }
  importDrafts[form.elements.mode.value]=form.elements.text.value;
  clearImportPreview(form);
});
$("view").addEventListener("submit",async event=>{
  const form=event.target;
  if (form.id!=="match-import") return;
  event.preventDefault();
  if (!admin) return;
  const {text,mode,confirmRepeats}=Object.fromEntries(new FormData(form));
  if (event.submitter?.value!=="apply") {
    showImportPreview(form,text,mode);
    return;
  }
  const preview=importPreview;
  if (!preview || preview.errors.length || !preview.changes || preview.text!==text || preview.mode!==mode ||
      preview.seasonId!==season().id || preview.revision!==state.revision) {
    showImportPreview(form,text,mode);
    return;
  }
  if (preview.repeats && confirmRepeats!=="yes") return;
  const controls=[...form.querySelectorAll("textarea, select, button, input")];
  controls.forEach(control=>control.disabled=true);
  try {
    await commit((_,current)=>{
      for (const {status,id,home,away,date,venue,groupId,a,b,sets} of preview.entries) {
        if (status==="skip") continue;
        if (status==="add") current.matches.push({id:uid(),home,away,date,venue,groupId,a,b});
        else {
          const match=current.matches.find(item=>item.id===id);
          Object.assign(match,{a,b});
          if (sets) match.sets=sets;
          else delete match.sets;
        }
      }
    });
    importDrafts[mode]="";
    importPreview=undefined;
    const displayed=$("match-import");
    if (displayed?.elements.mode.value===mode) displayed.elements.text.value="";
    $("status").textContent="Опубликовано матчей: "+preview.changes+".";
    $("status").scrollIntoView({block:"nearest"});
  } catch (error) {
    controls.forEach(control=>control.disabled=false);
    const message=document.createElement("p");
    message.className="import-errors";
    message.setAttribute("role","alert");
    message.textContent=error.message;
    $("import-preview").prepend(message);
  }
});

function action(kind,id,defaults={}) {
  const s=season();
  if (kind==="admin-section") {
    adminSection=id;
    render();
    $("admin-section-"+id)?.focus({preventScroll:true});
    return;
  }
  if (kind==="admin-more") {
    adminMatches.limit+=12;
    $("admin-fixtures").innerHTML=adminFixtures(s,adminSection);
    $("admin-group").focus({preventScroll:true});
    return;
  }
  if (kind==="plan-pair") {
    const [home,away]=id.split("/");
    action("match","",{home,away,date:planner.slot});
    return;
  }
  if (kind==="planner-team") {
    planner.team=planner.team===id?"":id;
    planner.limit=12;
    updatePlanner("planner-team");
    return;
  }
  if (kind==="planner-more") {
    planner.limit+=12;
    updatePlanner("planner-mode");
    return;
  }
  if (kind==="focus-calendar") {
    const calendar=$("admin-calendar");
    calendar.open=true;
    calendar.scrollIntoView({block:"start"});
    calendar.querySelector("summary").focus({preventScroll:true});
    return;
  }
  if (kind==="focus-import") {
    const field=$("match-import").elements.text;
    field.closest("section").scrollIntoView({block:"start"});
    field.focus({preventScroll:true});
    return;
  }
  if (kind==="season") {
    const existing=id?s:null;
    const year=existing?.year ?? new Date().getFullYear();
    const format=existing?.target ?? 3;
    edit(existing?"Настройки сезона":"Новый сезон",
      input("Название сезона","name",existing?.name,"text","required maxlength=80 placeholder='Например, Зима'")
      +input("Год","year",year,"number","required min=1900 max=2200")
      +select("Формат матчей","target",option("3","До трёх выигранных партий",String(format))+option("2","До двух выигранных партий",String(format)))
      +select("Начисление очков","scoring",option("standard","3–2–1–0",existing?.scoring ?? "standard")+option("wins","1 очко за победу",existing?.scoring)+option("winter","Зимние игры · 3 партии, очко за каждую",existing?.scoring)),
      async data=>{
        const target=data.scoring==="winter" ? 3 : Number(data.target);
        if(existing && s.matches.some(played) && (s.target!==target || (s.scoring==="winter")!==(data.scoring==="winter"))) throw new Error("В сезоне уже есть результаты. Для другого формата создайте сезон отдельно.");
        const newId=id||uid();
        await commit((draft,current)=>{
          const fields={name:data.name.trim(),year:Number(data.year),target,scoring:data.scoring};
          if(current && existing) Object.assign(current,fields);
          else draft.push({id:newId,...fields,teams:[],matches:[]});
        });
        selected=newId; teamFilter=""; render();
        $("status").textContent="Сезон сохранён.";
      });
    return;
  }
  if (kind==="group") {
    const existing=groupsOf(s).find(g=>g.id===id);
    edit(existing?"Настройки группы":"Новая группа",
      input("Название группы","name",existing?.name,"text","required maxlength=60"),
      data=>commit((_,current)=>{
        const title=data.name.trim();
        current.groups ??= [];
        if (current.groups.some(g=>g.id!==id && g.name.toLocaleLowerCase("ru")===title.toLocaleLowerCase("ru"))) {
          throw new Error("Группа с таким названием уже есть.");
        }
        if (existing) current.groups.find(g=>g.id===id).name=title;
        else current.groups.push({id:uid(),name:title});
      }));
    return;
  }
  if (kind==="team") {
    const existing=s.teams.find(t=>t.id===id);
    edit(existing?"Настройки команды":"Новая команда",
      input("Название команды","name",existing?.name,"text","required maxlength=80")
      +(groupsOf(s).length?select("Группа","groupId",option("-","Без группы",existing?.groupId || "-")+groupsOf(s).map(g=>option(g.id,g.name,existing?.groupId)).join("")):""),
      data=>commit((_,current)=>{
        const groupId=data.groupId==="-" ? "" : (data.groupId ?? existing?.groupId ?? "");
        if (existing && current.matches.some(m=>m.groupId && m.groupId!==groupId && (m.home===id || m.away===id))) {
          throw new Error("Команда уже участвует в матчах группы. Сначала измените эти матчи.");
        }
        const fields={name:data.name.trim(),roster:existing?.roster ?? "",groupId};
        if(existing) Object.assign(current.teams.find(t=>t.id===id),fields);
        else current.teams.push({id:uid(),...fields});
      }));
    return;
  }
  if (kind==="match") {
    if(s.teams.length<2) {
      $("status").textContent="Для матча добавьте хотя бы две команды.";
      return;
    }
    const existing=s.matches.find(m=>m.id===id);
    const opts=value=>s.teams.map(t=>option(t.id,t.name,value)).join("");
    edit(existing?"Редактирование матча":"Новый матч",
      select("Команда 1","home",opts(existing?.home ?? defaults.home ?? s.teams[0].id))
      +select("Команда 2","away",opts(existing?.away ?? defaults.away ?? s.teams[1].id))
      +input("Дата и время по Новосибирску","date",existing?.date ?? defaults.date,"datetime-local","required")
      +input("Зал или номер площадки","venue",existing?.venue,"text","maxlength=150")
      +'<label class="repeat-check"><input type="checkbox" name="confirmRepeat" value="yes"> Разрешить повторную встречу этой пары</label>'
      +(existing?'<label>Отмена матча<select name="remove"><option value="">Оставить матч</option><option value="yes">Удалить матч из сезона</option></select></label>':""),
      data=>commit((_,current)=>{
        if(data.remove==="yes") {
          current.matches=current.matches.filter(m=>m.id!==id);
          return;
        }
        if(data.home===data.away) throw new Error("Выберите две разные команды.");
        if(existing && played(existing) && (existing.home!==data.home || existing.away!==data.away)) throw new Error("Сначала сбросьте результат, затем измените команды.");
        const home=current.teams.find(t=>t.id===data.home);
        const away=current.teams.find(t=>t.id===data.away);
        const groupId=home.groupId && home.groupId===away.groupId ? home.groupId : "";
        const fields={home:data.home,away:data.away,date:data.date,venue:data.venue.trim(),groupId};
        const occupied=slotConflict(current.matches,{...fields,id});
        if (occupied) throw new Error(occupied==="team"?"Одна из команд уже играет в это время.":"Площадка уже занята в это время.");
        const pair=pairKey(data.home,data.away);
        const changedPair=!existing || pairKey(existing.home,existing.away)!==pair;
        if (changedPair && data.confirmRepeat!=="yes" && current.matches.some(m=>m.id!==id && pairKey(m.home,m.away)===pair)) {
          throw new Error("Эта пара уже встречалась или есть в расписании. Подтвердите повторную встречу.");
        }
        if(existing) Object.assign(current.matches.find(m=>m.id===id),fields);
        else current.matches.push({id:uid(),...fields,a:null,b:null});
      }));
    return;
  }
  if (kind==="score") {
    const m=s.matches.find(item=>item.id===id);
    if (s.scoring==="winter") {
      editWinterScore(s,m);
      return;
    }
    const limits="min=0 max="+s.target+" step=1";
    edit("Итоговый счёт по сетам",
      '<p class="muted">Матч до '+s.target+' выигранных сетов.</p>'
      +input(esc(name(s,m.home)),"a",m.a,"number",limits)
      +input(esc(name(s,m.away)),"b",m.b,"number",limits)
      +(played(m)?'<label>Статус результата<select name="reset"><option value="">Сохранить счёт</option><option value="yes">Сбросить счёт и вернуть в расписание</option></select></label>':""),
      data=>commit((_,current)=>{
        const item=current.matches.find(match=>match.id===id);
        if(data.reset==="yes") {item.a=null;item.b=null;delete item.sets;return;}
        const a=Number(data.a),b=Number(data.b);
        if(data.a==="" || data.b==="" || a===b || Math.max(a,b)!==s.target) throw new Error("Укажите счёт обеих команд. У победителя должно быть "+s.target+" выигранных сета.");
        item.a=a;item.b=b;
      }));
  }
}
$("season").addEventListener("change",event=>{selected=event.target.value;teamFilter="";groupFilter="";importDrafts.schedule="";importDrafts.results="";Object.assign(adminMatches,{group:"",team:"",limit:12});render();});
$("view").addEventListener("change",event=>{
  if(event.target.id==="group-filter") {groupFilter=event.target.value;teamFilter="";render();$("group-filter").focus();}
  if(event.target.id==="team-filter") {teamFilter=event.target.value;render();$("team-filter").focus();}
  const field={"admin-group":"group","admin-team":"team","admin-status":"status"}[event.target.id];
  if (admin && field) {
    adminMatches[field]=event.target.value;
    adminMatches.limit=12;
    if (field==="group") adminMatches.team="";
    $("admin-fixtures").innerHTML=adminFixtures(season(),adminSection);
    $(event.target.id).focus({preventScroll:true});
  }
});
$("view").addEventListener("click",async event=>{
  const target=event.target.closest("[data-action]");
  if (!target) return;
  if (target.dataset.action==="logout") {
    try {await api("logout","POST");admin=false;captainSignedIn=false;loadedApplications="";render();}
    catch(error) {$("status").textContent=error.message;}
    return;
  }
  if (admin) {
    if (target.dataset.action==="focus-import") event.preventDefault();
    action(target.dataset.action,target.dataset.id);
  }
});
$("view").addEventListener("submit",async event=>{
  const form=event.target;
  if (!["login","register-account"].includes(form.id)) return;
  event.preventDefault();
  const control=event.submitter || form.querySelector("button");
  const values=Object.fromEntries(new FormData(form));
  const signup=form.id==="register-account" || control.value==="signup";
  control.disabled=true;
  const message=$("login-error");
  message.textContent="";
  try {
    const data=await api(signup?"register":"login","POST",{email:values.email,password:values.password});
    if (signup) {message.textContent=data.message;return;}
    admin=data.admin;captainSignedIn=data.captain;loadedApplications="";
    if (getPage()==="admin" && !admin) {message.textContent="Эта учётная запись не назначена администратором.";return;}
    render();
  } catch(error) {message.textContent=error.message;}
  finally {control.disabled=false;}
});
$("editor").addEventListener("submit",async event=>{
  event.preventDefault();
  $("save").disabled=true;
  $("cancel").disabled=true;
  $("form-error").textContent="";
  try {await submitEditor(Object.fromEntries(new FormData(event.target)));$("dialog").close();}
  catch(error) {$("form-error").textContent=error.message;}
  finally {$("save").disabled=false;$("cancel").disabled=false;}
});
$("dialog").addEventListener("cancel",event=>{if($("save").disabled) event.preventDefault();});
$("cancel").addEventListener("click",()=>$("dialog").close());
window.addEventListener("hashchange",()=>{
  render();
  window.scrollTo(0,0);
});
api("data").then(data=>[data,{admin:false,captain:false}]).catch(async ()=>{
  const snapshot=await fetch("./snapshot.json",{signal:AbortSignal.timeout(4000)});
  if (!snapshot.ok) throw new Error("Данные турнира недоступны.");
  document.body.classList.add("snapshot-mode");
  const notice=document.createElement("p");
  notice.className="snapshot-notice";
  notice.textContent="Показана резервная копия расписания от 14 декабря 2026 года. Для свежих данных обновите страницу.";
  document.getElementById("status").before(notice);
  return [await snapshot.json(),{admin:false,captain:false}];
}).then(([data,session])=>{
  state=data;admin=session.admin;captainSignedIn=session.captain;render();
}).catch(error=>{$("view").innerHTML=empty(error.message+" Обновите страницу для повторной загрузки.");});


let captainSignedIn=false;
let applications=[];
let loadedApplications="";
const routeId = () => location.hash.split("/")[1] || "";
const teamLink = id => "#team/"+encodeURIComponent(id);
const lookupTeam=id=>{
  for (const s of seasons()) {
    const team=s.teams.find(t=>t.id===id);
    if(team) return {s,team};
  }
  return null;
};
function profile(id) {
  return state.profiles?.[id] || {city:"",about:"",players:null,photos:[],revision:0};
}
function badge(t) {
  const tones=["blue","red","purple","teal"];
  const tone=tones[[...t.id].reduce((sum,c)=>sum+c.charCodeAt(0),0)%tones.length];
  const initials=t.name.trim().split(/\s+/).slice(0,2).map(p=>p.slice(0,1)).join("").toUpperCase();
  return '<span class="badge '+tone+'" aria-hidden="true">'+esc(initials)+'</span>';
}
function roster(t,p) {
  if(p.players!==null) return p.players;
  return t.roster.split("\n").filter(x=>x.trim()).map(name=>({name,number:"",role:""}));
}
function teamCards(s) {
  const rows=stats(s).filter(t=>!groupFilter || t.groupId===groupFilter).sort((a,b)=>a.name.localeCompare(b.name,"ru"));
  return '<div class="head section-head"><h2>Команды</h2><div class="toolbar">'+groupSelector(s)+'</div></div>'
    +(rows.length?'<div class="club-grid">'+rows.map(t=>{
      const p=profile(t.id);
      const detail=[groupName(s,t.groupId),p.city].filter(Boolean).join(" · ");
      return '<a class="team directory-card" href="'+teamLink(t.id)+'">'+badge(t)+'<div><h3>'+esc(t.name)+'</h3>'
        +(detail?'<p>'+esc(detail)+'</p>':"")+'</div></a>';
    }).join("")+'</div>':empty("Команды ещё не добавлены."));
}
function teamPage() {
  const entry=lookupTeam(routeId());
  if(!entry) return empty("Страница команды не найдена. Вернитесь в раздел «Команды».");
  const {s,team:t}=entry,p=profile(t.id);
  const statsRow=stats(s,t.groupId).find(row=>row.id===t.id);
  const items=roster(t,p);
  const gallery=p.photos.length?'<div class="club-grid">'+p.photos.map(photo=>'<figure><a href="'+esc(photo.url)+'" target="_blank" rel="noopener"><img src="'+esc(photo.url)+'" alt="'+esc(photo.caption||"Фото команды "+t.name)+'" loading="lazy"></a>'+(photo.caption?'<figcaption>'+esc(photo.caption)+'</figcaption>':"")+'</figure>').join("")+'</div>':'';
  return '<a href="#teams" class="link">Все команды</a><section class="team-banner">'+badge(t)+'<div><p>'+esc([seasonLabel(s),groupName(s,t.groupId),p.city].filter(Boolean).join(" · "))+'</p><h2>'+esc(t.name)+'</h2></div>'+(admin?'<a class="cta dark" href="#manage/'+esc(t.id)+'">Управлять страницей</a>':'')+'</section>'
    +'<div class="grid trio kpis">'+[["Игры",statsRow.g],["Победы",statsRow.w],["Очки",statsRow.points]].map(([label,n])=>'<div class="panel kpi"><strong>'+n+'</strong>'+label+'</div>').join("")+'</div>'
    +'<div class="grid"><section class="panel"><h2>Состав</h2>'+(items.length?'<div class="roster">'+items.map(player=>'<div class="player"><span class="jersey">'+esc(player.number||"—")+'</span><div><strong>'+esc(player.name)+'</strong>'+(player.role?'<small>'+esc(player.role)+'</small>':"")+'</div></div>').join("")+'</div>':empty("Состав ещё не опубликован."))+'</section>'
    +'<section class="panel"><h2>Матчи команды</h2>'+matchList(s,s.matches.filter(m=>m.home===t.id||m.away===t.id).sort((a,b)=>Number(played(a))-Number(played(b)) || (played(a)?byDate(b,a):byDate(a,b))).slice(0,8),"Матчи ещё не добавлены.")+'</section></div>'
    +(p.about?'<section class="panel spaced"><h2>О команде</h2><p class="preserve">'+esc(p.about)+'</p></section>':"")
    +(gallery?'<section class="spaced"><h2>Фотогалерея</h2>'+gallery+'</section>':"");
}
const statusLabels={pending:"На рассмотрении",approved:"Подтверждена",rejected:"Отклонена",revoked:"Доступ отозван"};
const myApplication=id=>loadedApplications==="mine" && applications.some(a=>a.club_id===id && a.status==="approved");
let applicationRequest = null;
let applicationScope = "";
function loadApplications(scope) {
  if(loadedApplications===scope) return Promise.resolve();
  if(applicationScope===scope && applicationRequest) return applicationRequest;
  applicationScope=scope;
  applications=[];
  loadedApplications="";
  applicationRequest=api("clubs"+(scope==="mine"?"?scope=mine":"")).then(data=>{
    if(applicationScope!==scope) return;
    applications=data.applications;
    loadedApplications=scope;
    if((scope==="mine" && ["captain","manage"].includes(getPage())) || (scope==="league" && getPage()==="admin")) render();
  }).catch(error=>{
    if(applicationScope===scope) $("status").textContent=error.message;
  }).finally(()=>{
    if(applicationScope===scope) applicationRequest=null;
  });
  return applicationRequest;
}
function accountForm(title,allowSignup) {
  return '<section class="panel login"><h2>'+esc(title)+'</h2><form id="login" class="fields"><label>Электронная почта<input name="email" type="email" required autocomplete="username" maxlength="254"></label><label>Пароль<input name="password" type="password" required autocomplete="current-password" maxlength="128"></label><div class="actions"><button type="submit">Войти</button>'
    +(allowSignup?'<button type="submit" class="secondary" value="signup">Зарегистрироваться</button>':'')
    +'</div><p id="login-error" role="status"></p></form></section>';
}
function captainPage() {
  if(!captainSignedIn) return accountForm("Личный кабинет",true);
  if(admin) return '<section class="panel"><div class="head"><h2>Личный кабинет</h2>'+button("Выйти","logout","",true)+'</div><a class="cta" href="#admin">Управление турнирами</a></section>';
  void loadApplications("mine");
  const approved=applications.filter(a=>a.status==="approved" && lookupTeam(a.club_id));
  const pending=applications.filter(a=>a.status!=="approved");
  const eligible=state.seasons.filter(s=>!applications.some(a=>a.season_id===s.id && ["pending","approved"].includes(a.status)));
  return '<section class="panel"><div class="head"><h2>Кабинет капитана</h2>' + button("Выйти из кабинета","logout","",true) + '</div>'
    +(eligible.length?button("Зарегистрировать команду","register"):'<p class="muted">'+(state.seasons.length?"Вы уже подали заявку в каждый доступный сезон.":"Регистрация откроется после создания сезона администратором лиги.")+'</p>')+'</section>'
    +'<section class="panel spaced"><h2>Мои команды</h2>'+(approved.length?approved.map(a=>{
      const {s,team}=lookupTeam(a.club_id);
      return '<div class="admin-row"><div><strong>'+esc(team.name)+'</strong><br><span class="muted">'+esc(s.year+" · "+s.name)+'</span></div><div class="actions"><a class="cta ghost" href="'+teamLink(team.id)+'">Страница</a><a class="cta" href="#manage/'+esc(team.id)+'">Редактировать</a></div></div>';
    }).join(""):empty("Команда появится здесь после подтверждения заявки."))+'</section>'
    +(pending.length?'<section class="panel spaced"><h2>Заявки</h2>'+pending.map(a=>'<div class="admin-row"><strong>'+esc(a.team_name)+'</strong><span class="muted">'+statusLabels[a.status]+'</span></div>').join("")+'</section>':"");
}
function reviewPanel() {
  void loadApplications("league");
  const pending=applications.filter(a=>a.status==="pending");
  const approved=applications.filter(a=>a.status==="approved");
  const row=(a,buttons)=>{
    const s=state.seasons.find(s=>s.id===a.season_id);
    return '<div class="admin-row application"><div><strong>'+esc(a.team_name)+'</strong><br><span class="muted">'+esc(a.captain+(s?" · "+s.year+" · "+s.name:"")+(a.target_id?" · Существующая команда":""))+'</span></div><div class="actions">'+buttons+'</div></div>';
  };
  return '<section class="panel spaced"><h2>Заявки капитанов</h2>'+(pending.length?pending.map(a=>row(a,button("Подтвердить","approve",a.id)+button("Отклонить","reject",a.id,true))).join(""):empty("Новых заявок нет."))
    +(approved.length?'<h3 class="spaced">Назначенные капитаны</h3>'+approved.map(a=>row(a,button("Отозвать доступ","revoke",a.id,true))).join(""):"")+'</section>';
}
function registerEditor() {
  const eligible=state.seasons.filter(s=>!applications.some(a=>a.season_id===s.id && ["pending","approved"].includes(a.status)));
  if(!eligible.length) return;
  const first=eligible.find(s=>s.id===season().id)||eligible[0];
  const teamSelect=s=>option("","Новая команда","")+s.teams.map(t=>option(t.id,t.name,"")).join("");
  edit("Регистрация команды",
    select("Сезон","seasonId",eligible.map(s=>option(s.id,s.year+" · "+s.name,first.id)).join(""))
    +select("Команда","targetId",teamSelect(first))
    +input("Название новой команды","name","","text","maxlength=80 required")
    +input("Имя капитана","captain","","text","maxlength=90 required")
    +'<p class="muted">Администратор лиги проверит заявку и откроет доступ к странице.</p>',
    async data=>{
      data.targetId=data.targetId || "";
      await api("clubs","POST",data);
      loadedApplications="";
      render();
      $("status").textContent="Заявка отправлена администратору.";
    });
  const form=$("editor");
  const updateName=()=>{
    const el=form.elements.namedItem("name");
    el.required=!form.elements.targetId.value;
    el.closest("label").hidden=!el.required;
    el.disabled=!el.required;
  };
  form.elements.seasonId.addEventListener("change",event=>{
    form.elements.targetId.innerHTML=teamSelect(eligible.find(s=>s.id===event.target.value));
    updateName();
  });
  form.elements.targetId.addEventListener("change",updateName);
}
function profileEditor(id) {
  const entry=lookupTeam(id);
  if(!entry) return empty("Команда не найдена.");
  if(!admin && !captainSignedIn) return captainPage();
  if(!admin && loadedApplications!=="mine") {void loadApplications("mine");return empty("Проверяем доступ…");}
  if(!admin && !myApplication(id)) return empty("Доступ к этой странице есть у её капитана и администратора лиги.");
  const t=entry.team,p=profile(id),players=roster(t,p);
  return '<div class="head section-head"><h2>'+esc(t.name)+'</h2><a class="cta ghost" href="'+teamLink(t.id)+'">Открыть страницу</a></div>'
    +'<div class="grid"><section class="panel"><h3>О команде и состав</h3><form id="profile-form" class="fields">'
    +input("Город","city",p.city,"text","maxlength=80")
    +'<label>О команде<textarea name="about" rows="4" maxlength="2200">'+esc(p.about)+'</textarea></label><div id="player-rows">'
    +players.map(playerRow).join("")+'</div><div class="actions">'+button("Добавить игрока","add-player","",true)+'<button type="submit">Сохранить страницу</button></div><p id="profile-error" role="alert"></p></form></section>'
    +'<section class="panel"><h3>Фотогалерея</h3><p class="muted">До шести фото. Последнее загруженное станет обложкой команды.</p>'
    +p.photos.map(photo=>'<div class="admin-row"><img class="photo-preview" src="'+esc(photo.url)+'" alt="'+esc(photo.caption||"Фото команды")+'"><span>'+esc(photo.caption)+'</span>'+button("Удалить","delete-photo",photo.id,true)+'</div>').join("")
    +(p.photos.length<6?'<form id="photo-form" class="fields spaced"><label>Фото команды<input type="file" name="photo" accept="image/*" required></label>'+input("Подпись к фото","caption","","text","maxlength=100")+'<button type="submit">Загрузить фото</button><p id="photo-error" role="alert"></p></form>':"")+'</section></div>';
}
function playerRow(p={name:"",number:"",role:""}) {
  return '<div class="player-form">'
    +input("Имя игрока","playerName",p.name,"text","required maxlength=90")
    +input("Номер","playerNumber",p.number,"number","min=0 max=99 step=1")
    +input("Амплуа","playerRole",p.role,"text","maxlength=50")
    +button("Убрать","remove-player","",true)+'</div>';
}
async function refreshClub(message) {
  state=await api("data");
  render();
  $("status").textContent=message;
}
async function compressedPhoto(file) {
  if (!(file instanceof File) || !file.size || file.size>18000000) throw new Error("Выберите изображение размером до 18 МБ.");
  let image;
  try {image=await createImageBitmap(file);}
  catch {throw new Error("Не удалось открыть фото. Попробуйте JPEG, PNG или WebP.");}
  try {
    const scale=Math.min(1,1400/Math.max(image.width,image.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext("2d",{alpha:false});
    ctx.fillStyle="#ffffff";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.84,.7,.52,.36]) {
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
      if(blob && blob.size<=620000) return blob;
    }
    throw new Error("Фото не удалось сжать. Попробуйте файл меньшего размера.");
  } finally {image.close();}
}
function clubAction(event) {
  const target=event.target.closest("[data-action]");
  if(!target) return;
  const {action,id}=target.dataset;
  if(action==="register" && captainSignedIn) registerEditor();
  if(["approve","reject","revoke"].includes(action) && admin) {
    const a=applications.find(app=>app.id===id);
    const verb={approve:"Подтвердить заявку",reject:"Отклонить заявку",revoke:"Отозвать доступ"}[action];
    edit(verb,"<p>"+esc(a?.team_name||"Команда")+"</p>",async ()=>{
      await api("clubs/"+id+"/review","POST",{decision:action});
      loadedApplications="";
      await refreshClub("Изменения сохранены.");
    });
  }
  if(action==="add-player" && $("player-rows")) {
    if($("player-rows").children.length>=40) {$("profile-error").textContent="В составе может быть до 40 игроков.";return;}
    $("player-rows").insertAdjacentHTML("beforeend",playerRow());
    $("player-rows").lastElementChild.querySelector("input").focus();
  }
  if(action==="remove-player") target.closest(".player-form")?.remove();
  if(action==="delete-photo") {
    const teamId=routeId();
    edit("Удалить фото","<p>Фото исчезнет со страницы команды.</p>",async ()=>{
      await api("clubs/"+teamId+"/photos/"+id,"DELETE");
      await refreshClub("Фото удалено.");
    });
  }
}
async function submitClub(event) {
  const form=event.target;
  if(!["profile-form","photo-form"].includes(form.id)) return;
  event.preventDefault();
  const id=routeId();
  const data=new FormData(form);
  const control=form.querySelector('button[type="submit"]');
  control.disabled=true;
  const errorId=form.id==="profile-form"?"profile-error":"photo-error";
  $(errorId).textContent="";
  try {
    if(form.id==="profile-form") {
      const players=[...$("player-rows").children].map(row=>({
        name:row.querySelector('[name="playerName"]').value.trim(),
        number:row.querySelector('[name="playerNumber"]').value,
        role:row.querySelector('[name="playerRole"]').value.trim(),
      }));
      await api("clubs/"+id+"/profile","PUT",{city:data.get("city"),about:data.get("about"),players,revision:profile(id).revision});
      await refreshClub("Страница команды обновлена.");
    } else {
      const photo=await compressedPhoto(data.get("photo"));
      const response=await pilotFetch("/api/clubs/"+id+"/photos",{method:"POST",
        headers:{"Content-Type":"image/jpeg","X-Photo-Caption":encodeURIComponent(data.get("caption"))},body:photo});
      const result=await response.json();
      if(!response.ok) throw new Error(result.error);
      await refreshClub("Фото опубликовано.");
    }
  } catch(error) {if($(errorId)) $(errorId).textContent=error.message;}
  finally {control.disabled=false;}
}
$("view").addEventListener("click",clubAction);
$("view").addEventListener("submit",submitClub);


function planningData(season, groupId, slot) {
  const teams=season.teams.filter(team=>(team.groupId || "")===groupId);
  const counts=new Map(teams.map(team=>[team.id,{team,played:0,planned:0,open:0}]));
  const meetings=new Map(), busy=new Set();
  for (const match of season.matches) {
    const key=pairKey(match.home,match.away);
    const history=meetings.get(key) ?? {played:0,planned:0,lastPlayed:null,nextPlanned:null};
    const done=match.a!==null, field=done?"played":"planned";
    history[field]++;
    if (done && (!history.lastPlayed || match.date>history.lastPlayed.date)) history.lastPlayed=match;
    if (!done && (!history.nextPlanned || match.date<history.nextPlanned.date)) history.nextPlanned=match;
    meetings.set(key,history);
    for (const id of [match.home,match.away]) {
      const row=counts.get(id);
      if (row) row[field]++;
      if (slot && match.date===slot) busy.add(id);
    }
  }
  const pairs=[];
  for (const [index, home] of teams.entries()) {
    for (const away of teams.slice(index+1)) {
      const history=meetings.get(pairKey(home.id,away.id));
      const first=counts.get(home.id), second=counts.get(away.id);
      if (!history) {first.open++;second.open++;}
      pairs.push({
        home,away,history,free:!busy.has(home.id) && !busy.has(away.id),
        played:first.played+second.played, assigned:first.played+first.planned+second.played+second.planned,
        maxAssigned:Math.max(first.played+first.planned,second.played+second.planned)
      });
    }
  }
  pairs.sort((a,b)=>a.played-b.played || a.assigned-b.assigned || a.maxAssigned-b.maxAssigned
    || a.home.name.localeCompare(b.home.name,"ru") || a.away.name.localeCompare(b.away.name,"ru"));
  return {teams,counts,busy,pairs};
}
const planner={seasonId:"",group:"",team:"",slot:"",mode:"open",limit:12};
const plannerModes=[["open","Ещё не встречались"],["planned","Есть в расписании"],["played","Уже сыграли"]];
function schedulingTools(s) {
  const groups=groupsOf(s);
  const options=groups.map(group=>[group.id,group.name]);
  if (!options.length || s.teams.some(team=>!team.groupId)) options.push(["","Без группы"]);
  if (planner.seasonId!==s.id || !options.some(([id])=>id===planner.group)) {
    Object.assign(planner,{seasonId:s.id,group:options[0][0],team:"",slot:"",mode:"open",limit:12});
  }
  const {teams,counts,busy,pairs}=planningData(s,planner.group,planner.slot);
  if (!teams.some(team=>team.id===planner.team)) planner.team="";
  const scoped=pairs.filter(pair=>!planner.team || [pair.home.id,pair.away.id].includes(planner.team));
  const open=scoped.filter(pair=>!pair.history);
  const available=open.filter(pair=>pair.free);
  const filtered=planner.mode==="open" ? available : scoped.filter(pair=>pair.history?.[planner.mode]);
  const rows=[...counts.values()].sort((a,b)=>a.played-b.played || a.planned-b.planned || a.team.name.localeCompare(b.team.name,"ru"));
  const pairList=filtered.slice(0,planner.limit).map(({home,away,history})=>{
    const item=history?.[planner.mode==="planned"?"nextPlanned":"lastPlayed"];
    const details=item
      ? date(item.date)+(played(item)?" · "+name(s,item.home)+" "+item.a+":"+item.b+" "+name(s,item.away):"")
      : "Сыграно: "+counts.get(home.id).played+" и "+counts.get(away.id).played;
    return '<li><div><strong>'+esc(home.name)+" — "+esc(away.name)+'</strong><small>'+esc(details)+'</small></div>'
      +(item?button(played(item)?"Счёт":"Открыть",played(item)?"score":"match",item.id,true)
        :button("Назначить","plan-pair",home.id+"/"+away.id,true))+'</li>';
  }).join("");
  return '<section class="panel schedule-planner" aria-labelledby="schedule-planner-title"><div class="head"><h2 id="schedule-planner-title">Планировщик расписания</h2>'
    +'<div class="actions">'
    +button("Добавить матч","match","",true)+button("Календарь","focus-calendar","",true)+'<button type="button" class="secondary admin-import-shortcut" data-action="focus-import">Вставить список</button></div></div>'
    +'<div class="planner-filters">'
    +'<label>Группа<select id="planner-group">'+options.map(([id,label])=>option(id,label,planner.group)).join("")+'</select></label>'
    +'<label>Команда<select id="planner-team">'+option("","Все команды",planner.team)+teams.map(team=>option(team.id,team.name,planner.team)).join("")+'</select></label>'
    +'<label>Дата и время матча <small>по Новосибирску</small><input type="datetime-local" id="planner-slot" value="'+esc(planner.slot)+'"></label></div>'
    +'<div class="planner-summary"><table><thead><tr><th scope="col">Команда</th><th scope="col">Сыграно</th><th scope="col" title="Матчи в расписании, для которых ещё не внесён результат">Без счёта</th><th scope="col" title="Команды в группе, с которыми матч ещё не назначен">Новые пары</th></tr></thead><tbody>'
    +rows.map(row=>'<tr><th scope="row"><button type="button" class="planner-team" data-action="planner-team" data-id="'+esc(row.team.id)+'" aria-pressed="'+(planner.team===row.team.id)+'">'+esc(row.team.name)+'</button>'
      +(busy.has(row.team.id)?'<small>Занята в это время</small>':"")+'</th><td>'+row.played+'</td><td>'+row.planned+'</td><td>'+row.open+'</td></tr>').join("")
    +'</tbody></table>'+(rows.length?"":empty("В группе пока нет команд."))+'</div>'
    +'<div class="head planner-pairs-head"><h3>Пары команд</h3><label>Матчи<select id="planner-mode">'+plannerModes.map(([id,label])=>option(id,label,planner.mode)).join("")+'</select></label></div>'
    +(planner.mode==="open" && planner.slot && open.length!==available.length?'<p class="muted">В выбранное время свободны '+available.length+' из '+open.length+' новых пар.</p>':"")
    +(filtered.length?'<ul class="planner-pairs">'+pairList+'</ul>':empty(planner.mode==="open"?"Подходящих новых пар нет.":"В этой группе нет таких матчей."))
    +(filtered.length>planner.limit?'<div class="actions spaced">'+button("Показать ещё · "+(filtered.length-planner.limit),"planner-more","",true)+'</div>':"")
    +'</section>';
}
const plannerFilters={"planner-group":"group","planner-team":"team","planner-slot":"slot","planner-mode":"mode"};
function updatePlanner(focusId) {
  const panel=$("schedule-planner-title").closest("section");
  panel.outerHTML=schedulingTools(season());
  if (focusId) $(focusId)?.focus({preventScroll:true});
}
$("view").addEventListener("change",event=>{
  const field=plannerFilters[event.target.id];
  if (!admin || !field) return;
  planner[field]=event.target.value;
  planner.limit=12;
  if (field==="group") planner.team="";
  updatePlanner(event.target.id);
});
