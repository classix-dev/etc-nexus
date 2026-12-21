const open=document.querySelector<HTMLButtonElement>('#openRunLogs')
const dialog=document.querySelector<HTMLDialogElement>('#runLogs')
if(open&&dialog){
 const query=<T extends HTMLElement>(s:string)=>dialog.querySelector<T>(s)!
 const input=query<HTMLInputElement>('input[type=search]'), hide=query<HTMLInputElement>('input[type=checkbox]')
 const next=query<HTMLButtonElement>('[data-next]'), prev=query<HTMLButtonElement>('[data-prev]')
 const pre=query('pre'), status=query('[role=status]')
 let rows:string[][]=[], page=0, request:AbortController|undefined
 const render=()=>{
  const needle=input.value.trim().toLowerCase()
  const visible=rows.filter(([s,line])=>(!hide.checked||s!=='passed')&&(!needle||line.toLowerCase().includes(needle)))
  const from=page*100,end=Math.min(from+100,visible.length)
  pre.textContent=visible.slice(from,end).map(([s,line])=>s+'  '+line).join('\n')
  pre.scrollTop=0
  status.textContent=visible.length?(from+1)+'–'+end+' of '+visible.length:'No matching records'
  prev.disabled=!page
  next.disabled=end>=visible.length
 }
 input.oninput=hide.onchange=()=>{page=0;render()}
 next.onclick=()=>{page++;render()}
 prev.onclick=()=>{page--;render()}
 const buttons=Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-file]'))
 for(const button of buttons)button.onclick=async()=>{
  request?.abort()
  request=new AbortController()
  const {signal}=request
  const file=button.dataset.file!
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
  query<HTMLAnchorElement>('a').href=file
  rows=[];page=0;render()
  status.textContent='Loading records…'
  try{
   const response=await fetch(file,{signal,credentials:'omit',redirect:'error'})
   if(!response.ok)throw Error()
   const bytes=await response.arrayBuffer()
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
   if(signal.aborted)return
   if(hash!==button.dataset.digest)throw Error()
   rows=JSON.parse(new TextDecoder().decode(bytes))
   hide.checked=rows.some(([s])=>s!=='passed')
   input.value=''
   render()
  }catch{if(!signal.aborted)status.textContent='Unable to verify records. Refresh the page and retry.'}
 }
 dialog.onclose=()=>{request?.abort();rows=[];pre.textContent=''}
 query('button[aria-label]').onclick=()=>dialog.close()
 open.onclick=()=>{dialog.showModal();buttons[0].click()}
 const title=document.querySelector('h1')
 if(title){title.insertAdjacentElement('afterend',open);open.hidden=false}
}
