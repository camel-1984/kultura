import { randomInt, createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import {root as studyRoot,staged} from './personal.mjs'
import {render,extract,assemble} from './writer.mjs'

const real = process.argv[2] === '--real'
const root = real ? resolve(studyRoot) : resolve('test-results/analytics')
const output = join(root,'comparison')
const files = process.argv.slice(real ? 3 : 2)
assert(files.length>0 && files.length<=26 && !existsSync(output))
if(real){
  assert.equal(files.length,2)
  assert(files.every(f=>resolve(f).startsWith(root+sep)))
  const reports=files.map(file=>JSON.parse(readFileSync(file,'utf8')))
  assert(reports[0].sharedHash && reports[0].sharedHash===reports[1].sharedHash)
  assert(reports.every(r=>r.calls[0].prompt+r.calls[0].output<r.config.ctx))
  if(staged){
    const evidence=JSON.parse(readFileSync(join(root,'evidence.json'),'utf8'))
    for(const r of reports){
      assert.equal(r.sharedHash,evidence.sharedHash)
      const parts={}
      for(const [name,source] of Object.entries(r.sources)){
        assert(/^(draft3|section[0-2])$/.test(source))
        const raw=JSON.parse(readFileSync(join(root,r.config.model.split(':')[0]+'-'+source+'.json'),'utf8'))
        assert.equal(raw.config.model,r.config.model)
        assert.equal(raw.sharedHash,r.sharedHash)
        assert.equal(raw.calls[0].reason,'stop')
        parts[name]=extract(raw.text)[name]
      }
      assert.equal(render(assemble(parts),evidence.facts),r.text)
    }
  }
}
const articles = files.map(file=>{
  const path = resolve(file)
  assert(path.startsWith(root+sep))
  const result = JSON.parse(readFileSync(path,'utf8'))
  assert(!result.error && result.calls.at(-1).reason==='stop')
  assert(!/ollama|gemma|qwen|gpt[- ]?oss|<think>|<\|channel\|>/i.test(result.text))
  const formatted = result.text.replace(/^#{1,6} +/, '# ').replace(/^\*\*([^\n]+?)\*\*(?=\n)/, '# $1')
  const html = renderToStaticMarkup(createElement(Markdown,{
    skipHtml:true,disallowedElements:['img','a'],unwrapDisallowed:true,
  },formatted))
  return {path,model:result.config.model,text:result.text,html}
})
assert.equal(new Set(articles.map(a=>a.model)).size,articles.length)
for (let i=articles.length-1;i>0;i--) {
  const j = randomInt(i+1)
  ;[articles[i],articles[j]] = [articles[j],articles[i]]
}
const css = `
:root{color-scheme:light dark;--bg:#f7f6ef;--ink:#18232d;--title:#234576;--rule:#c9c8bc;--accent:#962e32}
@media(prefers-color-scheme:dark){:root{--bg:#101217;--ink:#e7ebf2;--title:#adcaff;--rule:#394253;--accent:#ff9999}}
*{box-sizing:border-box}body{margin:0 auto;padding:0 6vw 80px;max-width:calc(725px + 12vw);background:var(--bg);color:var(--ink);font:18px/1.66 -apple-system,BlinkMacSystemFont,Arial,sans-serif;overflow-wrap:anywhere}
header{padding:35px 0 18px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--rule);font-size:16px;color:var(--title)}
header b{font-size:23px;letter-spacing:-.04em}header i{color:var(--accent)}
nav{display:flex;gap:10px;flex-wrap:wrap}a{color:var(--title);padding:6px 12px;text-decoration:none;border:1px solid var(--rule);border-radius:7px}a:hover,a:focus-visible{background:var(--title);color:var(--bg)}
article{padding-top:44px}article+article{border-top:1px solid var(--rule);margin-top:55px}article>div{font:600 14px/1.5 -apple-system,BlinkMacSystemFont,Arial,sans-serif;color:var(--accent);margin-bottom:25px}
h1,h2,h3,h4{line-height:1.17;text-wrap:balance;letter-spacing:-.025em;color:var(--title);margin:1.45em 0 .65em}h1{font-size:clamp(29px,5vw,39px);margin-top:0}h2{font-size:26px}h3{font-size:22px}
p{margin:0 0 1em}blockquote{margin:24px 0;padding-left:20px;border-left:3px solid var(--accent)}hr{border:0;border-top:1px solid var(--rule);margin:28px 0}pre{white-space:pre-wrap}
article h2+p{color:var(--title);background:color-mix(in srgb,var(--title) 6%,transparent);padding:12px 16px;border-left:3px solid var(--title);font-variant-numeric:tabular-nums;font-size:16px}article h2+p+p{margin-top:14px}
@media print{body{background:white;color:black;font-size:11pt;padding:0}article+article{break-before:page}header,nav{display:none}h1,h2,h3{break-after:avoid}p{orphans:3;widows:3}}
`
const key = {}
let nav = '',body = ''
mkdirSync(output,{mode:0o700})
for (const [index,article] of articles.entries()) {
  const label = String.fromCharCode(65+index)
  const title = 'Исследование '+label
  const hash = createHash('sha256').update(article.text).digest('hex')
  key[label] = {model:article.model,path:article.path,hash}
  writeFileSync(join(output,title+'.md'),article.text,{flag:'wx'})
  nav+='<a href="#'+label+'">'+label+'</a>'
  body+='<article id="'+label+'"><div>'+title+' · '+(real ? '13 ноября - 20 декабря 2026' : '1 сентября - 10 декабря 2026')+'</div>'+article.html+'</article>'
}
writeFileSync(join(root,'blind-key.json'),JSON.stringify(key,null,2),{flag:'wx',mode:0o600})
writeFileSync(join(output,'index.html'),'<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Культура · Исследования</title><style>'+css+'</style></head><body><header><b>Культура<i>.</i></b><span>'+(staged?'Расчёты выделены фоном. Ниже — выводы модели.':real ? 'Личный дневник' : 'Синтетический дневник')+'</span><nav>'+nav+'</nav></header><main>'+body+'</main></body></html>',{flag:'wx'})
