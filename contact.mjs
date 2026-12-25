export function contactFields(result, post) {
  const allowed=['telegram','exchange','both','unknown'];
  let type=allowed.includes(result.contact_type) ? result.contact_type : 'unknown';
  let contact=String(result.telegram_contact||'').trim();
  const token=contact.match(/^(?:@|https:\/\/t\.me\/)([a-zA-Z0-9_]{5,32})\/?$/)?.[1];
  const hay=[post.text||'',...(post.links||[])].join(' ').toLowerCase();
  const literal=token && (hay.includes('@'+token.toLowerCase()) || hay.includes('t.me/'+token.toLowerCase()));
  if(!literal || token.toLowerCase()===String(post.username||'').toLowerCase()) contact='';
  if(!contact && (type==='telegram'||type==='both')) type=type==='both'?'exchange':'unknown';
  if(type==='exchange'||type==='unknown') contact='';
  return {contact_type:type,exchange_name:(type==='exchange'||type==='both')?String(result.exchange_name||'').slice(0,100):'',telegram_contact:contact};
}
export function inContactFilter(type, filter) {
  if(filter==='all') return true;
  return type===filter || (type==='both' && (filter==='telegram'||filter==='exchange'));
}
