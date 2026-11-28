// CDP-driven UI check (no repo deps). usage: node ui.mjs <outdir>
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const out = process.argv[2]; const W='http://localhost:3001';
// Chrome must already be running: Google Chrome --headless=new --remote-debugging-port=9333 --user-data-dir=<tmp> about:blank
const chrome={kill(){}};
const targets = await (await fetch('http://localhost:9333/json')).json();
const page = targets.find(t=>t.type==='page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const pend=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
const ev=async(expr)=>(await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true})).result.result.value;
const go=async(u)=>{await send('Page.navigate',{url:u}); await new Promise(r=>setTimeout(r,900));};
const shot=async(n)=>{const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`${out}/${n}.png`,Buffer.from(r.result.data,'base64'));};
await send('Page.enable'); await send('Runtime.enable');
const log=[];
const text=async()=>ev('document.body.innerText');
await go(W+'/'); await shot('ui-01-visitor-home'); log.push('visitor home: '+JSON.stringify(await text()));
await go(W+'/register'); await shot('ui-02-register-form');
// fill and submit through the real form
await ev(`document.querySelector('#name').value='Ana UI';document.querySelector('#email').value='ana.ui@example.com';document.querySelector('#password').value='senha-12345';document.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,1200)); await shot('ui-03-after-register-logged-home'); log.push('after register URL '+await ev('location.href')+' text: '+JSON.stringify(await text()));
// logout through button
await ev(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Sair').click()`); await new Promise(r=>setTimeout(r,1200));
await shot('ui-04-after-logout'); log.push('after logout URL '+await ev('location.href')+' text: '+JSON.stringify(await text()));
// duplicate register error
await go(W+'/register');
await ev(`document.querySelector('#name').value='Ana UI';document.querySelector('#email').value='ANA.UI@example.com';document.querySelector('#password').value='senha-12345';document.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,1200)); await shot('ui-05-register-duplicate-error'); log.push('dup register text: '+JSON.stringify(await text()));
// wrong login
await go(W+'/login');
await ev(`document.querySelector('#email').value='participante@catraca.test';document.querySelector('#password').value='errada-123';document.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,1200)); await shot('ui-06-login-wrong'); log.push('wrong login text: '+JSON.stringify(await text()));
// participant login -> 403 in organizer
await go(W+'/login');
await ev(`document.querySelector('#email').value='participante@catraca.test';document.querySelector('#password').value='Participante-1';document.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,1200)); await shot('ui-07-participant-logged'); log.push('participant URL '+await ev('location.href')+' text: '+JSON.stringify(await text()));
await go(W+'/organizer/events'); await shot('ui-08-participant-organizer-403'); log.push('participant /organizer/events text: '+JSON.stringify(await text()));
await ev(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Sair').click()`); await new Promise(r=>setTimeout(r,1000));
// organizer login
await go(W+'/login');
await ev(`document.querySelector('#email').value='organizador.a@catraca.test';document.querySelector('#password').value='Organizador-A-1';document.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,1200)); await shot('ui-09-organizer-area'); log.push('organizer URL '+await ev('location.href')+' text: '+JSON.stringify(await text()));
// visitor -> organizer/events redirect
await ev(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Sair').click()`); await new Promise(r=>setTimeout(r,1000));
await go(W+'/organizer/events'); await shot('ui-10-visitor-redirected-login'); log.push('visitor /organizer/events landed URL '+await ev('location.href'));
fs.writeFileSync(out+'/ui-log.txt',log.join('\n')+'\n');
ws.close(); chrome.kill();
