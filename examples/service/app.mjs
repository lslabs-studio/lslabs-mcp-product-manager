// A local application, independent of MCP. A changing revision makes each lookup observable.
import {createServer} from 'node:http';

const products=[
  {sku:'tea',name:'Oolong tea',price:180},
  {sku:'cup',name:'Ceramic cup',price:320}
];
let revision=0;
const app=createServer((request,response)=>{
  const reply=(code,value)=>{
    response.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});
    response.end(JSON.stringify(value));
  };
  if(request.method!=='GET') return reply(405,{error:'Only GET is supported.'});
  const {pathname,searchParams}=new URL(request.url,'http://127.0.0.1');
  if(pathname==='/v1/products') {
    const limit=Number(searchParams.get('limit')??10);
    if(!Number.isInteger(limit)||limit<1||limit>10) return reply(400,{error:'Invalid limit.'});
    revision++;
    return reply(200,products.slice(0,limit).map(product=>({...product,revision})));
  }
  const product=products.find(item=>pathname==='/v1/products/'+item.sku);
  if(!product) return reply(404,{error:'Product not found.'});
  reply(200,{...product,revision:++revision});
});
app.listen(Number(process.argv[2]??43120),'127.0.0.1',()=>{
  console.log('http://127.0.0.1:'+app.address().port+'/v1');
});
