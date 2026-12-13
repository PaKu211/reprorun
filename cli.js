// A read-only bridge for the stdio MCP server and CI.
const fs=require('node:fs')
const crypto=require('node:crypto')
const R=require('./dist/engine')
function load(source){
 if(source==='live')return require('./dist/replay')()
 if(['baseline','missing','conflict'].includes(source))return R.sample(source)
 if(source==='files'){
   const path=require('node:path'),dir=process.env.REPRORUN_DIR||path.join(__dirname,'examples')
   function read(name){
     const file=path.join(dir,name)
     if(fs.statSync(file).size>1048576)throw Error('File too large')
     return fs.readFileSync(file,'utf8')
   }
   return {manifest:JSON.parse(read('manifest.json')),summary:R.csv(read('summary.csv')),events:R.csv(read('events.csv'),true)}
 }
 throw Error('Expected files, baseline, missing, conflict or live')
}
function invoke({source='files',name,args={},expected}){
 const input=load(source)
 const digest=crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex')
 if(expected&&digest!==expected)throw Error('Inputs changed. Restart the audit.')
 const result=name?R.tool(name,input,args):R.run(input)
 return {source,digest,result}
}
if(require.main===module){
 try{
  const request=process.argv[2]==='--stdio'?JSON.parse(fs.readFileSync(0,'utf8')):{source:process.argv[2]}
  console.log(JSON.stringify(invoke(request),null,2))
 }catch(err){console.error(err.message); process.exitCode=1}
}
module.exports=invoke
