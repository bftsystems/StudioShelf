window.fc.export = window.fc.fflate + "\n;(" + function fileWorker(){
const {zipSync,strToU8}=self.fflate

const stl=(p,f)=>{
  const b=new ArrayBuffer(84+f.length/3*50),d=new DataView(b)
  new Uint8Array(b).set(strToU8('Formcast | millimeters | Z up'))
  d.setUint32(80,f.length/3,true)
  let k=84
  function num(v){d.setFloat32(k,v,true);k+=4}
  for(let i=0;i<f.length;i+=3){
    let a=f[i]*3,j=f[i+1]*3,c=f[i+2]*3
    let x=p[j]-p[a],y=p[j+1]-p[a+1],z=p[j+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    let nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,r=Math.hypot(nx,ny,nz)||1
    num(nx/r);num(ny/r);num(nz/r)
    for(let q of [a,j,c]){num(p[q]);num(p[q+1]);num(p[q+2])}
    k+=2
  }
  return new Blob([b],{type:'model/stl'})
}
function markup(p,f,xml){
  const chunks=[]
  let buf=xml?'<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>':'# Formcast, units mm, +Z up\no Formcast\n'
  const flush=()=>{chunks.push(strToU8(buf));buf=''}
  for(let i=0;i<p.length;i+=3){
    let a=p[i],b=p[i+1],c=p[i+2]
    buf+=xml?`<vertex x="${a}" y="${b}" z="${c}"/>`:`v ${a} ${b} ${c}\n`
    if(buf.length>262144)flush()
  }
  if(xml)buf+='</vertices><triangles>'
  for(let i=0;i<f.length;i+=3){
    let a=f[i],b=f[i+1],c=f[i+2]
    buf+=xml?`<triangle v1="${a}" v2="${b}" v3="${c}"/>`:`f ${a+1} ${b+1} ${c+1}\n`
    if(buf.length>262144)flush()
  }
  if(xml)buf+='</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'
  flush()
  if(!xml)return new Blob(chunks,{type:'model/obj'})
  let data=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0)),pos=0
  for(let c of chunks){data.set(c,pos);pos+=c.length}
  const pkg=zipSync({
    '[Content_Types].xml':strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels':strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model':data
  },{level:4})
  return new Blob([pkg],{type:'model/3mf'})
}
onmessage=({data:{pos,idx,dims,format}})=>{
  try{
    for(let i=0;i<pos.length;i++)pos[i]*=dims[i%3]
    postMessage({blob:format==='stl'?stl(pos,idx):markup(pos,idx,format==='3mf')})
  }catch(e){postMessage({error:e.message})}
}

}.toString() + ")()";
