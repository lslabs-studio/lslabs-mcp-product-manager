import { join } from 'node:path';
import { put,read } from '../shared.mjs';

// Copies the standalone stdio server. The copied files import nothing outside their own folder.
export async function writeServer(dir,design) {
  for(const name of ['server','engine','http','quote']) {
    await put(join(dir,name+'.mjs'),await read(new URL('./runtime/'+name+'.mjs',import.meta.url)));
  }
  await put(join(dir,'design.json'),design);
}
