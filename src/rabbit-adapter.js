// Poruch: адаптер Rabbit OS3 (os3.rabbit.tech) — єдине місце, що знає
// DOM Rabbit. Тиха деградація: невідомий стан = null/порожньо, не помилка.
// Нічого не виконується само: type/click/send викликаються тільки явною
// командою (Zero Two через CDP за словом власника). Текст розмов не читається:
// тільки службові підписи кнопок і стан поля вводу.
window.PoruchRabbitAdapter = {
  stateScript: `(() => { try {
    if (!location.hostname.endsWith('rabbit.tech')) return null;
    const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.display!=='none'&&c.visibility!=='hidden'};
    const input=[...document.querySelectorAll('textarea[aria-label="message input"],textarea')].find(vis);
    const btns=[...document.querySelectorAll('button,[role=button]')].filter(vis).map(e=>(e.getAttribute('aria-label')||e.title||'').trim()).filter(Boolean);
    return {url:location.href,title:document.title,lang:document.documentElement.lang||null,
      loggedIn:!!input, hasInput:!!input, inputValueLength:input?(input.value||'').length:0,
      canSend:btns.includes('send message'), canAttach:btns.includes('attach files'),
      hasSettings:btns.includes('settings'), hasSearch:btns.includes('search this chat')};
  } catch { return null; } })()`,
  actionsScript: `(() => { try {
    const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.display!=='none'&&c.visibility!=='hidden'};
    const seen=new Set(),out=[];
    for(const e of document.querySelectorAll('button,[role=button],a')){if(!vis(e))continue;
      const label=(e.getAttribute('aria-label')||e.title||e.innerText||'').trim().replace(/\\s+/g,' ').slice(0,80);
      if(label&&!seen.has(label)){seen.add(label);out.push(label)}}
    return out.slice(0,120);
  } catch { return []; } })()`,
  // Ввести текст у поле повідомлення БЕЗ надсилання.
  typeScript: text => `(() => { try {
    const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
    const input=[...document.querySelectorAll('textarea[aria-label="message input"],textarea')].find(vis);
    if(!input) return {ok:false,reason:'no-input'};
    input.focus();
    const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value')?.set;
    if(setter) setter.call(input, ${JSON.stringify('__TEXT__')}); else input.value=${JSON.stringify('__TEXT__')};
    input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:${JSON.stringify('__TEXT__')}}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
    return {ok:true,length:(input.value||'').length};
  } catch(e){ return {ok:false,reason:String(e).slice(0,120)}; } })()`.split('__TEXT__').join(JSON.stringify(String(text ?? '')).slice(1,-1)),
  // Клік по видимій кнопці за точним aria-label/title/текстом. Тільки явною командою.
  clickScript: label => `(() => { try {
    const want=${JSON.stringify(String(label ?? ''))}.trim().toLowerCase();
    const vis=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&r.height>0&&c.display!=='none'&&c.visibility!=='hidden'};
    const el=[...document.querySelectorAll('button,[role=button],a')].filter(vis).find(e=>
      [(e.getAttribute('aria-label')||''),(e.title||''),(e.innerText||'')].some(v=>v.trim().replace(/\\s+/g,' ').toLowerCase()===want));
    if(!el) return {ok:false,reason:'not-found'};
    el.click(); return {ok:true,label:want};
  } catch(e){ return {ok:false,reason:String(e).slice(0,120)}; } })()`,
};
