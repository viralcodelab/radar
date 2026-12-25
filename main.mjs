import { config, channels, filters } from './config.mjs';
import { parsePreview, fresh, fingerprint, candidate } from './parse.mjs';
import { openDB } from './db.mjs';
import { telegram, send, card } from './telegram.mjs';
import { classify, draft } from './groq.mjs';
import { startMiniapp } from './miniapp.mjs';
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
const log = (...args) => console.log(new Date().toISOString(),...args);
if (!config.token) { console.error('Укажите TELEGRAM_BOT_TOKEN в .env'); process.exit(1); }
if (config.owner && !config.groqKey) { console.error('Укажите GROQ_API_KEY в .env'); process.exit(1); }
const db=openDB();
db.excludeSource('freelanceroff');
startMiniapp(db);
let stopping=false;
const enabled=()=>!!config.owner && !!config.groqKey && db.meta('paused','0')!=='1';
async function scan() {
  const list=channels();
  let cursor=0, ok=0, failed=0, added=0;
  await Promise.all(Array.from({length:config.concurrency},async()=>{
    while(!stopping && cursor<list.length) {
      const username=list[cursor++];
      try {
        const r=await fetch('https://t.me/s/'+username,{signal:AbortSignal.timeout(20000)});
        if(!r.ok) throw new Error('HTTP '+r.status);
        const html=await r.text();
        const posts=parsePreview(html,username);
        if(!posts.length) { failed++; continue; }
        ok++;
        for(const post of posts) {
          if(fresh(post.date,config.maxAge) && candidate(post.text) && db.add(post,fingerprint(post.text))) added++;
        }
      } catch { failed++; }
    }
  }));
  log('Scan', {ok,failed,added,total:list.length});
}
async function scanLoop() {
  while(!stopping) {
    if(enabled()) { try { await scan(); } catch(e) { log('Scan error',e.message); } }
    await sleep(config.interval*1000);
  }
}
async function worker() {
  while(!stopping) {
    const row=enabled() ? db.pending() : null;
    if(!row) { await sleep(2000); continue; }
    const post=JSON.parse(row.payload);
    if(!fresh(post.date,config.maxAge)) { db.update(row.id,'expired'); continue; }
    try {
      const a=row.status==='accepted' ? JSON.parse(row.assessment) : await classify(post);
      if(!a.matches || !a.fresh || a.score<config.minScore) db.update(row.id,'rejected',a);
      else if(!fresh(post.date,config.maxAge)) db.update(row.id,'expired',a);
      else {
        db.update(row.id,'accepted',a);
        const notifyTypes=(process.env.NOTIFY_CONTACT_TYPES||'telegram,both').split(',').map(s=>s.trim());
        if(notifyTypes.includes(a.contact_type)) {
          const c=card(db.get(row.id));
          await send(c.text,c.markup);
          db.update(row.id,'sent',a);
        } else db.update(row.id,'stored',a);
      }
    } catch(e) {
      log('Lead processing error',row.id,e.message);
      // Accepted items retain their assessment for delivery retries.
      db.defer(row.id,Math.min(900000,60000*2**Math.min(row.attempts,4)));
    }
    await sleep(config.groqDelay);
  }
}
async function contactBackfill() {
  while(!stopping) {
    const row=enabled() ? db.needingContact() : null;
    if(!row) { await sleep(10000); continue; }
    try {
      const a=await classify(JSON.parse(row.payload));
      const previous=JSON.parse(row.assessment);
      db.update(row.id,row.status,{...previous,contact_type:a.contact_type,exchange_name:a.exchange_name,telegram_contact:a.telegram_contact});
    } catch(e) {
      log('Contact backfill error',row.id,e.message);
      db.defer(row.id,Math.min(900000,60000*2**Math.min(row.attempts,4)));
    }
    await sleep(Math.max(config.groqDelay,5000));
  }
}
async function handle(update) {
  const msg=update.message, cb=update.callback_query;
  if(msg?.chat?.type==='private' && /^\/id(?:@\w+)?(?:\s|$)/.test(msg.text||'')) {
    await telegram('sendMessage',{chat_id:msg.chat.id,text:'Твой chat ID: '+msg.chat.id}); return;
  }
  const chat=msg?.chat || cb?.message?.chat;
  if(!config.owner || chat?.type!=='private' || String(chat.id)!==config.owner) {
    if(msg?.chat?.type==='private' && !config.owner && /^\/start/.test(msg.text||''))
      await telegram('sendMessage',{chat_id:msg.chat.id,text:'Для настройки отправь /id и укажи этот ID в OWNER_CHAT_ID.'});
    if(cb) await telegram('answerCallbackQuery',{callback_query_id:cb.id});
    return;
  }
  if(cb) {
    await telegram('answerCallbackQuery',{callback_query_id:cb.id});
    const m=String(cb.data||'').match(/^draft:(\d+)$/);
    if(m) {
      const row=db.get(Number(m[1]));
      if(row?.assessment) {
        try { await send('✍️ Черновик для '+JSON.parse(row.payload).url+'\n\n'+await draft(JSON.parse(row.payload),JSON.parse(row.assessment))); }
        catch(e) { await send('Не удалось создать черновик. Попробуй позже.'); log('Draft error',e.message); }
      }
    }
    return;
  }
  const command=(msg?.text||'').trim().split(/\s/)[0].split('@')[0];
  const startId=(msg?.text||'').match(/^\/start(?:@\w+)?\s+lead_(\d+)$/);
  if(startId) {
    const row=db.get(Number(startId[1]));
    if(!row?.assessment) { await send('Заказ не найден.'); return; }
    try { await send('✍️ Черновик для '+JSON.parse(row.payload).url+'\n\n'+await draft(JSON.parse(row.payload),JSON.parse(row.assessment))); }
    catch(e) { await send('Не удалось создать черновик. Попробуй позже.'); log('Draft error',e.message); }
  }
  else if(command==='/start' || command==='/help') {
    const markup=config.miniappUrl ? {inline_keyboard:[[{text:'Открыть заказы',web_app:{url:config.miniappUrl}}]]} : undefined;
    await send('Бот поиска заказов.\n/status — состояние\n/latest — последние лиды\n/filters — фильтры\n/pause — пауза\n/resume — продолжить\n/id — мой ID',markup);
  }
  else if(command==='/status') await send('Мониторинг: '+(enabled()?'включён':'пауза')+'\nКаналов: '+channels().length+'\n'+db.counts().map(x=>x.status+': '+x.n).join('\n'));
  else if(command==='/filters') await send('Текущие фильтры из filters.txt\n\n'+filters());
  else if(command==='/pause') { db.set('paused','1'); await send('Мониторинг на паузе.'); }
  else if(command==='/resume') { db.set('paused','0'); await send('Мониторинг включён.'); }
  else if(command==='/latest') {
    const rows=db.latest();
    if(!rows.length) await send('Подходящих лидов пока нет.');
    for(const row of rows) { const c=card(row); await send(c.text,c.markup); }
  }
}
async function botLoop() {
  let offset=Number(db.meta('offset','0'));
  while(!stopping) {
    try {
      const updates=await telegram('getUpdates',{offset,timeout:25,allowed_updates:['message','callback_query']});
      for(const u of updates) {
        try { await handle(u); } catch(e) { log('Update error',e.message); }
        offset=u.update_id+1; db.set('offset',offset);
      }
    } catch(e) { log('Polling error',e.message); await sleep(5000); }
  }
}
process.on('SIGINT',()=>{stopping=true; log('Stopping'); setTimeout(()=>process.exit(0),1000);});
process.on('SIGTERM',()=>{stopping=true; setTimeout(()=>process.exit(0),1000);});
log('Bot started',config.owner?'owner configured':'setup mode: send /id to bot');
try { const me=await telegram('getMe',{}); db.set('bot_username',me.username); }
catch(e) { log('Bot identity unavailable',e.message); }
await Promise.all([botLoop(),scanLoop(),worker(),contactBackfill()]);
