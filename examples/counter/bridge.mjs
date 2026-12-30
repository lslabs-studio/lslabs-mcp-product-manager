import {readFileSync} from 'node:fs';
import {cartonsFor} from './app.mjs';

const request=JSON.parse(readFileSync(0,'utf8'));
if(request.name!=='plan_cartons') throw new Error('Unsupported task');
const {units,packSize}=request.arguments;
console.log(JSON.stringify(cartonsFor(units,packSize)));
