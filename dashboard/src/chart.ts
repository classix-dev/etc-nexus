import {init,use} from 'echarts/core'
import {BarChart} from 'echarts/charts'
import {GridComponent,TooltipComponent,GraphicComponent} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'
use([BarChart,GridComponent,TooltipComponent,GraphicComponent,CanvasRenderer])

function mount(panel:HTMLElement){
 const node=panel.querySelector<HTMLElement>('.workPlot')!
 const names=panel.querySelector<HTMLElement>('.plotNames')!
 const info=panel.querySelector<HTMLElement>('.plotSelection')!
 const buttons=Array.from(panel.querySelectorAll<HTMLButtonElement>('.chartFilters button'))
 const chart=init(node,undefined,{width:300,height:250})
 const enabled=(name:string)=>buttons.filter(b=>b.dataset[name]&&b.getAttribute('aria-pressed')==='true')
 function draw(){
  const metrics=enabled('measure')
  const series=enabled('series')
  const workload=enabled('work')
  const rows=Array.from(panel.querySelectorAll<HTMLTableRowElement>('tbody tr'))
  const visible=rows.filter(row=>{
    row.hidden=!series.some(b=>b.dataset.series===row.dataset.client)||!workload.some(b=>b.dataset.work===row.dataset.key)
    return !row.hidden
  })
  const compact=panel.clientWidth<660
  const left=0
  const space=node.parentElement!.clientWidth
  const fit=Math.max(1,Math.floor(space/(compact?110:145)))
  const width=Math.round(space*Math.max(1,metrics.length/fit))
  const data:(HTMLTableRowElement|null)[]=[]
  const graphics:any[]=[]
  const step=compact?29:30, top=48
  names.style.paddingTop=top+'px'
  for(const row of visible){
   if(row.dataset.key!==data.at(-1)?.dataset.key){
    const y=top+data.length*step
    graphics.push({type:'rect',shape:{x:0,y,width,height:step},style:{fill:'#1c202d'},silent:true})
    data.push(null)
   }
   data.push(row)
  }
  info.hidden=true
  if(!data.length||!metrics.length){
   names.replaceChildren()
   node.hidden=true
   info.hidden=false
   info.textContent='Select at least one client, workload and metric with matching runs.'
   return
  }
  names.replaceChildren(...data.map((r,i)=>{
   const el=document.createElement('div')
   el.className=r?'runLabel':'workLabel'
   el.textContent=r?r.cells[1].textContent:data[i+1]!.cells[0].textContent
   el.style.height=step+'px'
   return el
  }))
  node.hidden=false
  const height=top+data.length*step+6
  node.style.width=width+'px'
  node.style.height=height+'px'
  chart.resize({width,height})
  const grids:any[]=[],xAxis:any[]=[],yAxis:any[]=[],bars:any[]=[]
  const col=(width-left)/metrics.length
  function detail(i:number){
   const r=data[i]
   if(!r)return ''
   const coverage=r.dataset.coverage
   return [r.cells[1].textContent,r.cells[0].textContent,r.dataset.state,r.cells[3].textContent+' cases in '+r.cells[4].textContent,
     coverage?coverage+'% of time sampled':'',r.cells[10].textContent+' UTC'].filter(Boolean).join(' · ')
  }
  metrics.forEach((button,i)=>{
   const key=button.dataset.measure!
   const percentage=key==='busy'||key==='memory'
   const values=data.map(r=>r?.dataset[key]==null?null:Number(r.dataset[key]))
   const max=100
   const peaks=new Map<string,number>()
   for(const r of visible){
    const k=r.dataset.key!
    peaks.set(k,Math.max(peaks.get(k)??0,Number(r.dataset[key]??0)))
   }
   const x=left+col*i
   const available=col-(compact?12:16)
   const reserve=compact?48:56
   const span=available-reserve
   const label=(v:number)=>key==='elapsed'&&v>=60?Math.floor(v/60)+'m '+Math.floor(v%60)+'s':v.toLocaleString('en-US',{maximumFractionDigits:v>=100?0:v>=1?1:3})+(percentage?'%':['median','p95','elapsed'].includes(key)?'s':'')
   graphics.push({type:'text',left:x,top:25,style:{text:'('+button.dataset.guide+')',fill:'#9daac1',font:(compact?10:11)+'px Inter, sans-serif'},silent:true})
   graphics.push({type:'text',left:x,top:7,style:{text:button.textContent,fill:'#b4bed3',font:'600 '+(compact?10:12)+'px Inter, sans-serif'},silent:true})
   grids.push({left:x,top,width:span,height:data.length*step,outerBoundsMode:'none'})
   xAxis.push({gridIndex:i,type:'value',min:0,max,show:false})
   yAxis.push({gridIndex:i,type:'category',inverse:true,data:data.map((r,j)=>String(j)),show:false})
   bars.push({type:'bar',xAxisIndex:i,yAxisIndex:i,barWidth:12,barMinHeight:0,
     data:values.map((v,j)=>{
      if(v===null)return null
      const color=series.find(s=>s.dataset.series===data[j]!.dataset.client)!.style.getPropertyValue('--series')
      const peak=peaks.get(data[j]!.dataset.key!)!
      return {value:percentage?v:peak?100*v/peak:0,itemStyle:{color,borderRadius:[0,4,4,0]},label:{show:true,position:'right',distance:4,color:'#dce2f1',fontSize:compact?10:12,formatter:label(v)}}
     })})
  })
  chart.setOption({animation:false,grid:grids,xAxis,yAxis,series:bars,graphic:graphics,
   tooltip:{trigger:'item',renderMode:'richText',confine:true,backgroundColor:'#10141f',borderColor:'#404760',textStyle:{fontSize:12,color:'#fff'},formatter:(p:any)=>detail(p.dataIndex).split(' · ').join('\n')}},true)
  chart.off('click')
  chart.on('click',p=>{info.textContent=detail(p.dataIndex);info.hidden=false})
 }
 function click(event:Event){
  const button=(event.target as Element).closest('button')
  if(!button||!buttons.includes(button))return
  if(button.hasAttribute('data-reset')){
   for(const b of buttons)if(!b.disabled&&b!==button)b.setAttribute('aria-pressed','true')
  }else button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'))
  draw()
 }
 panel.addEventListener('click',click)
 const ro=new ResizeObserver(draw)
 ro.observe(node.parentElement!)
 const changes=new MutationObserver(draw)
 changes.observe(panel.querySelector('tbody')!,{attributes:true,attributeFilter:['data-cases','data-speed','data-busy','data-memory'],subtree:true,childList:true})
 draw()
 return ()=>{ro.disconnect();changes.disconnect();panel.removeEventListener('click',click);chart.dispose()}
}
let current:HTMLElement|null=null,dispose:(()=>void)|undefined
function sync(){
 const next=document.querySelector<HTMLElement>('.chartPanel')
 if(current===next)return
 dispose?.()
 current=next
 dispose=next?mount(next):undefined
}
const watcher=new MutationObserver(sync)
watcher.observe(document.body,{childList:true,subtree:true})
sync()
if(import.meta.hot)import.meta.hot.dispose(()=>{watcher.disconnect();dispose?.()})
