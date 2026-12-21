import "./interactions"
import "./log-viewer"
const expand=document.querySelector<HTMLButtonElement>('.expandAll')
if(expand){
 const rows=Array.from(document.querySelectorAll<HTMLTableRowElement>('.clientRow'))
 function toggle(row:HTMLTableRowElement,open:boolean){
   row.querySelector('button')!.setAttribute('aria-expanded',String(open))
   ;(row.nextElementSibling as HTMLElement).hidden=!open
 }
 function update(){
   const all=rows.every(row=>row.querySelector('button')!.ariaExpanded==='true')
   expand!.setAttribute('aria-expanded',String(all))
   expand!.querySelector('span')!.textContent=all?'Collapse all':'Expand all'
 }
 for(const row of rows)row.nextElementSibling?.querySelector('.collapseClient')?.addEventListener('click',()=>{toggle(row,false);update();row.querySelector('button')?.focus()})
 for(const row of rows)row.addEventListener('click',event=>{
   if((event.target as Element).closest('a,.failureButton,dialog'))return
   toggle(row,row.querySelector('button')!.ariaExpanded!=='true')
   update()
 })
 expand.addEventListener('click',()=>{
   const open=expand.ariaExpanded!=='true'
   for(const row of rows)toggle(row,open)
   update()
 })
}

const select=document.querySelector<HTMLSelectElement>('.activity select')
if(select){
 const activity=document.querySelector<HTMLElement>('.activity')!
 const empty=activity.querySelector('strong')
 const missing=document.createElement('p')
 missing.className='note'
 missing.textContent='No suite runs recorded for this client.'
 activity.append(missing)
 function filter(){
   const all=select!.value==='all'
   const visible=(el:HTMLElement)=>all||select!.value===el.dataset.client
   let runs=0,smoke=0,builds=0
   for(const row of activity.querySelectorAll<HTMLElement>('tr[data-client]')){
     row.hidden=!visible(row)
     if(!row.hidden)runs++
   }
   for(const article of document.querySelectorAll<HTMLElement>('article[data-count]')){
     article.hidden=!visible(article)
     if(!article.hidden){builds++;smoke+=Number(article.dataset.count)}
   }
   const panel=document.querySelector<HTMLElement>('article[data-count]')?.parentElement
   if(panel)panel.hidden=!builds
   const table=activity.querySelector<HTMLElement>('.scroll')
   if(table)table.hidden=!runs
   missing.hidden=!!empty||runs>0
   if(empty)empty.textContent='No suite runs recorded'+(all?'':' for this client')
   activity.querySelector('[data-runs]')!.textContent=runs.toLocaleString('en-US')
   activity.querySelector('[data-smoke]')!.textContent=smoke.toLocaleString('en-US')
 }
 select.addEventListener('change',filter)
 filter()
}
