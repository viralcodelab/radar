const tg=window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
const el=id=>document.getElementById(id);
let leads=[], bot='', savedOnly=false;
let saved=new Set(JSON.parse(localStorage.getItem('savedLeads')||'[]'));
function open(url) {
  if(tg && url.startsWith('https://t.me/')) tg.openTelegramLink(url);
  else window.open(url,'_blank','noopener');
}
function node(tag,cls,text) {
  const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n;
}
function render() {
  const q=el('search').value.toLowerCase(), cat=el('category').value;
  const type=el('contactType').value;
  const list=leads.filter(l=>(type==='all'||l.contact_type===type||(l.contact_type==='both'&&(type==='telegram'||type==='exchange')))&&(!savedOnly||saved.has(l.id))&&(!cat||l.title===cat)&&(!q||(l.title+' '+l.summary).toLowerCase().includes(q)));
  list.sort((a,b)=>el('sort').value==='score' ? b.score-a.score || Date.parse(b.date)-Date.parse(a.date) : Date.parse(b.date)-Date.parse(a.date));
  el('count').textContent='Найдено: '+list.length;
  const feed=el('feed'); feed.replaceChildren();
  for(const l of list) {
    const card=node('article','card'), top=node('div','top');
    top.append(node('h2','',l.title));
    const heart=node('button','heart'+(saved.has(l.id)?' active':''),saved.has(l.id)?'♥':'♡');
    heart.setAttribute('aria-label','Избранное');
    heart.onclick=()=>{saved.has(l.id)?saved.delete(l.id):saved.add(l.id);localStorage.setItem('savedLeads',JSON.stringify([...saved]));render();};
    top.append(heart); card.append(top);
    card.append(node('div','meta',new Date(l.date).toLocaleString('ru-RU')+' · @'+l.source));
    const labels={telegram:'Telegram',exchange:'Биржа',both:'Telegram и биржа',unknown:'Способ связи не определён'};
    card.append(node('div','meta',(labels[l.contact_type]||labels.unknown)+(l.exchange_name?' · '+l.exchange_name:'')));
    card.append(node('p','summary',l.summary),node('span','budget',l.budget));
    const actions=node('div','actions'), original=node('button','','Открыть пост');
    original.onclick=()=>open(l.url); actions.append(original);
    if(l.contact) {
      const contact=node('button','','Написать');
      contact.onclick=()=>open(l.contact); actions.append(contact);
    }
    if(bot) {
      const reply=node('button','primary','Черновик отклика');
      reply.onclick=()=>open('https://t.me/'+bot+'?start=lead_'+l.id); actions.append(reply);
    }
    card.append(actions); feed.append(card);
  }
  if(!list.length) feed.append(node('p','meta','Заказов пока нет.'));
}
function tab(savedTab) {
  savedOnly=savedTab; el('all').classList.toggle('selected',!savedTab); el('saved').classList.toggle('selected',savedTab); render();
}
el('all').onclick=()=>tab(false); el('saved').onclick=()=>tab(true);
el('search').oninput=render; el('category').onchange=render;
el('contactType').onchange=render; el('sort').onchange=render;
async function load() {
  try {
    const r=await fetch('/api/leads'); if(!r.ok) throw Error();
    const data=await r.json(); leads=data.leads; bot=data.bot;
    for(const c of [...new Set(leads.map(l=>l.title))].sort()) {
      const o=node('option','',c);o.value=c;el('category').append(o);
    }
    render();
  } catch { el('count').textContent='Не удалось загрузить ленту. Обнови страницу.'; }
}
load();
