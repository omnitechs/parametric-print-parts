import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { getPartBuilderTemplate, listPartBuilderTemplates, buildPartBuilderSnapshot } from './registry';
import { defaultPartBuilderConfiguration } from './configuration';
import { compileOpenScad } from './openscad';
import type {PartBuilderGeneratorId} from './contracts';
const [id, file]=process.argv.slice(2);
if(!id) console.log(listPartBuilderTemplates().map(t=>t.id).join('\n'));
else {
 const template=getPartBuilderTemplate(id as PartBuilderGeneratorId);
 const defaults=defaultPartBuilderConfiguration(template);
 if(file==='--defaults') console.log(JSON.stringify(defaults,null,2));
 else {
  const values=file?JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')):{};
  const snapshot=buildPartBuilderSnapshot({generatorId:template.id,configuration:{...defaults,...values},context:{title:id},createdAt:new Date().toISOString()});
  const source=compileOpenScad(snapshot.recipe);
  mkdirSync('out',{recursive:true});
  writeFileSync('out/'+id+'.scad',source);
  writeFileSync('out/'+id+'.json',JSON.stringify(snapshot.recipe,null,2));
  console.log('Generated out/'+id+'.scad and matching recipe');
 }
}
