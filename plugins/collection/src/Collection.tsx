import { useEffect, useRef, useState } from 'react';
import { Button, Tab, TabList, TabPanel, Tabs } from 'react-aria-components';
import { add, categories, groups, platforms, setStatus, statuses, without } from './model.ts';
import type { Kind, Library, Status } from './model.ts';
import { EntryMenu } from './EntryMenu.tsx';
import type { Target } from './EntryMenu.tsx';
import type { CollectionStore } from './storage.ts';

const kinds = Object.keys(categories) as Kind[];
function focusEntry(id: string, reveal = false) {
  requestAnimationFrame(() => {
    const b = document.querySelector<HTMLButtonElement>(`[data-entry="${CSS.escape(id)}"]`);
    if (b) { b.focus({ preventScroll: true }); if (reveal) b.scrollIntoView({ block: 'nearest' }); }
    else document.querySelector<HTMLElement>('.query, #add')?.focus({ preventScroll: true });
  });
}
const failure = (e: unknown) => e instanceof Error ? e.message : '写入失败，请重试。';

export function Collection({ store }: { store: CollectionStore }) {
  const [kind, setKind] = useState<Kind>('books'), [mode, setMode] = useState<'browse'|'add'|'search'>('browse');
  const [name,setName]=useState(''), [platform,setPlatform]=useState(''), [query,setQuery]=useState('');
  const [target,setTarget]=useState<Target|null>(null), [saving,setSaving]=useState(false), [error,setError]=useState('');
  const [notice,setNotice]=useState<{text:string; undo:boolean; id:string}|null>(null);
  const entryField=useRef<HTMLInputElement>(null), searchField=useRef<HTMLInputElement>(null), scroller=useRef<HTMLDivElement>(null);
  const c=categories[kind], list=groups(store.value,kind,query);
  useEffect(()=>{if(mode==='add'){scroller.current?.scrollTo(0,0);entryField.current?.focus()}else if(mode==='search')searchField.current?.focus()},[mode]);
  useEffect(()=>{if(!notice||saving||error)return;const t=setTimeout(()=>setNotice(null),6500);return ()=>clearTimeout(t)},[notice,saving,error]);
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.isComposing||e.keyCode===229)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&!saving){e.preventDefault();setTarget(null);setMode('search');searchField.current?.select()}
    }
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[saving]);
  function reset(){setMode('browse');setName('');setPlatform('');setQuery('');setTarget(null);setError('')}
  function cancel(){const from=mode;reset();requestAnimationFrame(()=>document.getElementById(from==='search'?'find':'add')?.focus())}
  function addMode(){reset();setNotice(null);setMode('add')}
  async function commit(edit:(d:Library)=>Library, message:string, id:string, after:()=>void){
    if(saving)return;setSaving(true);setError('');
    try {const changed=await store.change(edit);if(changed)setNotice({text:message,undo:true,id});after()}
    catch(e){setError(failure(e))}finally{setSaving(false)}
  }
  function collect(){
    if(!name.trim()||saving)return;
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
    void commit(d=>add(d,id,kind,name,platform||null),'已收录',id,()=>{reset();focusEntry(id,true)});
  }
  function change(s:Status, year?:string){
    if(!target)return;const {entry}=target, now=new Date().getFullYear();
    const text=s==='done'&&entry.kind!=='games'?`已归入 ${year===undefined?entry.year??now:Number(year.normalize('NFKC').trim())} 年`:`已标为${c.states[statuses.indexOf(s)]}`;
    void commit(d=>setStatus(d,entry.id,s,now,year),text,entry.id,()=>{setTarget(null);focusEntry(entry.id,true)});
  }
  async function undo(){if(!notice||saving)return;const {id}=notice;setError('');setSaving(true);
    try{if(await store.undo()){setNotice({text:'已撤销',undo:false,id});focusEntry(id,true)}}catch(e){setError(failure(e))}finally{setSaving(false)}}
  return <><Tabs className="library" selectedKey={kind} onSelectionChange={k=>{if(k!==kind){reset();setNotice(null);setKind(k as Kind);scroller.current?.scrollTo(0,0)}}}>
    <header className="tools" data-search={mode==='search'}><h1 className="sr">收藏</h1>
      <TabList className="kinds" aria-label="收藏类别">{kinds.map(k=><Tab key={k} id={k} className="kind">{categories[k].label}</Tab>)}</TabList>
      <div className="actions">{mode==='search'?<><input className="query" ref={searchField} aria-label={'搜索'+c.label} placeholder={'搜索'+c.label} value={query} onChange={e=>{setQuery(e.target.value);scroller.current?.scrollTo(0,0)}} onKeyDown={e=>{if(e.key==='Escape'&&!e.nativeEvent.isComposing)cancel()}}/><Button className="quiet" onPress={cancel}>取消</Button></>:<>
        <Button id="find" className="icon" aria-label="搜索当前分类" onPress={()=>{reset();setMode('search')}}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></Button>
        <Button id="add" className="action" aria-expanded={mode==='add'} isDisabled={saving} onPress={mode==='add'?cancel:addMode}>{mode==='add'?'取消':<><span aria-hidden="true">＋</span> 收录</>}</Button></>}</div>
    </header>
    {error&&!target&&<div className="write-error" role="alert">未保存：{error}</div>}
    <div className="scroll" ref={scroller}><TabPanel id={kind} className="page" aria-busy={saving}>
      {mode==='add'&&<div role="group" aria-label="收录作品" className="quick"><input ref={entryField} aria-label={c.field} placeholder={c.field} maxLength={160} value={name} readOnly={saving} onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;if(e.key==='Enter'){e.preventDefault();collect()}else if(e.key==='Escape')cancel()}}/>
        {kind==='games'&&<select aria-label="平台（选填）" value={platform} disabled={saving} onChange={e=>setPlatform(e.target.value)}><option value="">平台（选填）</option>{platforms.map(p=><option key={p}>{p}</option>)}</select>}<Button className="action" isDisabled={saving||!name.trim()} onPress={collect}>收录</Button></div>}
      {list.map(group=><section className="group" key={group.key} aria-label={group.title}><header><h2>{group.title}</h2><span className="count">{group.items.length} {c.unit}</span></header><ul>{group.items.map(e=><li key={e.id}>
        <button type="button" className="item" data-entry={e.id} aria-haspopup="menu" aria-expanded={target?.entry.id===e.id} onClick={ev=>{setError('');setTarget({entry:e,anchor:ev.currentTarget})}}><span className="name">{e.title}</span><span className="state">{c.states[statuses.indexOf(e.status)]}</span></button>
      </li>)}</ul></section>)}
      {!list.length && mode!=='add'&&<div className="empty"><h2>{query.trim()?'没有找到作品':'还没有收录作品'}</h2><Button className="quiet" onPress={query.trim()?cancel:addMode}>{query.trim()?'清除搜索':'收录作品'}</Button></div>}
    </TabPanel></div>
  </Tabs>
    {target&&<EntryMenu key={target.entry.id} target={target} saving={saving} writeError={error} close={()=>{setTarget(null);target.anchor.focus({preventScroll:true})}} change={change} remove={()=>{const id=target.entry.id;void commit(d=>without(d,id),'已移出收藏',id,()=>{setTarget(null);focusEntry(id)})}}/>}
    {notice&&<div className="feedback" role="status"><span>{notice.text}</span>{notice.undo&&<Button isDisabled={saving} onPress={undo}>撤销</Button>}</div>}
  </>;
}
