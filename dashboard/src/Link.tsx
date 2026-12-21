import React from 'react'

// Static pages use ordinary links. The live app supplies TanStack navigation.
export const Navigation=React.createContext<React.ElementType>('a')
export function Link({to,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement>&{to:string}){
 const Component=React.useContext(Navigation)
 return Component==='a'?<a href={to} {...props}/>:<Component to={to.split("#")[0]} hash={to.split("#")[1]} {...props}/>
}
