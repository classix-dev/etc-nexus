import {test,expect} from 'bun:test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {privateTerms,containsPrivateText} from './privacy'

test('export checks require a private list and never reflect matches',()=>{
 const save=process.env.NEXUS_PRIVATE_TERMS
 const tmp=mkdtempSync(join(tmpdir(),'privacy-'))
 try{
  delete process.env.NEXUS_PRIVATE_TERMS
  expect(()=>privateTerms()).toThrow()
  process.env.NEXUS_PRIVATE_TERMS=join(import.meta.dir,'package.json')
  expect(()=>privateTerms()).toThrow('outside the checkout')
  const file=join(tmp,'local.txt')
  process.env.NEXUS_PRIVATE_TERMS=file
  writeFileSync(file,'  \n')
  expect(()=>privateTerms()).toThrow('empty')
  writeFileSync(file,'  TestNode.invalid\nprivate-zone.invalid\nTESTNODE.invalid\n')
  const terms=privateTerms()
  expect(terms.length).toBe(2)
  for(const sample of ['TestNODE.INVALID','private-zone.invalid','/api/status',crypto.randomUUID()]){
   expect(containsPrivateText(sample,terms)).toBe(true)
  }
  expect(containsPrivateText('A reviewed WASP result',terms)).toBe(false)
 }finally{
  if(save===undefined)delete process.env.NEXUS_PRIVATE_TERMS
  else process.env.NEXUS_PRIVATE_TERMS=save
  rmSync(tmp,{recursive:true,force:true})
 }
})
