import React from 'react'

// Faceted wasp viewed from above, on a fine technical grid.
export default function Wasp(){
return <svg className="wasp" aria-hidden="true" viewBox="0 0 420 194">
<defs>
 <linearGradient id="wing" x1="0" x2="1" y1="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".32"/><stop offset="1" stopColor="var(--accent)" stopOpacity=".88"/></linearGradient>
 <linearGradient id="body" x1="0" y1="0" x2=".9" y2=".7"><stop stopColor="var(--accent)"/><stop offset=".5" stopColor="var(--accent)"/><stop offset="1" stopColor="var(--accent)" stopOpacity=".62"/></linearGradient>
 <pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill="var(--sage)" opacity=".25"/></pattern>
 <g id="half">
  <path d="M-6-34L-14-51 -31-59 -37-57M-10-22L-30-24 -40-41 -48-43M-11-7L-38-2 -53 22 -68 26M-8 3L-22 16 -30 53 -46 65" fill="none" stroke="var(--accent)" strokeWidth="1.5"/>
  <g stroke="var(--accent)" strokeWidth="1" strokeLinejoin="round">
    <path d="M-9-17L-56-51 -102-57 -115-44 -102-20 -68-9 -15-6Z" fill="url(#wing)"/>
    <path d="M-115-44L-60-37 -9-17 -68-9Z" fill="var(--accent)" opacity=".28"/>
    <path d="M-102-57L-60-37 -68-9M-102-20L-60-37 -56-51" fill="none" opacity=".66"/>
    <path d="M-15-3L-70-6 -87 7 -77 21 -58 19Z" fill="url(#wing)"/>
    <path d="M-87 7L-50 4 -77 21M-50 4L-70-6" fill="none" opacity=".55"/>
  </g>
 </g>
</defs>
<rect width="420" height="194" fill="url(#dots)"/>
<g transform="translate(222 98)" stroke="var(--sage)" fill="none" opacity=".32">
 <circle r="79" strokeDasharray="2 6"/><circle r="110"/><circle r="136" strokeDasharray="35 10 2 6"/>
 <path d="M-186 0H176M0-100V100M-155-89L155 89M-155 89L155-89" strokeDasharray="3 6"/>
 <path d="M-116 0h12m-6-6v12M104 0h12m-6-6v12"/>
 <circle r="3" cx="95" cy="-55" fill="var(--accent)"/><circle r="2" cx="-95" cy="55" fill="var(--accent)"/>
</g>
<g transform="translate(222 98) rotate(26) scale(.9)">
 <use href="#half"/><use href="#half" transform="scale(-1 1)"/>
 <path fill="#0c1713" stroke="var(--accent)" d="M0-44L-13-37 -11-26 -16-15 -10 2 0 13 10 2 16-15 11-26 13-37Z"/>
 <path fill="url(#body)" d="M0-44L-13-37 -9-30 0-27 9-30 13-37ZM0-24L-15-15 -9 2 0 8 9 2 15-15Z"/>
 <path fill="var(--accent)" opacity=".55" d="M0-24L0 8 9 2 15-15Z"/><path fill="var(--accent)" d="M-15-15L0-24 -7-7Z"/>
 <path fill="#0c1713" stroke="var(--accent)" d="M0 11L-11 20 -16 37 -11 55 0 73 11 55 16 37 11 20Z"/>
 <path fill="url(#body)" d="M0 11L-10 20 0 25 10 20ZM-12 25L0 31 12 25 15 35 0 41 -15 35ZM-14 42L0 48 14 42 11 52 0 58 -11 52ZM-6 61L0 65 6 61 0 78Z"/>
</g></svg>
}
