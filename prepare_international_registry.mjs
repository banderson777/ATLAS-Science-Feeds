import fs from 'node:fs';
import {validateInternationalSnapshot,internationalHealthRows} from './public/international-uap.mjs';
const data=JSON.parse(fs.readFileSync('public/international-uap.json','utf8'));
if(!validateInternationalSnapshot(data))throw Error('International snapshot rejected; registry preserved');
const rows=JSON.parse(fs.readFileSync('public/source-registry-seed.json','utf8')).filter(r=>r.file!=='international-uap.json');
rows.push(...internationalHealthRows(data));
fs.writeFileSync('public/source-registry-seed.json',JSON.stringify(rows,null,2)+'\n');
console.log('Prepared three international source-health entries');
