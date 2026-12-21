import {isAbsolute,resolve,sep} from 'node:path'
import {existsSync,realpathSync} from 'node:fs'

const checkout=realpathSync(resolve(import.meta.dir,'..'))

// These paths are read only by server-side code. A snapshot can be a new file.
export function externalPath(key:'NEXUS_DATA'|'NEXUS_INFRA'|'NEXUS_TELEMETRY'|'NEXUS_PRIVATE_TERMS'){
 const value=process.env[key]
 if(!value||!isAbsolute(value))throw Error('Supply an absolute path for '+key)
 const path=resolve(value)
 const real=existsSync(path)?realpathSync(path):resolve(realpathSync(resolve(path,'..')),path.slice(path.lastIndexOf(sep)+1))
 if(real===checkout||real.startsWith(checkout+sep))throw Error('Keep '+key+' outside the checkout')
 return path
}
