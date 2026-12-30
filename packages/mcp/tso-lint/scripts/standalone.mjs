// Inline this repository's audited, local assets. No runtime loader, CDN or build dependencies.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

function asset(root,name) {
  if (!/^(?:index\.html|(?:engine|ui)\/[\w.-]+\.(?:js|css|svg))$/.test(name)) {
    throw new Error('Expected a local script, style sheet or icon.');
  }
  const text=readFileSync(new URL(name,root),'utf8').replace(/\r\n?/g,'\n');
  if (/<\/(?:script|style)\b/i.test(text) && name!=='index.html') throw new Error('Cannot inline '+name);
  return text;
}
function hash(content) {
  return "'sha256-"+createHash('sha256').update(content).digest('base64')+"'";
}
export function standalone(payload,root=new URL('../',import.meta.url)) {
  const read=name=>asset(root,name);
  const icon='data:image/svg+xml;base64,'+Buffer.from(read('ui/mark.svg')).toString('base64');
  const scripts=[];
  const styles=[];
  const body=payload ? '<body data-replay="'+encodeURIComponent(JSON.stringify(payload))+'">' : '<body>';
  const source=read('index.html').replace('<body>',()=>body).replaceAll('ui/mark.svg',icon)
    .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,path)=>{
      const css=read(path);
      styles.push(hash(css));
      return '<style>'+css+'</style>';
    })
    .replace(/<script (?:defer )?src="([^"]+)"(?: defer)?><\/script>/g,(_,path)=>{
      scripts.push(read(path));
      return '';
    });
  const policy="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; "+
    "img-src data: blob:; style-src "+styles.join(' ')+'; script-src '+scripts.map(hash).join(' ');
  const meta=/<meta http-equiv="Content-Security-Policy" content="[^"]+">/i;
  if(!styles.length || !scripts.length || !meta.test(source) || /<script\b|(?:src|href)="(?:engine|ui)\//i.test(source)) {
    throw new Error('Unsupported HTML structure. Keep the single-file build in sync with index.html.');
  }
  return source.replace(meta,'<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
    .replace('</body>',()=>scripts.map(js=>'<script>'+js+'</script>').join('\n')+'\n</body>');
}
