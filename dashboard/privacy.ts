import {readFileSync} from 'node:fs'
import {externalPath} from './paths'

// The words themselves are deployment data. Never include a matched value in an error.
export function privateTerms():string[]{
 const text=readFileSync(externalPath('NEXUS_PRIVATE_TERMS'),'utf8')
 const terms=text.split(/\r?\n/).map(t=>t.trim().toLowerCase()).filter(Boolean)
 if(!terms.length)throw Error('The private terms file is empty')
 return Array.from(new Set(terms))
}

const unsafe=/localhost|\/(?:home|users|root|workspace|workspaces|run\/user|var\/lib|api|nix\/store)\/|\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b|\b(?:gh[pousr]_|github_pat_)[a-z0-9_]{18,}|\b[A-Z]+_API_TOKEN\b|BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY/i
export function containsPrivateText(text:string,terms:string[]){
 if(unsafe.test(text))return true
 const folded=text.toLowerCase()
 return terms.some(term=>folded.includes(term))
}
