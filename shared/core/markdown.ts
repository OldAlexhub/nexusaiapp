// Render data as React nodes, never HTML. This shared subset supports assistant prose,
// fenced code, headings, lists, quotations and pipe tables without executing markup.
export type MarkdownBlock={kind:'text'|'heading'|'quote'|'list'|'code'|'table';text:string;level?:number;language?:string;rows?:string[][]};
export function markdownBlocks(value:string):MarkdownBlock[]{
 const lines=value.replace(/\r\n/g,'\n').split('\n'),out:MarkdownBlock[]=[];
 const cells=(s:string)=>s.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
 for(let i=0;i<lines.length;){const line=lines[i];if(!line.trim()){i++;continue;}
  const fence=/^\s*```([\w+-]*)/.exec(line);if(fence){const code:string[]=[];i++;while(i<lines.length&&!/^\s*```/.test(lines[i]))code.push(lines[i++]);if(i<lines.length)i++;out.push({kind:'code',text:code.join('\n'),language:fence[1]});continue;}
  const heading=/^(#{1,6})\s+(.+)$/.exec(line);if(heading){out.push({kind:'heading',level:heading[1].length,text:heading[2]});i++;continue;}
  if(i+1<lines.length&&line.includes('|')&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])){const rows=[cells(line)];i+=2;while(i<lines.length&&lines[i].includes('|')&&lines[i].trim())rows.push(cells(lines[i++]));out.push({kind:'table',text:'',rows});continue;}
  const list=/^\s*(?:[-*+] |\d+[.)] )(.+)$/.exec(line);if(list){out.push({kind:'list',text:line.trim().replace(/^[-*+] /,'• ')});i++;continue;}
  if(/^>\s?/.test(line)){out.push({kind:'quote',text:line.replace(/^>\s?/,'')});i++;continue;}
  const paragraph=[line];i++;while(i<lines.length&&lines[i].trim()&&!/^(?:#{1,6}\s|\s*```|>\s?|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i])&&!(i+1<lines.length&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])))paragraph.push(lines[i++]);out.push({kind:'text',text:paragraph.join('\n')});
 }return out;
}
export function inlineMarkdown(text:string){
 return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g).filter(Boolean).map(text=>{
  if(text.startsWith('**')&&text.endsWith('**'))return {kind:'bold',text:text.slice(2,-2)};
  if(text.startsWith('`')&&text.endsWith('`'))return {kind:'code',text:text.slice(1,-1)};
  const link=/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(text);if(link)return {kind:'link',text:link[1],url:link[2]};
  return {kind:'text',text};
 });
}
