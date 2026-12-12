const storageKey='study-companion-trial-6-collection-v1';

export function createPageCollection({sources, currentPage}) {
  if(sources.length!==6) return null;
  function make(tag,text){
    const node=document.createElement(tag);
    if(text) node.textContent=text;
    return node;
  }
  const section=make('section');
  section.id='localPageCollection';
  const heading=make('h3','本地收藏页');
  const save=make('button','收藏当前页');
  const list=make('ul');
  const status=make('p');
  status.setAttribute('role','status');
  save.type='button';
  section.append(heading,save,status,list);

  const dialog=make('dialog');
  dialog.id='pageCollectionPreview';
  dialog.setAttribute('aria-label','收藏页预览');
  const title=make('h2');
  const close=make('button','关闭收藏预览');
  close.type='button';
  const content=make('div');
  dialog.append(title,close,content);
  document.body.append(dialog);
  let opener;

  function display(page,trigger){
    const image=make('img');
    title.textContent='收藏页 · 第 '+page+' 页';
    image.alt='《地球 Online》试读第 '+page+' 页';
    image.addEventListener('error',()=>{
      if(content.contains(image)) content.textContent='暂时无法打开这一页。';
    },{once:true});
    image.src=sources[page-1];
    content.replaceChildren(image);
    opener=trigger;
    dialog.showModal();
    close.focus();
  }
  close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    content.replaceChildren();
    if(opener?.isConnected) opener.focus({preventScroll:true});
    opener=null;
  });
  // The underlying reader must not turn pages, zoom, or close while the preview owns input.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('wheel',event=>event.stopPropagation());

  function load(){
    const raw=localStorage.getItem(storageKey);
    if(!raw || raw.length>100) return [];
    try{
      const saved=JSON.parse(raw);
      return Array.isArray(saved) ? [...new Set(saved.filter(page=>Number.isInteger(page) && page>=1 && page<=6))].sort((a,b)=>a-b) : [];
    }catch{return [];}
  }
  function refresh(){
    try{
      const pages=load();
      const current=currentPage();
      save.disabled=!Number.isInteger(current) || current<1 || current>6 || pages.includes(current);
      save.textContent=pages.includes(current)?'已收藏第 '+current+' 页':'收藏当前页';
      list.replaceChildren(...pages.map(page=>{
        const row=make('li');
        const open=make('button','查看收藏第 '+page+' 页');
        const remove=make('button','移除');
        open.type=remove.type='button';
        remove.setAttribute('aria-label','移除收藏第 '+page+' 页');
        open.onclick=()=>display(page,open);
        remove.onclick=()=>mutate(page,false);
        row.append(open,remove);
        return row;
      }));
    }catch{
      save.disabled=true;
      list.replaceChildren();
      status.textContent='浏览器存储暂不可用。';
    }
  }
  function mutate(page,add){
    try{
      const existing=load();
      const next=add?[...new Set([...existing,page])]:existing.filter(value=>value!==page);
      localStorage.setItem(storageKey,JSON.stringify(next));
      status.textContent=add?'已收藏第 '+page+' 页。':'已移除第 '+page+' 页。';
      refresh();
      if(!add) (save.disabled?heading:save).focus({preventScroll:true});
    }catch{status.textContent='暂时无法保存收藏。';}
  }
  heading.tabIndex=-1;
  save.onclick=()=>{
    const page=currentPage();
    if(Number.isInteger(page) && page>=1 && page<=6)mutate(page,true);
  };
  return {section,refresh,get previewOpen(){return dialog.open;}};
}
