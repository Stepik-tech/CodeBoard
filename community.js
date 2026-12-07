'use strict';
const badgeArt=require('./badges');
function validateFlat(raw, frames=false) {
  if(typeof raw!=='string'||raw.length>16000) throw Error('CSS: максимум 16 000 символов.');
  const source=raw.replace(/\/\*[\s\S]*?\*\//g,'').trim();
  if(!source)return '';
  if(/[@\\<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(source))throw Error('CSS: внешние ресурсы, escape-последовательности и at-правила запрещены.');
  const allowed=new Set('background background-color background-image background-position background-size background-repeat color font font-family font-size font-weight font-style line-height letter-spacing border border-color border-width border-style border-radius border-top border-right border-bottom border-left border-top-color border-right-color border-bottom-color border-left-color box-shadow text-shadow text-decoration text-decoration-color text-decoration-thickness text-align padding padding-top padding-right padding-bottom padding-left margin margin-top margin-right margin-bottom margin-left outline outline-color outline-width outline-style accent-color background-attachment opacity transform transform-origin filter animation animation-name animation-duration animation-delay animation-timing-function animation-iteration-count animation-direction animation-fill-mode animation-play-state transition transition-property transition-duration transition-delay transition-timing-function content'.split(' '));
  const result=[];let end=0;
  const re=/([^{}]+)\{([^{}]*)\}/g;let match;
  while((match=re.exec(source))){
    if(source.slice(end,match.index).trim())throw Error('CSS: неверный синтаксис.');
    end=re.lastIndex;
    const selectors=match[1].trim().split(',').map(s=>s.trim());
    if(!selectors.every(s=>s.length<=150&&/^(?:[a-zA-Z0-9_.*#\s>+~-]|::(?:before|after)|:(?:hover|focus|focus-visible|first-child|last-child|nth-child\((?:even|odd|\d{1,3})\)))+$/.test(s)))throw Error('CSS: разрешены обычные селекторы классов, тегов, ID и простые псевдоклассы.');
    const declarations=[];
    for(const entry of match[2].split(';')){
      if(!entry.trim())continue;
      const i=entry.indexOf(':');if(i<1)throw Error('CSS: ожидается свойство: значение.');
      const name=entry.slice(0,i).trim().toLowerCase(),value=entry.slice(i+1).trim();
      const checked=value.replace(/url\(\s*(?:"\/theme-background"|'\/theme-background'|\/theme-background)\s*\)/gi,'wallpaper');
      if(!allowed.has(name)||!value||value.length>800)throw Error('CSS: недопустимое свойство: '+name);
      if(frames&&!['opacity','transform','transform-origin','filter','color','background-color','background-position','background-size','box-shadow','text-shadow','border-color'].includes(name))throw Error('CSS: недопустимое свойство в keyframes: '+name);
      if(name==='content'){
        if(!/^(?:"[^"'{};<>\\]{0,80}"|'[^"'{};<>\\]{0,80}'|none|normal)$/u.test(value))throw Error('CSS: content допускает только короткий текст.');
      }else{
        if(!/^[\p{L}\d\s#.,%()'"+\-\/!]+$/u.test(checked)||/(?:url|expression|image-set|paint|element|attr|var)\s*\(/i.test(checked))throw Error('CSS: недопустимое значение: '+name);
        if(checked!==value&&!['background','background-image'].includes(name))throw Error('CSS: URL разрешён только для фона.');
        for(const f of checked.matchAll(/([a-z-]+)\s*\(/gi))if(!/^(?:rgb|rgba|hsl|hsla|linear-gradient|radial-gradient|repeating-linear-gradient|repeating-radial-gradient|calc|min|max|clamp|translate|translatex|translatey|scale|scalex|scaley|rotate|skew|skewx|skewy|brightness|contrast|saturate|grayscale|sepia|hue-rotate|blur|drop-shadow|cubic-bezier|steps)$/i.test(f[1]))throw Error('CSS: недопустимая функция: '+f[1]);
        if(/[!]/.test(value)&&!/\s*!important$/i.test(value))throw Error('CSS: неверный приоритет.');
        if((checked.match(/\(/g)||[]).length!==(checked.match(/\)/g)||[]).length)throw Error('CSS: незакрытая функция.');
      }
      declarations.push(name+':'+value);
    }
    if(declarations.length)result.push(selectors.join(',')+'{'+declarations.join(';')+'}');
    if(result.length>120)throw Error('CSS: максимум 120 правил.');
  }
  if(source.slice(end).trim()||!result.length)throw Error('CSS: проверьте скобки и свойства.');
  return result.join('\n');
}
function safeCss(raw) {
  if(typeof raw!=='string'||raw.length>16000)throw Error('CSS: максимум 16 000 символов.');
  const source=raw.replace(/\/\*[\s\S]*?\*\//g,'').trim();
  if(/[\\<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(source))throw Error('CSS: недопустимые символы.');
  let pos=0,count=0;
  function block(mode,depth){
    if(depth>2)throw Error('CSS: слишком глубокая вложенность.');
    const out=[];
    while(pos<source.length){
      while(pos<source.length&&/\s/.test(source[pos]))pos++;
      if(pos>=source.length)break;
      if(source[pos]==='}'){if(!depth)throw Error('CSS: лишняя скобка.');pos++;return out.join('\n');}
      const open=source.indexOf('{',pos);
      if(open<0||source.slice(pos,open).includes('}'))throw Error('CSS: ожидается блок.');
      const head=source.slice(pos,open).trim();pos=open+1;
      if(++count>180)throw Error('CSS: максимум 180 правил.');
      if(mode==='normal'&&/^@keyframes\s+[a-zA-Z_][\w-]{0,40}$/.test(head)){out.push(head+'{'+block('frames',depth+1)+'}');continue;}
      if(mode==='normal'&&/^@media\s*\(\s*prefers-reduced-motion\s*:\s*(?:reduce|no-preference)\s*\)$/.test(head)){out.push(head+'{'+block('normal',depth+1)+'}');continue;}
      if(head.startsWith('@'))throw Error('CSS: разрешены только @keyframes и @media (prefers-reduced-motion).');
      const close=source.indexOf('}',pos);
      if(close<0||source.slice(pos,close).includes('{'))throw Error('CSS: незакрытое правило.');
      const body=source.slice(pos,close);pos=close+1;
      if(!body.trim())continue;
      if(mode==='frames'){
        if(!head.split(',').every(t=>/^(?:from|to|(?:100|\d{1,2})(?:\.\d+)?%)$/.test(t.trim())))throw Error('CSS: неверная точка keyframes.');
        const rule=validateFlat('x{'+body+'}',true);out.push(head+rule.slice(1));
      }else out.push(validateFlat(head+'{'+body+'}'));
    }
    if(depth)throw Error('CSS: незакрытый блок.');
    return out.join('\n');
  }
  return block('normal',0);
}
function createCommunity(d) {
  const {db,get,all,run,tx,esc,enc,auth,fail,need,id,field,form,act,inp,area,submit,panel,heading,line,link,btn,empty,send,redirect,isMod,isAdmin,notify,log,topicSQL,table,postHref,pageNum,pagination}=d;
  db.exec(`CREATE TABLE IF NOT EXISTS member_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, theme TEXT NOT NULL DEFAULT 'classic', css TEXT NOT NULL DEFAULT '', specialty TEXT NOT NULL DEFAULT '', banner TEXT NOT NULL DEFAULT '#405e79', frame TEXT NOT NULL DEFAULT 'none', telegram TEXT NOT NULL DEFAULT '', github TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS topic_tags(topic INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE, tag TEXT NOT NULL, PRIMARY KEY(topic,tag));
  CREATE INDEX IF NOT EXISTS topic_tags_tag ON topic_tags(tag,topic);
  CREATE TABLE IF NOT EXISTS solutions(topic INTEGER PRIMARY KEY REFERENCES topics(id) ON DELETE CASCADE, post INTEGER UNIQUE NOT NULL REFERENCES posts(id) ON DELETE CASCADE);
  CREATE TABLE IF NOT EXISTS member_wallpapers(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, mime TEXT NOT NULL, image BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS member_awards(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, badge TEXT NOT NULL, PRIMARY KEY(user_id,badge));`);
  const preferences=uid=>get('SELECT * FROM member_preferences WHERE user_id=?',uid)||{theme:'classic',css:'',specialty:'',banner:'#405e79',frame:'none',telegram:'',github:''};
  const wallpaper=uid=>get('SELECT mime,image FROM member_wallpapers WHERE user_id=?',uid);
  function decodeWallpaper(raw){
    const m=raw.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if(!m)fail(400,'Допустимы PNG, JPEG и WebP.');
    const b=Buffer.from(m[2],'base64');
    if(b.length<12||b.length>2*1024*1024)fail(400,'Фон: максимум 2 МБ.');
    const ok=m[1]==='image/png'?b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):m[1]==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
    if(!ok)fail(400,'Содержимое не соответствует формату изображения.');
    return {mime:m[1],image:b};
  }
  const ensure=uid=>run('INSERT OR IGNORE INTO member_preferences(user_id) VALUES(?)',uid);
  const specialties=['Frontend','Backend','Fullstack','Python','C++','GameDev','DevOps','Security','AI/ML','Database','Open Source','Pawn / Lua','Mobile'];
  const manual={verified:'Verified Dev',mentor:'Mentor',expert:'Эксперт',bughunter:'Bug Hunter',founder:'Основатель сообщества'};
  const dark=safeCss(`html,body{background:#1b222a;color:#cbd5df;font-family:Tahoma,Verdana,Arial,sans-serif}
  a{color:#92bce6}a:hover{color:#d8eaff}
  .mast,.crumb,.panel,.formbody,.profileline,.statbody,.empty,.notice{background:#26313c;color:#cbd5df;border-color:#485866}
  .bar,.nav{background:#314c65;color:#fff;border-color:#485866}
  .tbl th,.tbl td,.tbl tr:nth-child(even) td,.post,.postuser,.postmeta,.quote,.message pre,.pager a,.pager b{background:#202b35;color:#cbd5df;border-color:#485866}
  .brand h1,.brand p,.mastside,.desc,.muted,.rank,.sub,.num,.footer,.heading h2,.formbody label,.formbody small,.statbody strong,.signature{color:#b6c8d8}
  input,textarea,select,button,.buttonlink{background:#293b4b;color:#e3edf6;border-color:#536b80}
  .mast,.account-popover,.account-trigger,.header-icon,.header-search,.join-strip,.forum-rail .profileline,.tbl tbody tr:hover td,.profile-identity,.profile-metrics,.rail-stats{background:#26313c;color:#cbd5df;border-color:#485866}
  .account-links a,.rail-links a,.profile-name h2,.profile-metrics b,.rail-stats b,.join-strip h3,.bar a,.account-summary h2,.brand h1,.header-search input{color:#b6c8d8}
  .account-main-link,.account-links a:hover,.rail-links a:hover,.section-icon,.badge-palette span{background:#314c65;color:#d9e8f5;border-color:#485866}
  .cb-artbadge,.cb-badge,.cb-tag{background:#293b4b;color:#d5e0ec;border-color:#536b80}
  .profile-metrics div,.profile-identity .avatar,.popover-bottom{border-color:#485866}
  .nav a.nav-current,.nav a:hover{background:#314c65;color:#fff}
  .join-strip p,.account-summary p,.account-mini p,.profile-metrics span,.rail-stats span{color:#b6c8d8}
  .forum-main .panel .bar,.forum-rail .bar,.postuser,.badge-library-item{background:#26313c;color:#cbd5df;border-color:#485866}
  .badge-library-item span,.desc,.last{color:#b6c8d8}
  .forum-main .panel .section-icon{background:#314c65;color:#d9e8f5}
  .account-popover .account-main-link{background:#314c65;color:#d9e8f5}`);
  const example='html, body { background: #18212b; color: #dce5ef; font-family: Verdana, Arial, sans-serif; }\n.panel, .tbl td, .tbl tr:nth-child(even) td { background: #253444; color: #dce5ef; border-color: #43566b; }\na { color: #9dc9ff; }\n.message { font-size: 14px; }';
  function themeLink(c){
    const p=(c.req?.url||'').split('?')[0];if(!c.u||p==='/appearance')return '';
    const pref=preferences(c.u.id);return pref.theme==='classic'?'':'<link rel="stylesheet" href="/theme.css">';
  }
  function appearance(c){
    const u=auth(c),p=preferences(u.id);
    const opts=[['classic','CodeBoard (стандартная)'],['dark','Тёмная'],['custom','Мой CSS']].map(([v,n])=>`<option value="${v}" ${p.theme===v?'selected':''}>${n}</option>`).join('');
    send(c,'Моя тема',heading('Моя тема форума','Внешний вид меняется только для вашего аккаунта.')+panel('Настройки оформления',form(c,'/appearance',`<label for="theme">Тема</label><select name="theme" id="theme">${opts}</select><p>Меняйте цвета, шрифты, фон, используйте градиенты, псевдоэлементы, @keyframes и animation. Внешние URL, @import и скрипты запрещены. Загруженный ниже фон доступен в CSS как url('/theme-background').</p>${area('css','Пользовательский CSS',p.css,'maxlength="16000" spellcheck="false" class="css-editor"')}${submit('Применить тему')}`)+line(act(c,'/appearance/reset','Сбросить оформление')))+panel('Фоновое изображение',form(c,'/appearance/wallpaper',`<label for="wallpaper-file">PNG, JPEG или WebP до 2 МБ</label><input id="wallpaper-file" type="file" accept="image/png,image/jpeg,image/webp"><input type="hidden" name="wallpaper" id="wallpaper-data"><small id="wallpaper-status">${wallpaper(u.id)?'Фон загружен.':'Фон ещё не загружен.'}</small>${submit('Загрузить фон')}`)+line(act(c,'/appearance/wallpaper/remove','Удалить фон'))+(wallpaper(u.id)?'<div class="wallpaper-preview"><img src="/theme-background" alt="Ваш фоновый рисунок"></div>':''))+panel('Пример CSS',`<pre class="sample-css">${esc(example)}</pre>`)+line(link('/','Посмотреть форум после сохранения')+' · Страница настроек всегда открывается в стандартной теме, чтобы можно было восстановить оформление.'));
  }
  function stats(uid){
    const s=get(`SELECT (SELECT count(*) FROM posts WHERE author=?) posts,(SELECT count(*) FROM topics WHERE author=?) topics,(SELECT count(*) FROM reputation r JOIN posts p ON p.id=r.post WHERE p.author=?) rep,(SELECT count(*) FROM solutions s JOIN posts p ON p.id=s.post WHERE p.author=?) solved,(SELECT cast(julianday('now')-julianday(joined) AS INTEGER) FROM users WHERE id=?) days`,uid,uid,uid,uid,uid);
    const xp=s.rep+5*s.solved;return {...s,xp,level:1+Math.floor(Math.sqrt(xp/10))};
  }
  function awards(uid,s=stats(uid)){
    const u=get('SELECT role FROM users WHERE id=?',uid),p=preferences(uid),a=[];
    if(u?.role==='admin')a.push(['staff','Администратор','◆']);if(u?.role==='moderator')a.push(['staff','Модератор','◆']);
    if(p.specialty)a.push(['tech',p.specialty,'⌘']);
    for(const [ok,k,n,icon] of [[s.posts>=1,'first','Первое сообщение','•'],[s.topics>=10,'topics','10 тем','▤'],[s.posts>=100,'active','100 сообщений','★'],[s.posts>=1000,'veteran','1000 сообщений','★'],[s.rep>=10,'helper','Помощник','+'],[s.rep>=50,'top','50 благодарностей','✦'],[s.solved>=1,'solution','Первое решение','✓'],[s.solved>=10,'mentor','10 решений','✓'],[s.days>=365,'old','Old Guard','◈']])if(ok)a.push([k,n,icon]);
    for(const b of all('SELECT badge FROM member_awards WHERE user_id=? ORDER BY badge',uid))if(manual[b.badge])a.push(['manual',manual[b.badge],'✦']);
    return a;
  }
  function badges(uid,limit=99){
    const a=awards(uid).slice(0,limit);return a.length?'<div class="cb-badges">'+a.map(([k,n,icon])=>{const key=badgeArt.keyFor(k==='staff'?'staff':k==='tech'?'specialty':k==='manual'?'manual':'earned',n);return key?`<img class="cb-banner" src="/badges/${key}.svg" width="180" height="36" alt="${esc(n)}" title="${esc(n+(k==='tech'?' — выбранная специализация':''))}">`:`<span class="cb-badge cb-${k}" title="${esc(n)}">${icon} ${esc(n)}</span>`;}).join('')+'</div>':'';
  }
  function frameAllowed(s,f){return f==='none'||f==='bronze'&&s.posts>=1||f==='silver'&&s.rep>=10||f==='gold'&&s.solved>=10;}
  function frame(uid){const s=stats(uid),f=preferences(uid).frame;return frameAllowed(s,f)?f:'none';}
  function memberSettings(c){
    const u=auth(c),p=preferences(u.id),s=stats(u.id);
    const opts=['',...specialties].map(n=>`<option value="${esc(n)}" ${p.specialty===n?'selected':''}>${esc(n||'Не указана')}</option>`).join('');
    const frames=[['none','Стандартная'],['bronze','Бронзовая — первое сообщение'],['silver','Серебряная — 10 благодарностей'],['gold','Золотая — 10 решений']].filter(([v])=>frameAllowed(s,v)).map(([v,n])=>`<option value="${v}" ${p.frame===v?'selected':''}>${n}</option>`).join('');
    send(c,'Настройка профиля',heading('Дополнительно о себе')+panel('Специализация, оформление и ссылки',form(c,'/community-profile',`<label>Специализация (самостоятельно выбранная, не подтверждение опыта)</label><select name="specialty">${opts}</select>${inp('banner','Цвет шапки профиля',p.banner,'color')}<label>Рамка аватара</label><select name="frame">${frames}</select>${inp('github','Ник на GitHub',p.github,'text','maxlength="39"')}${inp('telegram','Ник в Telegram без @',p.telegram,'text','maxlength="32"')}${submit('Сохранить')}`))+line(link('/settings','Основные настройки')));
  }
  function profileExtras(c,u){
    const p=preferences(u.id),s=stats(u.id);
    const social=[p.github?link('https://github.com/'+enc(p.github),'GitHub: '+p.github):'',p.telegram?link('https://t.me/'+enc(p.telegram),'Telegram: @'+p.telegram):''].filter(Boolean).join(' · ');
    const best=all('SELECT p.id,p.body,t.title,count(r.user_id) likes FROM posts p JOIN topics t ON t.id=p.topic LEFT JOIN reputation r ON r.post=p.id WHERE p.author=? GROUP BY p.id HAVING count(r.user_id)>0 OR EXISTS(SELECT 1 FROM solutions s WHERE s.post=p.id) ORDER BY EXISTS(SELECT 1 FROM solutions s WHERE s.post=p.id) DESC,likes DESC,p.id DESC LIMIT 10',u.id);
    const color=/^#[0-9a-f]{6}$/i.test(p.banner)?p.banner:'#405e79';
    return panel('Статус и достижения',`<div class="formbody"><p><b>Уровень ${s.level}</b> · Опыт ${s.xp} · Решений ${s.solved} · Дней на форуме ${Math.max(0,s.days||0)}</p><p>Опыт = полученные благодарности + 5 за принятое решение.</p>${badges(u.id)||empty('Пока нет достижений.')}${social?'<p>'+social+'</p>':''}</div>`)+panel('Полезные ответы',best.map(x=>line(link(postHref(x.id),x.title)+' · +'+x.likes+'<p>'+esc(x.body.slice(0,180))+'</p>')).join('')||empty('Пока нет полезных ответов.'));
  }
  function tags(raw){
    const list=[...new Set(raw.split(',').map(x=>x.trim().toLocaleLowerCase('ru')).filter(Boolean))];
    if(list.length>5||list.some(t=>! /^[\p{L}\p{N}+#._ -]{1,24}$/u.test(t)))fail(400,'До 5 тегов через запятую, каждый до 24 символов.');
    return list;
  }
  function setTags(t,list){run('DELETE FROM topic_tags WHERE topic=?',t);for(const tag of list)run('INSERT INTO topic_tags VALUES(?,?)',t,tag);}
  function tagList(t){return all('SELECT tag FROM topic_tags WHERE topic=? ORDER BY tag',t).map(x=>x.tag);}
  function tagLinks(t){return tagList(t).map(t=>`<a class="cb-tag" href="/discover?tag=${enc(t)}">${esc(t)}</a>`).join(' ');}
  function solved(t){return get('SELECT post FROM solutions WHERE topic=?',t)?.post;}
  function topicExtras(t){return (solved(t.id)?'<span class="cb-badge cb-solution">✓ Решено</span> ':'')+tagLinks(t.id);}
  function topicDetails(c,t){
    const chosen=solved(t.id),can=c.u&&(c.u.id===t.author||isMod(c))&&(!t.locked||isMod(c));
    return panel('Теги и решение',line(topicExtras(t)||'Нет тегов и решения.')+(chosen?line(link(postHref(chosen),'Перейти к принятому ответу')):'')+(can?form(c,'/topic/tags',`<div class="fieldrow">${hiddenLocal('topic',t.id)}${inp('tags','Теги через запятую',tagList(t.id).join(', '),'text','maxlength="150"')}<button>Обновить теги</button></div>`):''));
  }
  function hiddenLocal(n,v){return `<input type="hidden" name="${esc(n)}" value="${esc(v)}">`;}
  function solutionAction(c,t,a){
    const current=solved(t.id),selected=current===a.id;
    const can=c.u&&(c.u.id===t.author||isMod(c))&&(!t.locked||isMod(c))&&a.author!==t.author&&a.author!==c.u.id&&a.id!==get('SELECT min(id) id FROM posts WHERE topic=?',t.id).id;
    return (selected?'<span class="cb-badge cb-solution">✓ Принятое решение</span> ':'')+(can?act(c,'/solution',selected?'Снять решение':'Принять решение',{topic:t.id,post:a.id}):'');
  }
  function discover(c,url){
    const q=(url.searchParams.get('q')||'').trim().slice(0,200),tag=(url.searchParams.get('tag')||'').trim().toLocaleLowerCase('ru').slice(0,24),forum=(url.searchParams.get('forum')||'').slice(0,40),author=(url.searchParams.get('author')||'').trim().slice(0,24);
    const filter=url.searchParams.get('filter')||'latest',conditions=[],args=[];
    if(q){conditions.push('(instr(fold(t.title),fold(?))>0 OR EXISTS(SELECT 1 FROM posts p WHERE p.topic=t.id AND instr(fold(p.body),fold(?))>0))');args.push(q,q);}
    if(tag){conditions.push('EXISTS(SELECT 1 FROM topic_tags z WHERE z.topic=t.id AND z.tag=?)');args.push(tag);}
    if(forum){conditions.push('t.forum=?');args.push(forum);}
    if(author){conditions.push('EXISTS(SELECT 1 FROM users z WHERE z.id=t.author AND fold(z.name)=fold(?))');args.push(author);}
    if(filter==='unanswered')conditions.push('(SELECT count(*) FROM posts p WHERE p.topic=t.id)=1');
    if(filter==='solved')conditions.push('EXISTS(SELECT 1 FROM solutions z WHERE z.topic=t.id)');
    if(filter==='unsolved')conditions.push('NOT EXISTS(SELECT 1 FROM solutions z WHERE z.topic=t.id)');
    if(filter==='popular')conditions.push("EXISTS(SELECT 1 FROM posts p WHERE p.topic=t.id AND p.created>=datetime('now','-24 hours'))");
    const where=conditions.length?' WHERE '+conditions.join(' AND '):'',order=filter==='popular'?"(SELECT count(*) FROM posts p WHERE p.topic=t.id AND p.created>=datetime('now','-24 hours')) DESC,t.updated DESC":'t.updated DESC,t.id DESC';
    const n=get('SELECT count(*) n FROM topics t'+where,...args).n,k=pageNum(url);
    const opts=[['latest','Свежие'],['unanswered','Без ответа'],['solved','Решённые'],['unsolved','Без решения'],['popular','Активные за 24 часа']].map(([v,n])=>`<option value="${v}" ${filter===v?'selected':''}>${n}</option>`).join('');
    const forums='<option value="">Все разделы</option>'+all('SELECT id,name FROM forums ORDER BY ord').map(f=>`<option value="${esc(f.id)}" ${forum===f.id?'selected':''}>${esc(f.name)}</option>`).join('');
    const filters=`<form class="formbody" action="/discover"><div class="fieldrow">${inp('q','Поиск',q)}${inp('tag','Тег',tag)}${inp('author','Автор темы',author)}<label>Раздел</label><select name="forum">${forums}</select><label>Фильтр</label><select name="filter">${opts}</select><button>Найти</button></div></form>`;
    send(c,'Обсуждения',heading('Обсуждения','Найдено тем: '+n)+panel('Фильтры',filters)+pagination(url,k,n,25)+panel('Темы',table(c,all(topicSQL+where+' ORDER BY '+order+' LIMIT 25 OFFSET ?',...args,(k-1)*25)))+pagination(url,k,n,25));
  }
  function leaders(weekly){
    return all(`SELECT u.id,u.name,(SELECT count(*) FROM reputation r JOIN posts p ON p.id=r.post WHERE p.author=u.id ${weekly?"AND p.created>=datetime('now','-7 days')":""}) rep,(SELECT count(*) FROM solutions s JOIN posts p ON p.id=s.post WHERE p.author=u.id ${weekly?"AND p.created>=datetime('now','-7 days')":""}) solved FROM users u WHERE u.banned=0 AND u.password IS NOT NULL AND EXISTS(SELECT 1 FROM posts p WHERE p.author=u.id) ORDER BY rep+5*solved DESC,u.id LIMIT 20`).filter(x=>x.rep||x.solved);
  }
  function leaderRows(weekly,limit=20){return leaders(weekly).slice(0,limit).map((u,i)=>line(`<b>${i+1}.</b> ${link('/member/'+u.id,u.name)} · ${u.rep} благодарностей · ${u.solved} решений`)).join('')||empty('Пока нет участников с репутацией.');}
  function homeIntro(c){return panel('Добро пожаловать на CodeBoard',line('Обсуждайте код, получайте помощь, публикуйте проекты и делитесь опытом. '+link('/discover','Найти обсуждение')+' · '+link('/forum/projects','Проекты участников')+(c.u?' · '+link('/appearance','Моя тема'):' · '+btn('/register','Присоединиться'))));}
  function homeActivity(c){
    const recent=all(topicSQL+' ORDER BY t.updated DESC,t.id DESC LIMIT 5');
    const popular=all(topicSQL+" WHERE EXISTS(SELECT 1 FROM posts p WHERE p.topic=t.id AND p.created>=datetime('now','-24 hours')) ORDER BY (SELECT count(*) FROM posts p WHERE p.topic=t.id AND p.created>=datetime('now','-24 hours')) DESC,t.updated DESC LIMIT 5");
    const solutions=all('SELECT p.id,t.title,u.id uid,u.name FROM solutions s JOIN posts p ON p.id=s.post JOIN topics t ON t.id=s.topic JOIN users u ON u.id=p.author ORDER BY p.id DESC LIMIT 5');
    const newcomers=all('SELECT id,name FROM users WHERE password IS NOT NULL AND banned=0 ORDER BY id DESC LIMIT 5');
    return panel('Свежие обсуждения',table(c,recent),link('/discover','Все темы'))+panel('Активные за 24 часа',table(c,popular))+panel('Последние решения',solutions.map(x=>line(link(postHref(x.id),x.title)+' · '+link('/member/'+x.uid,x.name))).join('')||empty('Пока нет принятых решений.'))+panel('Полезные авторы недели',leaderRows(true,5),link('/leaders','Рейтинг'))+panel('Новые участники',line(newcomers.map(u=>link('/member/'+u.id,u.name)).join(', ')||'Пока нет участников.'));
  }
  function getRoute(c,url){
    switch(url.pathname){
      case '/theme.css':{const p=c.u?preferences(c.u.id):{theme:'classic',css:''};c.res.setHeader('Vary','Cookie');c.res.writeHead(200,{'Content-Type':'text/css; charset=utf-8','Cache-Control':'private, no-store'});let css='';try{css=p.theme==='dark'?dark:p.theme==='custom'?safeCss(p.css):'';}catch{}c.res.end(css+(css?'\n@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation:none!important;transition:none!important}}':''));return true;}
      case '/theme-background':{if(!c.u)fail(404,'Фон не найден.');const img=need(wallpaper(c.u.id),'Фон не найден.');c.res.setHeader('Vary','Cookie');c.res.writeHead(200,{'Content-Type':img.mime,'Cache-Control':'private, no-store','Content-Disposition':'inline'});c.res.end(img.image);return true;}
      case '/appearance':appearance(c);return true;
      case '/community-profile':memberSettings(c);return true;
      case '/discover':discover(c,url);return true;
      case '/leaders':send(c,'Рейтинг',heading('Рейтинг участников','Полезность, а не количество сообщений')+panel('Неделя: благодарности и решения к сообщениям за последние 7 дней',leaderRows(true))+panel('За всё время',leaderRows(false)));return true;
      case '/welcome':auth(c);send(c,'Добро пожаловать',heading('Добро пожаловать в CodeBoard')+panel('Начните с трёх шагов',line(link('/settings','1. Заполните профиль'))+line(link('/appearance','2. Выберите тему или напишите свой CSS'))+line(link('/discover','3. Найдите обсуждение')))+line(btn('/','На форум')));return true;
      case '/awards':{const names={staff:'Команда форума',earned:'Достижения',manual:'Особые награды',specialty:'Специализации'};send(c,'Награды',heading('Награды')+Object.entries(names).map(([group,name])=>panel(name,'<div class="badge-library">'+badgeArt.CATALOG.filter(v=>v[2]===group).map(v=>`<div class="badge-library-item"><img class="cb-banner" src="/badges/${v[0]}.svg" width="180" height="36" alt="${esc(v[1])}"><span>${esc(v[6])}</span></div>`).join('')+'</div>')).join('')+(c.u?panel('Ваши значки',line(badges(c.u.id)||'Пока нет значков.')):''));return true;}
      default:return false;
    }
  }
  function adminPanel(c){if(!isAdmin(c))return '';return panel('Особые награды',form(c,'/admin/badge',inp('name','Ник участника','','text','required maxlength="24"')+`<label>Награда</label><select name="badge">${Object.entries(manual).map(([v,n])=>`<option value="${v}">${esc(n)}</option>`).join('')}</select><label>Действие</label><select name="op"><option value="grant">Выдать</option><option value="revoke">Отозвать</option></select>`+submit('Применить')));}
  function postRoute(c,url,f,u){
    switch(url.pathname){
      case '/appearance':{const theme=field(f,'theme',10,1);if(!['classic','dark','custom'].includes(theme))fail(400,'Неизвестная тема.');let css;try{css=safeCss(field(f,'css',16000));}catch(e){fail(400,e.message);}tx(()=>{ensure(u.id);run('UPDATE member_preferences SET theme=?,css=? WHERE user_id=?',theme,css,u.id);});redirect(c,'/');return true;}
      case '/appearance/wallpaper':{const img=decodeWallpaper(f.get('wallpaper')||'');run('INSERT INTO member_wallpapers VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,image=excluded.image',u.id,img.mime,img.image);redirect(c,'/appearance');return true;}
      case '/appearance/wallpaper/remove':run('DELETE FROM member_wallpapers WHERE user_id=?',u.id);redirect(c,'/appearance');return true;
      case '/appearance/reset':tx(()=>{ensure(u.id);run("UPDATE member_preferences SET theme='classic',css='' WHERE user_id=?",u.id);});redirect(c,'/appearance');return true;
      case '/community-profile':{const specialty=field(f,'specialty',40),banner=field(f,'banner',7),fr=field(f,'frame',10),github=field(f,'github',39),telegram=field(f,'telegram',32);if(specialty&&!specialties.includes(specialty)||!/^#[0-9a-f]{6}$/i.test(banner)||!frameAllowed(stats(u.id),fr)||github&&!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(github)||telegram&&!/^[a-z0-9_]{5,32}$/i.test(telegram))fail(400,'Проверьте специализацию, цвет, рамку и ссылки.');tx(()=>{ensure(u.id);run('UPDATE member_preferences SET specialty=?,banner=?,frame=?,github=?,telegram=? WHERE user_id=?',specialty,banner,fr,github,telegram,u.id);});redirect(c,'/member/'+u.id);return true;}
      case '/topic/tags':{const t=need(get('SELECT * FROM topics WHERE id=?',id(f.get('topic'))));if((u.id!==t.author||t.locked)&&!isMod(c))fail(403,'Недостаточно прав.');const list=tags(field(f,'tags',150));tx(()=>setTags(t.id,list));redirect(c,'/topic/'+t.id);return true;}
      case '/solution':{const t=need(get('SELECT * FROM topics WHERE id=?',id(f.get('topic'))));if((t.author!==u.id||t.locked)&&!isMod(c))fail(403,'Недостаточно прав.');const p=need(get('SELECT * FROM posts WHERE id=? AND topic=?',id(f.get('post')),t.id));if(p.author===u.id||p.author===t.author||p.id===get('SELECT min(id) id FROM posts WHERE topic=?',t.id).id)fail(400,'Нельзя принять собственное или первое сообщение.');tx(()=>{if(solved(t.id)===p.id)run('DELETE FROM solutions WHERE topic=?',t.id);else{run('INSERT INTO solutions(topic,post) VALUES(?,?) ON CONFLICT(topic) DO UPDATE SET post=excluded.post',t.id,p.id);notify(p.author,'Ваш ответ принят как решение в теме «'+t.title+'»',postHref(p.id));}});redirect(c,postHref(p.id));return true;}
      case '/admin/badge':{if(!isAdmin(c))fail(403,'Только администратор.');const target=need(get('SELECT id FROM users WHERE fold(name)=fold(?)',field(f,'name',24,2))),badge=field(f,'badge',24,1),op=field(f,'op',10,1);if(!Object.hasOwn(manual,badge)||!['grant','revoke'].includes(op))fail(400,'Неизвестное действие.');tx(()=>{if(op==='grant')run('INSERT OR IGNORE INTO member_awards VALUES(?,?)',target.id,badge);else run('DELETE FROM member_awards WHERE user_id=? AND badge=?',target.id,badge);log(c,(op==='grant'?'Выдача':'Отзыв')+' награды '+badge+' пользователю #'+target.id);});redirect(c,'/moderation');return true;}
      default:return false;
    }
  }
  return {themeLink,badges,stats,frame,profileExtras,topicExtras,topicDetails,solutionAction,homeIntro,homeActivity,getRoute,postRoute,tags,setTags,adminPanel};
}
module.exports={safeCss,createCommunity};
