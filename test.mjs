import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePreview, fresh, fingerprint, candidate } from './parse.mjs';
import { openDB } from './db.mjs';
import { contactFields,inContactFilter } from './contact.mjs';
test('parse public preview and preserve links',()=>{
  const html='<div data-post="example/42"><div class="tgme_widget_message_text">Нужен сайт<br><a href="https://t.me/client">Контакт</a></div><time datetime="2026-12-25T10:00:00+00:00"></time></div>';
  const [p]=parsePreview(html,'example');
  assert.equal(p.id,'example/42'); assert.match(p.text,/Нужен сайт/);
  assert.deepEqual(p.links,['https://t.me/client']);
  assert.equal(parsePreview(html,'other').length,0);
});
test('freshness boundaries and candidate filtering',()=>{
  const now=Date.parse('2026-12-25T11:00:00Z');
  assert.equal(fresh('2026-12-25T10:00:00Z',60,now),true);
  assert.equal(fresh('2026-12-25T09:59:59Z',60,now),false);
  assert.equal(fresh('invalid',60,now),false);
  assert.equal(candidate('Нужен Telegram бот'),true);
  assert.equal(candidate('Продаю диван'),false);
});
test('deduplicate posts and retain accepted assessment',()=>{
  const db=openDB(':memory:');
  const post={id:'example/1',date:'2026-12-25T10:00:00Z',text:'Нужен сайт'};
  assert.equal(db.add(post,fingerprint(post.text)),true);
  assert.equal(db.add({...post,id:'other/2'},fingerprint(post.text)),false);
  const row=db.pending(); db.update(row.id,'accepted',{matches:true});
  assert.equal(db.pending().status,'accepted');
  db.update(row.id,'sent',{matches:true}); assert.equal(db.pending(),undefined);
  db.close();
});
test('contact classification and filters',()=>{
  const post={username:'source',text:'Пишите @client_name, проект также на Kwork',links:[]};
  const c=contactFields({contact_type:'both',exchange_name:'Kwork',telegram_contact:'@client_name'},post);
  assert.equal(c.contact_type,'both');
  assert.equal(inContactFilter(c.contact_type,'telegram'),true);
  assert.equal(inContactFilter(c.contact_type,'exchange'),true);
  assert.equal(contactFields({contact_type:'telegram',telegram_contact:'@invented'},post).contact_type,'unknown');
  assert.equal(contactFields({contact_type:'telegram',telegram_contact:'@source'},{...post,text:'@source'}).contact_type,'unknown');
});
