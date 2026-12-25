import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config, root } from './config.mjs';
export function startMiniapp(db) {
  if (!config.miniappUrl && !config.railway) return null;
  const files = {'/':['index.html','text/html; charset=utf-8'], '/app.js':['app.js','text/javascript; charset=utf-8'], '/style.css':['style.css','text/css; charset=utf-8']};
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(req.method!=='GET') { res.writeHead(405); res.end(); return; }
    if(url.pathname==='/health') {
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}); res.end('ok'); return;
    }
    if(url.pathname==='/api/leads') {
      const leads=db.feed().map(row=>{
        const p=JSON.parse(row.payload), a=JSON.parse(row.assessment);
        const contact=a.telegram_contact?.startsWith('@') ? 'https://t.me/'+a.telegram_contact.slice(1) : (a.telegram_contact||'');
        return {id:row.id,title:a.category,summary:a.summary,budget:a.budget,score:a.score,date:p.date,url:p.url,source:p.username,contact,contact_type:a.contact_type||'unknown',exchange_name:a.exchange_name||''};
      });
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify({leads,bot:db.meta('bot_username')})); return;
    }
    const file=files[url.pathname];
    if(!file) { res.writeHead(404); res.end(); return; }
    try { const content=fs.readFileSync(path.join(root,'web',file[0])); res.writeHead(200,{'Content-Type':file[1]}); res.end(content); }
    catch { res.writeHead(500); res.end(); }
  });
  server.listen(config.port,process.env.HOST || '0.0.0.0');
  return server;
}
