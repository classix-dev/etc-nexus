import React from "react"

export const emerald = "#53e690"
export const sage = "#82b69a"

export function Wordmark({color=emerald}){
 return <span className="wordmark"><span style={{color}}>ETC</span>Nexus</span>
}

// The right three checks trace half of the transparent diamond.
// A half-turn completes the other side and reverses the colors.
const checks = [
 "M32 18 33.5 10 40 9 40 18 54 9 58 15 44 25 38.6 28.2Z",
 "M38.6 28.2 44 25 52 22 56 27 48 31.5 63 40 60 46 44 39 38.6 35.8 41 32Z",
 "M38.6 35.8 44 39 51 44 48 50 40 45.5 40 63 34 63 32 46Z",
]

export default function Junction({size=32,color=emerald}){
 return <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 64 64" color={color} fill="currentColor">
   {[0,180].map(angle=><g key={angle} transform={`rotate(${angle} 32 32)`}>
     {checks.map((d,i)=><path key={d} d={d} fill={color===emerald && i%2===angle/180?sage:color}/>)}
   </g>)}
 </svg>
}
