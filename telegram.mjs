import { config } from './config.mjs';
export async function telegram(method, body) {
  let response;
  try {
    response = await fetch('https://api.telegram.org/bot'+config.token+'/'+method, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
      signal:AbortSignal.timeout(method === 'getUpdates' ? 35000 : 20000)
    });
  } catch { throw new Error('Telegram connection failed'); }
  const data = await response.json();
  if (!data.ok) throw new Error('Telegram '+method+' HTTP '+response.status+': '+String(data.description || '').slice(0,160));
  return data.result;
}
export function send(text, markup) {
  return telegram('sendMessage',{chat_id:config.owner,text:text.slice(0,4000), ...(markup ? {reply_markup:markup} : {}), link_preview_options:{is_disabled:true}});
}
export function card(row) {
  const post=JSON.parse(row.payload), a=JSON.parse(row.assessment);
  const labels={telegram:'Telegram',exchange:'Биржа',both:'Telegram и биржа',unknown:'Не определён'};
  const text='📌 '+a.category+' · '+a.score+'/100\n'+a.summary+'\n💰 '+a.budget+
    '\nСвязь: '+(labels[a.contact_type]||labels.unknown)+(a.exchange_name?' · '+a.exchange_name:'')+
    '\n🕒 '+post.date.replace('T',' ').slice(0,16)+' UTC\nИсточник: @'+post.username+'\n\n'+post.text.slice(0,2200);
  const contact=a.telegram_contact?.startsWith('@') ? 'https://t.me/'+a.telegram_contact.slice(1) : a.telegram_contact;
  const buttons=[{text:'Открыть пост',url:post.url},{text:'Черновик отклика',callback_data:'draft:'+row.id}];
  if(contact) buttons.unshift({text:'Контакт',url:contact});
  return {text,markup:{inline_keyboard:[buttons.slice(0,1),buttons.slice(1)]}};
}
