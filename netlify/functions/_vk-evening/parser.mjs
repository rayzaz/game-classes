// SIRA V4.8: pure read-only parser. No storage, network, or bank operations.
const tags=['Black_Clover','BlackContinent','Evening_post'];
export function isEveningReport(text){
  if(typeof text!=='string') return false;
  return tags.every(t=>new RegExp(`(?:^|[^\\p{L}\\p{N}_])#${t}(?![\\p{L}\\p{N}_])`,'iu').test(text));
}
const heading=/^([0-9]+(?:[ \u00a0\u202f][0-9]{3})*)\s*(?:зв[её]зд(?:а|ы|очек)?|⭐(?:\uFE0F)?)\s+за\s+(.+?)\s+получа(?:ют|ет)\s*[:：]?\s*$/iu;
const mention=/^\[id([1-9][0-9]*)\|([^\]\r\n]+)\]$/u;
const markdownMention=/^\[([^\]\r\n]+)\]\(https?:\/\/(?:m\.)?vk\.(?:ru|com)\/id([1-9][0-9]*)\/?(?:[?#][^\s)]*)?\)$/iu;
function readMention(line){
  const native=line.match(mention);if(native)return {id:native[1],name:native[2]};
  const md=line.match(markdownMention);if(md)return {id:md[2],name:md[1]};
  return null;
}
const footer=/(?:^|[^\p{L}\p{N}_])#(?:Black_Clover|BlackContinent|Evening_post)(?![\p{L}\p{N}_])/iu;
export function parseEveningReport(text){
  const result={eligible:isEveningReport(text),status:'not_report',awards:[],unresolved:[],total:0};
  if(!result.eligible)return result;
  const byId=new Map();let section=null;let seenHeading=false;let stopped=false;
  for(const [index,raw] of text.replace(/\r\n?/g,'\n').split('\n').entries()){
    const line=raw.trim().replace(/\\$/u,'').trim(); if(!line)continue;
    if(footer.test(line)){if(section&&!section.seen.size)result.unresolved.push({line:section.line,text:section.reason,reason:'empty_section'});stopped=true;section=null;continue;}
    if(stopped){result.unresolved.push({line:index+1,text:line,reason:'after_footer'});continue;}
    const h=line.match(heading);
    if(h){if(section&&!section.seen.size)result.unresolved.push({line:section.line,text:section.reason,reason:'empty_section'});seenHeading=true; const amount=Number(h[1].replace(/\s/g,''));section=null;
      if(!Number.isSafeInteger(amount)||amount<=0){result.unresolved.push({line:index+1,text:line,reason:'invalid_amount'});continue;}
      section={amount,reason:h[2].trim(),seen:new Set(),line:index+1};continue;}
    if(!seenHeading){
      // Only accept the known introduction as non-reward text.
      if(!/^Давайте посчитаем ваши зв[её]зды/i.test(line)&&!/^день\s*:\s*$/iu.test(line))result.unresolved.push({line:index+1,text:line,reason:'unrecognized_intro'});
      continue;
    }
    const m=readMention(line.replace(/^[•●–—-]\s*/u,''));
    if(!section||!m){result.unresolved.push({line:index+1,text:line,reason:'unrecognized_reward_line'});continue;}
    const id=m.id;if(section.seen.has(id)){result.unresolved.push({line:index+1,text:line,reason:'duplicate_in_section'});continue;}
    section.seen.add(id);
    const a=byId.get(id)||{vkId:id,name:m.name,amount:0,parts:[]};
    if(!Number.isSafeInteger(a.amount+section.amount)||!Number.isSafeInteger(result.total+section.amount)){result.unresolved.push({line:index+1,text:line,reason:'amount_overflow'});continue;}
    a.amount+=section.amount;a.parts.push({reason:section.reason,amount:section.amount,line:index+1});byId.set(id,a);result.total+=section.amount;
  }
  if(section&&!section.seen.size)result.unresolved.push({line:section.line,text:section.reason,reason:'empty_section'});
  result.awards=[...byId.values()];
  result.status=!seenHeading||!result.awards.length||result.unresolved.length?'review_required':'parsed';
  return result;
}
