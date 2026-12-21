// The live dashboard and static snapshot use the same native controls.
function collapse(panel:HTMLElement,focus:boolean){
 const trigger=panel.previousElementSibling!.querySelector<HTMLButtonElement>('.suiteToggle')!
 trigger.setAttribute('aria-expanded','false')
 panel.hidden=true
 if(focus)trigger.focus()
}

function handleClick(e:MouseEvent){
 const el=e.target
 if(!(el instanceof Element))return
 if(el.closest(".collapseBuild")){
  const build=el.closest<HTMLDetailsElement>(".buildCard")!
  build.open=false
  const heading=build.querySelector("summary")!
  heading.focus({preventScroll:true})
  heading.scrollIntoView({block:"nearest"})
  return
 }
 const failure=el.closest('.failureButton')
 if(failure){
  const dialog=failure.nextElementSibling as HTMLDialogElement
  dialog.showModal()
  dialog.scrollTop=0
  return
 }
 if(el.closest('[data-close-dialog]')||el.matches('.failDialog')){
  el.closest('dialog')?.close()
  return
 }
 const toggle=el.closest('.suiteToggle')
 if(toggle){
  const panel=toggle.closest('section')!.nextElementSibling as HTMLElement
  const show=panel.hidden
  panel.parentElement!.querySelectorAll<HTMLElement>('.suiteList:not([hidden])').forEach(p=>collapse(p,false))
  if(show){
   panel.hidden=false
   toggle.setAttribute('aria-expanded','true')
  }
 }
 if(el.closest('.closeSuite'))collapse(el.closest<HTMLElement>('.suiteList')!,true)
}
function handleKey(e:KeyboardEvent){
 if(e.key!=='Escape'||document.querySelector('dialog[open]'))return
 const grid=(e.target as Element).closest('.coverageGrid')
 const panel=grid?.querySelector<HTMLElement>('.suiteList:not([hidden])')
 if(panel)collapse(panel,true)
}
document.addEventListener('click',handleClick)
document.addEventListener('keydown',handleKey)
if(import.meta.hot)import.meta.hot.dispose(()=>{
 document.removeEventListener('click',handleClick)
 document.removeEventListener('keydown',handleKey)
})
