import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import ReactDOM from "react-dom";
import {
  Plus, Trash2, CheckCircle2, AlertTriangle,
  ChevronDown, ChevronUp, ExternalLink,
  Calendar, DollarSign, X, Edit3, ShoppingBag, Pencil, Check,
  Cloud, CloudOff, Loader, MoreHorizontal, Copy, ArrowRight,
  Settings, AlertCircle,
} from "lucide-react";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const SOURCES = ["Amazon","eBay","Manual","Home Depot","Lowes","Walmart","Target","Other"];
const PRIORITIES = ["Need","Important","Want","Delay"] as const;
type Priority = typeof PRIORITIES[number];

const PRIORITY_COLOR: Record<Priority,string> = {
  Need:"#b91c1c", Important:"#c2410c", Want:"#1d4ed8", Delay:"#4b5563",
};
const PRIORITY_LABEL: Record<Priority,string> = {
  Need:"Need — high urgency", Important:"Important — medium urgency",
  Want:"Want — low urgency", Delay:"Delay — defer",
};

interface Category { id:string; group:string; name:string; budget:number; spent:number; }
interface WishItem  { id:string; title:string; cost:number; source:string; url:string; categoryId:string; month:string; priority:Priority; funded:boolean; notes:string; }
interface FormState { title:string; cost:string; source:string; url:string; categoryId:string; month:string; priority:Priority; notes:string; }
interface AppData   { income:number; categories:Category[]; wishlist:WishItem[]; }
type SaveStatus = "idle"|"saving"|"saved"|"error";

const DEFAULT_CATEGORIES: Category[] = [
  { id:"c1",  group:"Debt Payment",      name:"Mortgage & Rent",   budget:1508, spent:0 },
  { id:"c2",  group:"Debt Payment",      name:"Home maintenance",  budget:250,  spent:0 },
  { id:"c3",  group:"Debt Payment",      name:"Car loan",          budget:413,  spent:0 },
  { id:"c4",  group:"Debt Payment",      name:"Education",         budget:341,  spent:0 },
  { id:"c5",  group:"Debt Payment",      name:"Insurance",         budget:412,  spent:0 },
  { id:"c6",  group:"Fixed Expenses",    name:"Phone bill",        budget:65,   spent:0 },
  { id:"c7",  group:"Fixed Expenses",    name:"Electric bill",     budget:141,  spent:0 },
  { id:"c8",  group:"Fixed Expenses",    name:"Gas bill",          budget:66,   spent:0 },
  { id:"c9",  group:"Fixed Expenses",    name:"Internet",          budget:45,   spent:0 },
  { id:"c10", group:"Variable Expenses", name:"Gas",               budget:130,  spent:0 },
  { id:"c11", group:"Variable Expenses", name:"Groceries",         budget:500,  spent:0 },
  { id:"c12", group:"Variable Expenses", name:"Dining",            budget:350,  spent:0 },
  { id:"c13", group:"Variable Expenses", name:"Gym",               budget:45,   spent:0 },
  { id:"c14", group:"Variable Expenses", name:"Subscriptions",     budget:120,  spent:0 },
  { id:"c15", group:"Discretionary",     name:"Shopping",          budget:300,  spent:0 },
  { id:"c16", group:"Discretionary",     name:"eBay",              budget:200,  spent:0 },
  { id:"c17", group:"Discretionary",     name:"Personal Care",     budget:50,   spent:0 },
  { id:"c18", group:"Discretionary",     name:"Entertainment",     budget:100,  spent:0 },
  { id:"c19", group:"Discretionary",     name:"Business Services", budget:26,   spent:0 },
  { id:"c20", group:"Savings",           name:"Clothing",          budget:40,   spent:0 },
  { id:"c21", group:"Savings",           name:"Special occasions", budget:128,  spent:0 },
  { id:"c22", group:"Savings",           name:"Car insurance",     budget:150,  spent:0 },
  { id:"c23", group:"Savings",           name:"Home",              budget:185,  spent:0 },
  { id:"c24", group:"Savings",           name:"Auto & Transport",  budget:125,  spent:0 },
  { id:"c25", group:"Savings",           name:"Investments",       budget:2400, spent:0 },
  { id:"c26", group:"Other",             name:"Credit card",       budget:1000, spent:0 },
  { id:"c27", group:"Other",             name:"Other Spending",    budget:0,    spent:0 },
];

const FALLBACK_CAT_ID = "c27"; // Other Spending

const fmt = (n:number) => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n||0);
const currentMonthName = MONTHS[new Date().getMonth()];
const uid = () => `id_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;

const SOURCE_COLORS: Record<string,{bg:string;text:string}> = {
  Amazon:{bg:"#92400e",text:"#fef3c7"}, eBay:{bg:"#991b1b",text:"#fee2e2"},
  Manual:{bg:"#374151",text:"#f3f4f6"}, "Home Depot":{bg:"#7c2d12",text:"#ffedd5"},
  Lowes:{bg:"#1e3a5f",text:"#dbeafe"}, Walmart:{bg:"#1e40af",text:"#dbeafe"},
  Target:{bg:"#991b1b",text:"#fee2e2"}, Other:{bg:"#1f2937",text:"#f3f4f6"},
};
const GROUP_ACCENT: Record<string,string> = {
  "Debt Payment":"#ef4444","Fixed Expenses":"#8b5cf6",
  "Variable Expenses":"#3b82f6","Discretionary":"#f97316",
  "Savings":"#22c55e","Other":"#6b7280",
};
const ACCENT_OPTIONS = ["#ef4444","#f97316","#f59e0b","#22c55e","#3b82f6","#8b5cf6","#ec4899","#6b7280"];

const fieldBase: React.CSSProperties = {
  width:"100%", boxSizing:"border-box", background:"#1e293b",
  border:"2px solid #475569", borderRadius:8, padding:"10px 12px",
  color:"#f1f5f9", fontSize:16, outline:"none", fontFamily:"inherit",
};
const labelBase: React.CSSProperties = {
  display:"flex", flexDirection:"column", gap:6,
  fontSize:14, fontWeight:600, color:"#cbd5e1",
};
const focusRing = (color="#f59e0b") => ({
  onFocus:(e:React.FocusEvent<HTMLElement>)=>(e.currentTarget.style.outline=`3px solid ${color}`),
  onBlur: (e:React.FocusEvent<HTMLElement>)=>(e.currentTarget.style.outline="none"),
});

/* ── Amazon parser ── */
function parseAmazonShare(raw:string):{title:string;url:string;asin:string}|null {
  const text=raw.trim(); if(!text) return null;
  const urlMatch=text.match(/https?:\/\/(?:www\.)?amazon\.com[^\s]*/i);
  if(!urlMatch) return null;
  const rawUrl=urlMatch[0];
  const asinMatch=rawUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
  const asin=asinMatch?asinMatch[1].toUpperCase():"";
  const cleanUrl=asin?`https://www.amazon.com/dp/${asin}`:rawUrl.split("?")[0];
  const beforeUrl=text.slice(0,text.indexOf(urlMatch[0])).trim();
  const lines=beforeUrl.split(/\n/).map(l=>l.trim()).filter(Boolean);
  let title=lines[lines.length-1]||"";
  if(!title){const afterUrl=text.slice(text.indexOf(urlMatch[0])+urlMatch[0].length).trim();title=afterUrl.split(/\n/)[0].trim();}
  title=title.replace(/\s*[-–|]\s*Amazon\.com.*$/i,"").replace(/\s*[-–]\s*$/,"").trim();
  return {title,url:cleanUrl,asin};
}

/* ── Helpers ── */
const SkipLink=()=>(
  <a href="#main-content" style={{position:"absolute",left:-9999,top:8,zIndex:9999,background:"#f59e0b",color:"#000",padding:"8px 16px",borderRadius:6,fontWeight:700,fontSize:15,textDecoration:"none"}}
    onFocus={e=>{(e.target as HTMLElement).style.left="8px";}} onBlur={e=>{(e.target as HTMLElement).style.left="-9999px";}}
  >Skip to main content</a>
);

function SourceBadge({source}:{source:string}) {
  const c=SOURCE_COLORS[source]||SOURCE_COLORS.Other;
  return <span aria-label={`Source: ${source}`} style={{background:c.bg,color:c.text,fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:4,letterSpacing:"0.04em",fontFamily:"monospace",whiteSpace:"nowrap"}}>{source}</span>;
}
function MiniBar({value,max,color,label}:{value:number;max:number;color:string;label:string}) {
  const pct=Math.min(100,max>0?Math.round((value/max)*100):0);
  return <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label} style={{height:5,background:"#334155",borderRadius:3,overflow:"hidden",marginTop:8}}><div style={{height:"100%",width:`${pct}%`,background:color,borderRadius:3,transition:"width 0.4s ease"}}/></div>;
}
function SaveIndicator({status}:{status:SaveStatus}) {
  if(status==="idle") return null;
  const cfg={saving:{icon:<Loader size={14}/>,color:"#60a5fa",label:"Saving…"},saved:{icon:<Cloud size={14}/>,color:"#4ade80",label:"Saved"},error:{icon:<CloudOff size={14}/>,color:"#f87171",label:"Save failed"}};
  const c=cfg[status as keyof typeof cfg];
  return <div aria-live="polite" style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:c.color,fontWeight:600}}><span aria-hidden="true" style={{display:"flex",animation:status==="saving"?"spin 1s linear infinite":undefined}}>{c.icon}</span>{c.label}</div>;
}

/* ══════════════════════════════════════════
   BUDGET MANAGEMENT PANEL
══════════════════════════════════════════ */
interface BudgetMgrProps {
  categories: Category[];
  wishlist: WishItem[];
  onClose: ()=>void;
  onSave: (cats:Category[], wl:WishItem[], warnings:string[])=>void;
}

function BudgetManager({categories,wishlist,onClose,onSave}:BudgetMgrProps) {
  const [cats,  setCats]  = useState<Category[]>(categories.map(c=>({...c})));
  const [warns, setWarns] = useState<string[]>([]);

  // Group → accent color map (persisted via group name)
  const [groupAccents, setGroupAccents] = useState<Record<string,string>>(()=>{
    const m:Record<string,string>={};
    categories.forEach(c=>{ if(!m[c.group]) m[c.group]=GROUP_ACCENT[c.group]||"#6b7280"; });
    return m;
  });

  const [editingCatId,   setEditingCatId]   = useState<string|null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string|null>(null);
  const [newCatGroup,    setNewCatGroup]    = useState<string>("");
  const [addingToCat,    setAddingToCat]    = useState(false);
  const [newCatName,     setNewCatName]     = useState("");
  const [newCatBudget,   setNewCatBudget]   = useState("");
  const [addingGroup,    setAddingGroup]    = useState(false);
  const [newGroupName,   setNewGroupName]   = useState("");
  const [newGroupAccent, setNewGroupAccent] = useState(ACCENT_OPTIONS[0]);

  useEffect(()=>{
    const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};
    window.addEventListener("keydown",esc); return()=>window.removeEventListener("keydown",esc);
  },[onClose]);

  const groups = useMemo(()=>{
    const g:Record<string,Category[]>={};
    cats.forEach(c=>{(g[c.group]||=[]).push(c);});
    return g;
  },[cats]);

  const groupNames = Object.keys(groups);
  const fallbackCat = cats.find(c=>c.id===FALLBACK_CAT_ID) || cats[cats.length-1];

  /* rename category inline */
  const renameCat=(id:string,name:string)=>setCats(cs=>cs.map(c=>c.id===id?{...c,name}:c));
  const setBudget=(id:string,budget:number)=>setCats(cs=>cs.map(c=>c.id===id?{...c,budget}:c));

  /* rename group — updates all cats in that group */
  const renameGroup=(oldName:string,newName:string)=>{
    const n=newName.trim(); if(!n||n===oldName) return;
    setCats(cs=>cs.map(c=>c.group===oldName?{...c,group:n}:c));
    setGroupAccents(prev=>{const next={...prev};next[n]=prev[oldName];delete next[oldName];return next;});
  };

  /* move category up/down within group */
  const moveCat=(id:string,dir:-1|1)=>{
    setCats(cs=>{
      const idx=cs.findIndex(c=>c.id===id);
      if(idx<0) return cs;
      const group=cs[idx].group;
      const groupIdxs=cs.map((c,i)=>c.group===group?i:-1).filter(i=>i>=0);
      const posInGroup=groupIdxs.indexOf(idx);
      const swapPos=posInGroup+dir;
      if(swapPos<0||swapPos>=groupIdxs.length) return cs;
      const next=[...cs];
      [next[idx],next[groupIdxs[swapPos]]]=[next[groupIdxs[swapPos]],next[idx]];
      return next;
    });
  };

  /* delete category — auto-move items to fallback */
  const deleteCat=(id:string)=>{
    if(id===fallbackCat?.id){alert("Cannot delete the fallback category (Other Spending)."); return;}
    const cat=cats.find(c=>c.id===id);
    const affected=wishlist.filter(w=>w.categoryId===id);
    const newWarns:string[]=[];
    if(affected.length>0 && fallbackCat){
      newWarns.push(`${affected.length} item${affected.length>1?"s":""} from "${cat?.name}" moved to "${fallbackCat.name}".`);
    }
    setWarns(prev=>[...prev,...newWarns]);
    setCats(cs=>cs.filter(c=>c.id!==id));
  };

  /* delete group — only if empty */
  const deleteGroup=(name:string)=>{
    const inGroup=cats.filter(c=>c.group===name);
    if(inGroup.length>0){alert(`Remove all categories from "${name}" before deleting the group.`);return;}
    setGroupAccents(prev=>{const next={...prev};delete next[name];return next;});
  };

  /* add new category */
  const addCategory=()=>{
    const n=newCatName.trim(); if(!n||!newCatGroup) return;
    const b=parseFloat(newCatBudget)||0;
    setCats(cs=>[...cs,{id:uid(),group:newCatGroup,name:n,budget:b,spent:0}]);
    setNewCatName(""); setNewCatBudget(""); setAddingToCat(false);
  };

  /* add new group */
  const addGroup=()=>{
    const n=newGroupName.trim(); if(!n) return;
    if(groupNames.includes(n)){alert("A group with that name already exists.");return;}
    setGroupAccents(prev=>({...prev,[n]:newGroupAccent}));
    setNewGroupName(""); setAddingGroup(false);
  };

  /* build new wishlist remapping deleted category items */
  const handleSave=()=>{
    const catIds=new Set(cats.map(c=>c.id));
    const newWL=wishlist.map(w=>catIds.has(w.categoryId)?w:{...w,categoryId:fallbackCat?.id||w.categoryId});
    onSave(cats,newWL,warns);
  };

  const inlineInput:React.CSSProperties={background:"#0f172a",border:"2px solid #f59e0b",borderRadius:6,padding:"4px 8px",color:"#f1f5f9",fontSize:14,fontFamily:"inherit",outline:"none"};

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="mgr-title"
      style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.9)",zIndex:2000,display:"flex",alignItems:"stretch",justifyContent:"flex-end"}}
    >
      <div style={{background:"#0a0f1a",borderLeft:"2px solid #1e293b",width:"100%",maxWidth:560,display:"flex",flexDirection:"column",overflowY:"auto"}}>
        {/* Header */}
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"20px 24px",borderBottom:"2px solid #1e293b",position:"sticky",top:0,background:"#0a0f1a",zIndex:10}}>
          <div>
            <h2 id="mgr-title" style={{margin:0,fontSize:20,fontWeight:700,color:"#f1f5f9"}}>Manage Budgets</h2>
            <p style={{margin:"4px 0 0",fontSize:13,color:"#475569"}}>Add, rename, reorder, or delete categories and groups.</p>
          </div>
          <button onClick={onClose} aria-label="Close budget manager" {...focusRing()}
            style={{background:"none",border:"2px solid transparent",borderRadius:8,color:"#64748b",cursor:"pointer",padding:6,display:"flex"}}
          ><X size={20} aria-hidden="true"/></button>
        </div>

        <div style={{padding:"16px 24px",flex:1,display:"flex",flexDirection:"column",gap:20}}>

          {/* Warnings */}
          {warns.length>0&&(
            <div style={{background:"#1a1000",border:"2px solid #92400e",borderRadius:10,padding:"12px 16px",display:"flex",flexDirection:"column",gap:6}}>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}><AlertCircle size={16} color="#fbbf24" aria-hidden="true"/><span style={{fontSize:13,fontWeight:700,color:"#fbbf24"}}>Pending changes</span></div>
              {warns.map((w,i)=><p key={i} style={{margin:0,fontSize:13,color:"#fcd34d"}}>{w}</p>)}
            </div>
          )}

          {/* Groups + categories */}
          {groupNames.map(group=>{
            const accent=groupAccents[group]||"#6b7280";
            const isEditingGroup=editingGroupId===group;
            const groupCats=groups[group];
            return (
              <div key={group} style={{borderRadius:12,border:`2px solid ${accent}44`,background:"#0f172a",overflow:"hidden"}}>
                {/* Group header */}
                <div style={{display:"flex",alignItems:"center",gap:8,padding:"12px 16px",borderBottom:"1px solid #1e293b",background:`${accent}11`}}>
                  <div style={{width:5,height:24,borderRadius:2,background:accent,flexShrink:0}}/>
                  {isEditingGroup?(
                    <form onSubmit={e=>{e.preventDefault();const el=e.currentTarget.querySelector("input") as HTMLInputElement;renameGroup(group,el.value);setEditingGroupId(null);}} style={{flex:1,display:"flex",gap:8}}>
                      <input defaultValue={group} autoFocus style={{...inlineInput,flex:1}} aria-label="Rename group"/>
                      <button type="submit" style={{background:"none",border:"none",color:"#4ade80",cursor:"pointer",padding:4,display:"flex"}}><Check size={16}/></button>
                      <button type="button" onClick={()=>setEditingGroupId(null)} style={{background:"none",border:"none",color:"#64748b",cursor:"pointer",padding:4,display:"flex"}}><X size={16}/></button>
                    </form>
                  ):(
                    <>
                      <span style={{flex:1,fontSize:15,fontWeight:700,color:"#f1f5f9"}}>{group}</span>
                      <button onClick={()=>setEditingGroupId(group)} aria-label={`Rename group ${group}`} title="Rename group" {...focusRing()}
                        style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:4,display:"flex"}}
                      ><Pencil size={14}/></button>
                      <button onClick={()=>deleteGroup(group)} aria-label={`Delete group ${group}`} title="Delete group (must be empty)" {...focusRing("#ef4444")}
                        style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:4,display:"flex"}}
                      ><Trash2 size={14}/></button>
                      {/* Color swatches */}
                      <div style={{display:"flex",gap:4,marginLeft:4}}>
                        {ACCENT_OPTIONS.map(col=>(
                          <button key={col} onClick={()=>setGroupAccents(prev=>({...prev,[group]:col}))}
                            aria-label={`Set group color to ${col}`} title={col}
                            style={{width:16,height:16,borderRadius:"50%",background:col,border:`2px solid ${col===accent?"#fff":"transparent"}`,cursor:"pointer",padding:0,flexShrink:0}}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Categories */}
                <div style={{display:"flex",flexDirection:"column",gap:0}}>
                  {groupCats.map((cat,idx)=>{
                    const isEditing=editingCatId===cat.id;
                    const itemCount=wishlist.filter(w=>w.categoryId===cat.id).length;
                    return (
                      <div key={cat.id} style={{display:"flex",alignItems:"center",gap:8,padding:"10px 14px",borderBottom:"1px solid #0f172a",background:"#1e293b"}}>
                        <div style={{display:"flex",flexDirection:"column",gap:2}}>
                          <button onClick={()=>moveCat(cat.id,-1)} disabled={idx===0} aria-label={`Move ${cat.name} up`}
                            style={{background:"none",border:"none",color:idx===0?"#1e293b":"#475569",cursor:idx===0?"default":"pointer",padding:1,lineHeight:1,fontSize:10}}
                          >▲</button>
                          <button onClick={()=>moveCat(cat.id,1)} disabled={idx===groupCats.length-1} aria-label={`Move ${cat.name} down`}
                            style={{background:"none",border:"none",color:idx===groupCats.length-1?"#1e293b":"#475569",cursor:idx===groupCats.length-1?"default":"pointer",padding:1,lineHeight:1,fontSize:10}}
                          >▼</button>
                        </div>
                        {isEditing?(
                          <div style={{flex:1,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                            <input defaultValue={cat.name} autoFocus
                              onChange={e=>renameCat(cat.id,e.target.value)}
                              style={{...inlineInput,flex:"1 1 120px"}} aria-label={`Rename ${cat.name}`}
                            />
                            <div style={{display:"flex",alignItems:"center",gap:4}}>
                              <span style={{fontSize:12,color:"#64748b"}}>Budget $</span>
                              <input type="number" defaultValue={cat.budget} min="0" step="0.01"
                                onChange={e=>setBudget(cat.id,parseFloat(e.target.value)||0)}
                                style={{...inlineInput,width:90}} aria-label={`Budget for ${cat.name}`}
                              />
                            </div>
                            <div style={{display:"flex",alignItems:"center",gap:4}}>
                              <span style={{fontSize:12,color:"#64748b"}}>Group</span>
                              <select value={cat.group} onChange={e=>setCats(cs=>cs.map(c=>c.id===cat.id?{...c,group:e.target.value}:c))}
                                style={{...inlineInput,width:"auto"}} aria-label={`Move ${cat.name} to group`}
                              >
                                {groupNames.map(g=><option key={g} value={g}>{g}</option>)}
                              </select>
                            </div>
                            <button onClick={()=>setEditingCatId(null)} {...focusRing()}
                              style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#4ade80",padding:4,display:"flex"}}
                            ><Check size={16}/></button>
                          </div>
                        ):(
                          <>
                            <div style={{flex:1,minWidth:0}}>
                              <span style={{fontSize:14,fontWeight:600,color:"#f1f5f9"}}>{cat.name}</span>
                              {itemCount>0&&<span style={{marginLeft:8,fontSize:11,color:"#60a5fa"}}>{itemCount} item{itemCount>1?"s":""}</span>}
                            </div>
                            <span style={{fontSize:13,color:"#fbbf24",fontFamily:"monospace",flexShrink:0}}>{fmt(cat.budget)}</span>
                          </>
                        )}
                        {!isEditing&&(
                          <div style={{display:"flex",gap:4}}>
                            <button onClick={()=>setEditingCatId(isEditing?null:cat.id)} aria-label={`Edit ${cat.name}`} title="Edit" {...focusRing()}
                              style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:4,display:"flex"}}
                            ><Pencil size={14}/></button>
                            <button onClick={()=>deleteCat(cat.id)} aria-label={`Delete ${cat.name}`} title="Delete" {...focusRing("#ef4444")}
                              style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:4,display:"flex"}}
                            ><Trash2 size={14}/></button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Add category to this group */}
                  {addingToCat&&newCatGroup===group?(
                    <div style={{padding:"10px 14px",background:"#162032",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                      <input autoFocus value={newCatName} onChange={e=>setNewCatName(e.target.value)} placeholder="Category name"
                        style={{...inlineInput,flex:"1 1 120px"}} aria-label="New category name"
                        onKeyDown={e=>{if(e.key==="Enter")addCategory();if(e.key==="Escape"){setAddingToCat(false);setNewCatName("");}}}
                      />
                      <div style={{display:"flex",alignItems:"center",gap:4}}>
                        <span style={{fontSize:12,color:"#64748b"}}>Budget $</span>
                        <input type="number" value={newCatBudget} onChange={e=>setNewCatBudget(e.target.value)} placeholder="0"
                          style={{...inlineInput,width:80}} aria-label="New category budget"
                          onKeyDown={e=>{if(e.key==="Enter")addCategory();}}
                        />
                      </div>
                      <button onClick={addCategory} {...focusRing()} style={{background:"#f59e0b",border:"none",borderRadius:8,color:"#000",fontWeight:700,padding:"6px 14px",cursor:"pointer",fontSize:13,fontFamily:"inherit"}}>Add</button>
                      <button onClick={()=>{setAddingToCat(false);setNewCatName("");}} {...focusRing()} style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#64748b",padding:4,display:"flex"}}><X size={16}/></button>
                    </div>
                  ):(
                    <button onClick={()=>{setNewCatGroup(group);setAddingToCat(true);}} aria-label={`Add category to ${group}`}
                      style={{display:"flex",alignItems:"center",gap:6,padding:"8px 14px",border:"none",background:"transparent",color:"#3b82f6",fontSize:13,fontWeight:600,cursor:"pointer",fontFamily:"inherit",textAlign:"left"}}
                      onFocus={e=>(e.currentTarget.style.outline="3px solid #3b82f6")} onBlur={e=>(e.currentTarget.style.outline="none")}
                    ><Plus size={13}/> Add category to {group}</button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Add new group */}
          {addingGroup?(
            <div style={{background:"#0f172a",border:"2px solid #334155",borderRadius:12,padding:"16px"}}>
              <p style={{margin:"0 0 12px",fontSize:14,fontWeight:700,color:"#cbd5e1"}}>New group</p>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                <input autoFocus value={newGroupName} onChange={e=>setNewGroupName(e.target.value)} placeholder="Group name"
                  style={fieldBase} aria-label="New group name"
                  onKeyDown={e=>{if(e.key==="Enter")addGroup();if(e.key==="Escape")setAddingGroup(false);}}
                />
                <div>
                  <p style={{margin:"0 0 8px",fontSize:12,color:"#64748b",fontWeight:600,textTransform:"uppercase",letterSpacing:"0.06em"}}>Accent color</p>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    {ACCENT_OPTIONS.map(col=>(
                      <button key={col} onClick={()=>setNewGroupAccent(col)}
                        style={{width:28,height:28,borderRadius:"50%",background:col,border:`3px solid ${col===newGroupAccent?"#fff":"transparent"}`,cursor:"pointer",padding:0}}
                        aria-label={`Select color ${col}`}
                      />
                    ))}
                  </div>
                </div>
                <div style={{display:"flex",gap:8}}>
                  <button onClick={addGroup} {...focusRing()} style={{flex:1,padding:"10px",borderRadius:10,border:"none",background:"#f59e0b",color:"#000",fontWeight:700,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}>Add group</button>
                  <button onClick={()=>setAddingGroup(false)} {...focusRing()} style={{padding:"10px 16px",borderRadius:10,border:"2px solid #334155",background:"transparent",color:"#64748b",fontWeight:600,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}>Cancel</button>
                </div>
              </div>
            </div>
          ):(
            <button onClick={()=>setAddingGroup(true)} {...focusRing()}
              style={{display:"flex",alignItems:"center",gap:8,padding:"12px 16px",borderRadius:12,border:"2px dashed #334155",background:"transparent",color:"#475569",fontSize:14,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}
            ><Plus size={16}/> Add new group</button>
          )}
        </div>

        {/* Footer */}
        <div style={{padding:"16px 24px",borderTop:"2px solid #1e293b",display:"flex",gap:10,position:"sticky",bottom:0,background:"#0a0f1a"}}>
          <button onClick={onClose} {...focusRing()} style={{flex:1,padding:"12px",borderRadius:10,border:"2px solid #334155",background:"transparent",color:"#94a3b8",fontWeight:600,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}>Cancel</button>
          <button onClick={handleSave} {...focusRing()} style={{flex:2,padding:"12px",borderRadius:10,border:"none",background:"#f59e0b",color:"#000",fontWeight:700,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}>Save changes</button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════
   TOOLTIP
══════════════════════════════════════════ */
function Tooltip({label,children}:{label:string;children:React.ReactElement}) {
  const [visible,setVisible]=useState(false);
  const [pos,setPos]=useState({top:0,left:0});
  const ref=useRef<HTMLSpanElement>(null);

  const show=()=>{
    if(!ref.current) return;
    const r=ref.current.getBoundingClientRect();
    setPos({top:r.top-32,left:r.left+r.width/2});
    setVisible(true);
  };
  const hide=()=>setVisible(false);

  return (
    <>
      <span ref={ref} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} style={{display:"inline-flex"}}>
        {children}
      </span>
      {visible && typeof document!=="undefined" && ReactDOM.createPortal(
        <div style={{
          position:"fixed",top:pos.top,left:pos.left,transform:"translateX(-50%)",
          background:"#1e293b",color:"#f1f5f9",fontSize:12,fontWeight:600,
          padding:"4px 10px",borderRadius:6,pointerEvents:"none",
          whiteSpace:"nowrap",zIndex:9999,border:"1px solid #334155",
          boxShadow:"0 4px 12px rgba(0,0,0,0.4)",fontFamily:"system-ui,sans-serif",
        }}>
          {label}
        </div>,
        document.body
      )}
    </>
  );
}

/* ══════════════════════════════════════════
   ITEM ACTION MENU  (Move / Duplicate / Delete)
══════════════════════════════════════════ */
interface ItemMenuProps {
  item: WishItem;
  anchorEl: HTMLElement;
  onMove:      (id:string,month:string)=>void;
  onDuplicate: (item:WishItem)=>void;
  onDelete:    (id:string)=>void;
  onClose:     ()=>void;
}
function ItemActionMenu({item,anchorEl,onMove,onDuplicate,onDelete,onClose}:ItemMenuProps) {
  const [moving,setMoving]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);

  // Calculate position from anchor button
  const [menuPos,setMenuPos]=useState({top:0,right:0});
  useEffect(()=>{
    const r=anchorEl.getBoundingClientRect();
    const right=window.innerWidth-r.right;
    const top=r.bottom+6;
    setMenuPos({top,right:Math.max(8,right)});
  },[anchorEl]);

  useEffect(()=>{
    const handler=(e:MouseEvent)=>{
      if(menuRef.current&&!menuRef.current.contains(e.target as Node)&&!anchorEl.contains(e.target as Node))onClose();
    };
    const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};
    // small delay so the click that opened the menu doesn't immediately close it
    const t=setTimeout(()=>document.addEventListener("mousedown",handler),50);
    window.addEventListener("keydown",esc);
    return()=>{clearTimeout(t);document.removeEventListener("mousedown",handler);window.removeEventListener("keydown",esc);};
  },[onClose,anchorEl]);

  const menuBtn:React.CSSProperties={display:"flex",alignItems:"center",gap:10,padding:"11px 16px",background:"none",border:"none",color:"#e2e8f0",fontSize:14,fontWeight:600,cursor:"pointer",fontFamily:"inherit",width:"100%",textAlign:"left"};

  return ReactDOM.createPortal(
    <div ref={menuRef} role="menu" aria-label={`Actions for ${item.title}`}
      style={{
        position:"fixed",top:menuPos.top,right:menuPos.right,
        zIndex:9999,background:"#0f172a",border:"2px solid #334155",
        borderRadius:12,minWidth:220,
        boxShadow:"0 16px 48px rgba(0,0,0,0.7)",overflow:"hidden",
      }}
    >
      {!moving?(
        <>
          <button role="menuitem" onClick={()=>setMoving(true)}
            style={menuBtn}
            onMouseEnter={e=>(e.currentTarget.style.background="#1e293b")}
            onMouseLeave={e=>(e.currentTarget.style.background="none")}
          ><ArrowRight size={16} color="#60a5fa"/> Move to month…</button>
          <button role="menuitem" onClick={()=>{onDuplicate(item);onClose();}}
            style={menuBtn}
            onMouseEnter={e=>(e.currentTarget.style.background="#1e293b")}
            onMouseLeave={e=>(e.currentTarget.style.background="none")}
          ><Copy size={16} color="#a78bfa"/> Duplicate</button>
          <div style={{height:"1px",background:"#1e293b"}}/>
          <button role="menuitem" onClick={()=>{onDelete(item.id);onClose();}}
            style={{...menuBtn,color:"#f87171"}}
            onMouseEnter={e=>(e.currentTarget.style.background="#1e293b")}
            onMouseLeave={e=>(e.currentTarget.style.background="none")}
          ><Trash2 size={16}/> Delete</button>
        </>
      ):(
        <div style={{padding:"12px"}}>
          <p style={{margin:"0 0 10px",fontSize:12,fontWeight:700,color:"#64748b",textTransform:"uppercase",letterSpacing:"0.06em"}}>Move to month</p>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:4}}>
            {MONTHS.map(m=>(
              <button key={m} onClick={()=>{onMove(item.id,m);onClose();}}
                style={{padding:"6px 8px",borderRadius:6,border:`2px solid ${m===item.month?"#f59e0b":"#1e293b"}`,background:m===item.month?"#1a1000":"transparent",color:m===item.month?"#fbbf24":"#94a3b8",fontSize:12,fontWeight:m===item.month?700:400,cursor:"pointer",fontFamily:"inherit"}}
                aria-pressed={m===item.month}
              >{m.slice(0,3)}</button>
            ))}
          </div>
          <button onClick={()=>setMoving(false)} style={{marginTop:10,width:"100%",padding:"6px",borderRadius:6,border:"none",background:"transparent",color:"#475569",fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>← Back</button>
        </div>
      )}
    </div>,
    document.body
  );
}

/* ══════════════════════════════════════════
   WISHLIST ROW
══════════════════════════════════════════ */
function WishlistRow({item,onToggle,onDelete,onEdit,onMove,onDuplicate}:{
  item:WishItem; onToggle:(id:string)=>void; onDelete:(id:string)=>void;
  onEdit:(item:WishItem)=>void; onMove:(id:string,month:string)=>void;
  onDuplicate:(item:WishItem)=>void;
}) {
  const [menuOpen,setMenuOpen]=useState(false);
  const moreRef=useRef<HTMLButtonElement>(null);

  const iconBtn=(color:string):React.CSSProperties=>({
    background:"none",border:"2px solid transparent",borderRadius:6,
    cursor:"pointer",color,padding:6,display:"flex",transition:"color 0.15s",
  });

  return (
    <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",background:item.funded?"#052e16":"#1e293b",borderRadius:10,border:`2px solid ${item.funded?"#166534":"#334155"}`}}>
      <div aria-hidden="true" title={PRIORITY_LABEL[item.priority]} style={{width:4,height:40,borderRadius:2,background:PRIORITY_COLOR[item.priority],flexShrink:0}}/>
      <div style={{flex:1,minWidth:0}}>
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <span style={{fontSize:14,fontWeight:600,color:item.funded?"#4ade80":"#f1f5f9",textDecoration:item.funded?"line-through":"none"}}>{item.title}</span>
          <SourceBadge source={item.source}/>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4,flexWrap:"wrap"}}>
          <span style={{fontSize:12,color:"#94a3b8"}}>{item.month}</span>
          <span style={{fontSize:12,color:"#94a3b8"}}>{item.priority}</span>
          {item.notes&&<span style={{fontSize:12,color:"#94a3b8",fontStyle:"italic"}}>{item.notes}</span>}
          {item.url&&<a href={item.url} target="_blank" rel="noreferrer" aria-label={`View ${item.title} (opens in new tab)`} style={{color:"#60a5fa",display:"flex",alignItems:"center",gap:4,fontSize:12,textDecoration:"underline"}}><ExternalLink size={12} aria-hidden="true"/> View item</a>}
        </div>
      </div>
      <span aria-label={`Cost: ${fmt(item.cost)}`} style={{fontSize:15,fontWeight:700,color:"#fbbf24",fontFamily:"monospace",flexShrink:0}}>{fmt(item.cost)}</span>

      {/* Action buttons with tooltips */}
      <div role="group" aria-label={`Actions for ${item.title}`} style={{display:"flex",gap:2,alignItems:"center"}}>
        <Tooltip label={item.funded?"Mark unfunded":"Mark funded"}>
          <button onClick={()=>onToggle(item.id)} {...focusRing()} aria-label={item.funded?`Mark ${item.title} as unfunded`:`Mark ${item.title} as funded`} aria-pressed={item.funded}
            style={iconBtn(item.funded?"#4ade80":"#64748b")}
          ><CheckCircle2 size={18} aria-hidden="true"/></button>
        </Tooltip>
        <Tooltip label="Edit">
          <button onClick={()=>onEdit(item)} {...focusRing()} aria-label={`Edit ${item.title}`}
            style={iconBtn("#64748b")}
          ><Edit3 size={16} aria-hidden="true"/></button>
        </Tooltip>
        <Tooltip label="More actions">
          <button ref={moreRef}
            onClick={()=>setMenuOpen(o=>!o)} {...focusRing()}
            aria-label={`More actions for ${item.title}`} aria-haspopup="menu" aria-expanded={menuOpen}
            style={{...iconBtn(menuOpen?"#f59e0b":"#64748b"),border:`2px solid ${menuOpen?"#f59e0b":"transparent"}`}}
          ><MoreHorizontal size={16} aria-hidden="true"/></button>
        </Tooltip>
      </div>

      {menuOpen && moreRef.current &&(
        <ItemActionMenu item={item} anchorEl={moreRef.current} onMove={onMove} onDuplicate={onDuplicate} onDelete={onDelete} onClose={()=>setMenuOpen(false)}/>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════
   CATEGORY ROW
══════════════════════════════════════════ */
function BudgetEditor({cat,onUpdate}:{cat:Category;onUpdate:(id:string,b:number)=>void}) {
  const [editing,setEditing]=useState(false);
  const [val,setVal]=useState(String(cat.budget));
  const inputRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(editing)inputRef.current?.focus();},[editing]);
  const commit=()=>{const n=parseFloat(val);if(!isNaN(n)&&n>=0)onUpdate(cat.id,n);else setVal(String(cat.budget));setEditing(false);};
  const onKey=(e:React.KeyboardEvent)=>{if(e.key==="Enter")commit();if(e.key==="Escape"){setVal(String(cat.budget));setEditing(false);}};
  if(editing) return (
    <div style={{display:"flex",alignItems:"center",gap:6}}>
      <span style={{fontSize:12,color:"#64748b"}}>$</span>
      <input ref={inputRef} type="number" min="0" step="0.01" value={val} onChange={e=>setVal(e.target.value)} onKeyDown={onKey} onBlur={commit}
        aria-label={`Edit budget for ${cat.name}`}
        style={{width:90,background:"#0f172a",border:"2px solid #f59e0b",borderRadius:6,padding:"4px 8px",color:"#fbbf24",fontWeight:700,fontSize:15,fontFamily:"monospace",outline:"none"}}
      />
      <button onClick={commit} aria-label="Save budget" style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#4ade80",padding:4,display:"flex"}}
        onFocus={e=>(e.currentTarget.style.borderColor="#4ade80")} onBlur={e=>(e.currentTarget.style.borderColor="transparent")}
      ><Check size={16} aria-hidden="true"/></button>
    </div>
  );
  return (
    <div style={{display:"flex",alignItems:"center",gap:6}}>
      <span style={{fontSize:16,fontWeight:700,color:"#f1f5f9",fontFamily:"monospace"}}>{fmt(cat.budget)}</span>
      <button onClick={e=>{e.stopPropagation();setEditing(true);}} aria-label={`Edit budget for ${cat.name}`} title="Edit budget"
        style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:3,display:"flex",opacity:0.6}}
        onMouseEnter={e=>(e.currentTarget.style.opacity="1")} onMouseLeave={e=>(e.currentTarget.style.opacity="0.6")}
        onFocus={e=>{e.currentTarget.style.opacity="1";e.currentTarget.style.borderColor="#f59e0b";}} onBlur={e=>{e.currentTarget.style.opacity="0.6";e.currentTarget.style.borderColor="transparent";}}
      ><Pencil size={13} aria-hidden="true"/></button>
    </div>
  );
}

function CategoryRow({cat,items,onAddClick,onToggle,onDelete,onEdit,onBudgetUpdate,onMove,onDuplicate}:{
  cat:Category;items:WishItem[];onAddClick:(cat:Category)=>void;onToggle:(id:string)=>void;
  onDelete:(id:string)=>void;onEdit:(item:WishItem)=>void;onBudgetUpdate:(id:string,b:number)=>void;
  onMove:(id:string,month:string)=>void;onDuplicate:(item:WishItem)=>void;
}) {
  const [open,setOpen]=useState(false);
  const panelId=`panel-${cat.id}`,btnId=`btn-${cat.id}`;
  const wishlistTotal=items.reduce((s,i)=>s+i.cost,0);
  const committed=cat.spent+wishlistTotal,remaining=cat.budget-committed,over=remaining<0;
  const barColor=over?"#ef4444":committed/(cat.budget||1)>0.75?"#f97316":"#22c55e";
  return (
    <div style={{borderRadius:10,border:`2px solid ${over?"#7f1d1d":"#334155"}`,background:over?"#1a0505":"#1e293b",overflow:"hidden"}}>
      <div style={{display:"flex",alignItems:"center"}}>
        {/* Name + bar — clicking anywhere here toggles open */}
        <button id={btnId} aria-expanded={open} aria-controls={panelId} onClick={()=>setOpen(o=>!o)} {...focusRing()}
          style={{flex:1,display:"flex",alignItems:"center",gap:12,padding:"14px 16px",background:"none",border:"none",cursor:"pointer",textAlign:"left",outline:"none",fontFamily:"inherit"}}
        >
          <div style={{flex:1}}>
            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
              <span style={{fontSize:15,fontWeight:600,color:over?"#fca5a5":"#f1f5f9"}}>{cat.name}</span>
              {items.length>0&&<span style={{fontSize:12,background:"#1e3a8a",color:"#bfdbfe",padding:"2px 10px",borderRadius:20,fontWeight:600}}>{items.length} planned</span>}
            </div>
            <MiniBar value={committed} max={cat.budget} color={barColor} label={`${cat.name}: ${Math.round((committed/(cat.budget||1))*100)}% of budget used`}/>
            <div style={{display:"flex",gap:12,marginTop:6,flexWrap:"wrap"}}>
              <span style={{fontSize:12,color:"#94a3b8"}}>Spent: <strong style={{color:"#e2e8f0"}}>{fmt(cat.spent)}</strong></span>
              {wishlistTotal>0&&<span style={{fontSize:12,color:"#fbbf24"}}>Planned: <strong>{fmt(wishlistTotal)}</strong></span>}
            </div>
          </div>
        </button>

        {/* Budget amount + free/over — stops click propagation */}
        <div onClick={e=>e.stopPropagation()} style={{padding:"0 12px 0 0",display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4,flexShrink:0}}>
          <BudgetEditor cat={cat} onUpdate={onBudgetUpdate}/>
          <div style={{fontSize:13,fontWeight:700,color:over?"#f87171":"#4ade80",fontFamily:"monospace"}}>{over?`${fmt(Math.abs(remaining))} over`:`${fmt(remaining)} free`}</div>
        </div>

        {/* Expand / collapse chevron — far right */}
        <button onClick={()=>setOpen(o=>!o)} aria-label={open?`Collapse ${cat.name}`:`Expand ${cat.name}`} aria-expanded={open} aria-controls={panelId} {...focusRing()}
          style={{background:"none",border:"2px solid transparent",borderRadius:6,cursor:"pointer",color:"#475569",padding:"6px 12px 6px 4px",display:"flex",alignItems:"center",alignSelf:"stretch",flexShrink:0}}
        >
          {open?<ChevronUp size={18} aria-hidden="true"/>:<ChevronDown size={18} aria-hidden="true"/>}
        </button>
      </div>
      {open&&(
        <div id={panelId} role="region" aria-labelledby={btnId} style={{borderTop:"2px solid #334155",padding:"12px 16px",display:"flex",flexDirection:"column",gap:8}}>
          {items.length===0&&<p style={{fontSize:13,color:"#475569",margin:"4px 0 8px",fontStyle:"italic"}}>No purchases planned here yet.</p>}
          {items.map(item=><WishlistRow key={item.id} item={item} onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} onMove={onMove} onDuplicate={onDuplicate}/>)}
          <button onClick={()=>onAddClick(cat)} aria-label={`Add planned purchase to ${cat.name}`} {...focusRing()}
            style={{display:"flex",alignItems:"center",gap:6,padding:"10px 14px",borderRadius:8,border:"2px dashed #1e3a8a",background:"transparent",color:"#60a5fa",fontSize:14,fontWeight:600,cursor:"pointer",marginTop:4,fontFamily:"inherit"}}
          ><Plus size={14} aria-hidden="true"/> Add item to {cat.name}</button>
        </div>
      )}
    </div>
  );
}

function GroupBlock({group,cats,wishlistByCategory,onAddClick,onToggle,onDelete,onEdit,onBudgetUpdate,onMove,onDuplicate,accentOverride}:{
  group:string;cats:Category[];wishlistByCategory:Record<string,WishItem[]>;
  onAddClick:(cat:Category)=>void;onToggle:(id:string)=>void;
  onDelete:(id:string)=>void;onEdit:(item:WishItem)=>void;onBudgetUpdate:(id:string,b:number)=>void;
  onMove:(id:string,month:string)=>void;onDuplicate:(item:WishItem)=>void;
  accentOverride?:string;
}) {
  const [collapsed,setCollapsed]=useState(false);
  const safeId=group.replace(/\s+/g,"-");
  const panelId=`group-panel-${safeId}`,btnId=`group-btn-${safeId}`;
  const accent=accentOverride||GROUP_ACCENT[group]||"#6b7280";
  const groupBudget=cats.reduce((s,c)=>s+c.budget,0);
  const groupSpent=cats.reduce((s,c)=>s+c.spent,0);
  const groupPlanned=cats.reduce((s,c)=>s+(wishlistByCategory[c.id]||[]).reduce((ss,i)=>ss+i.cost,0),0);
  return (
    <section aria-label={`${group} budget group`} style={{borderRadius:14,border:"2px solid #1e293b",background:"#0f172a",overflow:"hidden"}}>
      <button id={btnId} aria-expanded={!collapsed} aria-controls={panelId} onClick={()=>setCollapsed(c=>!c)} {...focusRing(accent)}
        style={{width:"100%",display:"flex",alignItems:"center",gap:12,padding:"16px 20px",background:"none",border:"none",cursor:"pointer",textAlign:"left",outline:"none",fontFamily:"inherit",borderBottom:collapsed?"none":"2px solid #1e293b"}}
      >
        <div aria-hidden="true" style={{width:5,height:32,borderRadius:2,background:accent,flexShrink:0}}/>
        <div style={{flex:1}}>
          <div style={{fontSize:17,fontWeight:700,color:"#f1f5f9"}}>{group}</div>
          <div style={{fontSize:13,color:"#94a3b8",marginTop:3,fontFamily:"monospace"}}>
            {fmt(groupSpent)} spent{groupPlanned>0&&<span style={{color:"#fbbf24"}}> · {fmt(groupPlanned)} planned</span>}{" · "}{fmt(groupBudget)} budget
          </div>
        </div>
        <div aria-hidden="true" style={{color:"#64748b"}}>{collapsed?<ChevronDown size={20}/>:<ChevronUp size={20}/>}</div>
      </button>
      {!collapsed&&(
        <div id={panelId} role="region" aria-labelledby={btnId} style={{padding:"12px 16px 16px",display:"flex",flexDirection:"column",gap:8}}>
          {cats.map(cat=><CategoryRow key={cat.id} cat={cat} items={wishlistByCategory[cat.id]||[]} onAddClick={onAddClick} onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} onBudgetUpdate={onBudgetUpdate} onMove={onMove} onDuplicate={onDuplicate}/>)}
        </div>
      )}
    </section>
  );
}

/* ══════════════════════════════════════════
   ITEM MODAL
══════════════════════════════════════════ */
type ModalTab="manual"|"paste";

function ItemModal({categories,onSave,onClose,initial}:{
  categories:Category[];onSave:(f:FormState)=>void;onClose:()=>void;initial:FormState|null;
}) {
  const [tab,setTab]=useState<ModalTab>(initial?"manual":"paste");
  const [pasteText,setPasteText]=useState("");
  const [parsed,setParsed]=useState<{title:string;url:string;asin:string}|null>(null);
  const [parseError,setParseError]=useState("");
  const [form,setForm]=useState<FormState>(initial||{title:"",cost:"",source:"Amazon",url:"",categoryId:categories[0]?.id||"",month:currentMonthName,priority:"Want",notes:""});
  const firstRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{firstRef.current?.focus();},[tab]);
  useEffect(()=>{const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};window.addEventListener("keydown",esc);return()=>window.removeEventListener("keydown",esc);},[onClose]);
  const set=<K extends keyof FormState>(k:K,v:FormState[K])=>setForm(f=>({...f,[k]:v}));
  const handlePasteInput=(text:string)=>{
    setPasteText(text);setParseError("");setParsed(null);
    if(!text.trim())return;
    const result=parseAmazonShare(text);
    if(!result){setParseError("Couldn't find an Amazon link. Paste the share text that includes the product name and URL.");return;}
    setParsed(result);setForm(f=>({...f,title:result.title||f.title,url:result.url,source:"Amazon"}));
  };
  const valid=form.title.trim()&&Number(form.cost)>0&&form.categoryId;
  const tabBtn=(t:ModalTab,label:string)=>(
    <button role="tab" aria-selected={tab===t} onClick={()=>setTab(t)}
      style={{flex:1,padding:"10px 0",border:"none",borderRadius:8,background:tab===t?"#f59e0b":"transparent",color:tab===t?"#000":"#64748b",fontWeight:700,fontSize:14,cursor:"pointer",fontFamily:"inherit"}}
      onFocus={e=>(e.currentTarget.style.outline="3px solid #f59e0b")} onBlur={e=>(e.currentTarget.style.outline="none")}
    >{label}</button>
  );
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="modal-title"
      style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
    >
      <div style={{background:"#0f172a",border:"2px solid #334155",borderRadius:16,width:"100%",maxWidth:500,maxHeight:"92vh",overflowY:"auto"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"20px 24px 16px",borderBottom:"2px solid #1e293b"}}>
          <h2 id="modal-title" style={{margin:0,fontSize:20,fontWeight:700,color:"#f1f5f9"}}>{initial?.title?"Edit item":"Add future purchase"}</h2>
          <button onClick={onClose} aria-label="Close dialog" {...focusRing()} style={{background:"none",border:"2px solid transparent",borderRadius:8,color:"#94a3b8",cursor:"pointer",padding:6,display:"flex"}}><X size={20} aria-hidden="true"/></button>
        </div>
        <div style={{padding:"16px 24px 24px",display:"flex",flexDirection:"column",gap:16}}>
          {!initial&&(<div role="tablist" style={{display:"flex",gap:4,background:"#1e293b",borderRadius:10,padding:4}}>{tabBtn("paste","Paste Amazon link")}{tabBtn("manual","Manual entry")}</div>)}
          {tab==="paste"&&!initial&&(
            <div style={{display:"flex",flexDirection:"column",gap:14}}>
              <div style={{background:"#1e293b",border:"1px solid #334155",borderRadius:10,padding:"12px 14px"}}>
                <p style={{margin:"0 0 6px",fontSize:13,fontWeight:700,color:"#cbd5e1"}}>How to get a share link from Amazon:</p>
                <ol style={{margin:0,padding:"0 0 0 18px",fontSize:13,color:"#94a3b8",lineHeight:2}}>
                  <li>Open a product on <strong style={{color:"#fbbf24"}}>amazon.com</strong></li>
                  <li>Tap <strong style={{color:"#e2e8f0"}}>Share</strong> → <strong style={{color:"#e2e8f0"}}>Copy link</strong></li>
                  <li>Paste the full share text below</li>
                </ol>
              </div>
              <label style={labelBase} htmlFor="paste-input">Paste share text or link
                <textarea id="paste-input" value={pasteText} onChange={e=>handlePasteInput(e.target.value)}
                  placeholder={"Iron Studios Flash Gordon\nhttps://www.amazon.com/dp/B09S6PWGDR/..."}
                  rows={4} style={{...fieldBase,resize:"vertical",lineHeight:1.6,fontSize:14}} aria-required="true"
                />
              </label>
              {parseError&&<div style={{background:"#1a0505",border:"2px solid #991b1b",borderRadius:8,padding:"10px 14px",fontSize:13,color:"#fca5a5"}}>{parseError}</div>}
              {parsed&&(
                <div style={{background:"#052e16",border:"2px solid #166534",borderRadius:10,padding:"12px 14px",display:"flex",flexDirection:"column",gap:6}}>
                  <p style={{margin:0,fontSize:12,fontWeight:700,color:"#4ade80",textTransform:"uppercase",letterSpacing:"0.06em"}}>✓ Detected</p>
                  {parsed.title?<p style={{margin:0,fontSize:14,fontWeight:600,color:"#f1f5f9"}}>{parsed.title}</p>:<p style={{margin:0,fontSize:13,color:"#f97316",fontStyle:"italic"}}>No title found — enter it below.</p>}
                  <a href={parsed.url} target="_blank" rel="noreferrer" style={{fontSize:12,color:"#60a5fa",display:"flex",alignItems:"center",gap:4,textDecoration:"underline"}}><ExternalLink size={11} aria-hidden="true"/> {parsed.url}</a>
                  {parsed.asin&&<p style={{margin:0,fontSize:12,color:"#475569",fontFamily:"monospace"}}>ASIN: {parsed.asin}</p>}
                </div>
              )}
              {(parsed||pasteText)&&(
                <div style={{display:"flex",flexDirection:"column",gap:14}}>
                  <label style={labelBase} htmlFor="paste-title">Item name {parsed?.title?<span style={{fontWeight:400,color:"#64748b"}}>(edit if needed)</span>:<span style={{color:"#ef4444"}}>*</span>}
                    <input id="paste-title" ref={firstRef} style={fieldBase} placeholder="Enter item name" value={form.title} onChange={e=>set("title",e.target.value)} aria-required="true"/>
                  </label>
                  <label style={labelBase} htmlFor="paste-cost">Price — check Amazon and enter it <span style={{color:"#ef4444"}}>*</span>
                    <div style={{position:"relative"}}><span style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",color:"#64748b",fontSize:15,pointerEvents:"none"}}>$</span>
                      <input id="paste-cost" type="number" min="0" step="0.01" style={{...fieldBase,paddingLeft:26}} placeholder="0.00" value={form.cost} onChange={e=>set("cost",e.target.value)} aria-required="true"/>
                    </div>
                  </label>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                    <label style={labelBase} htmlFor="paste-priority">Priority<select id="paste-priority" style={fieldBase} value={form.priority} onChange={e=>set("priority",e.target.value as Priority)}>{PRIORITIES.map(p=><option key={p}>{p}</option>)}</select></label>
                    <label style={labelBase} htmlFor="paste-month">Month to fund<select id="paste-month" style={fieldBase} value={form.month} onChange={e=>set("month",e.target.value)}>{MONTHS.map(m=><option key={m}>{m}</option>)}</select></label>
                  </div>
                  <label style={labelBase} htmlFor="paste-category">Budget category<select id="paste-category" style={fieldBase} value={form.categoryId} onChange={e=>set("categoryId",e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.group} — {c.name}</option>)}</select></label>
                  <label style={labelBase} htmlFor="paste-notes">Notes <span style={{fontWeight:400,color:"#64748b"}}>(optional)</span><input id="paste-notes" style={fieldBase} placeholder="Wait for sale, gift for dad…" value={form.notes} onChange={e=>set("notes",e.target.value)}/></label>
                  <button onClick={()=>valid&&onSave(form)} disabled={!valid} aria-disabled={!valid} {...focusRing()} style={{padding:"14px",borderRadius:10,border:"2px solid transparent",background:valid?"#f59e0b":"#1e293b",color:valid?"#000":"#4b5563",fontWeight:700,fontSize:16,cursor:valid?"pointer":"not-allowed",fontFamily:"inherit"}}>Add to plan</button>
                </div>
              )}
              {!pasteText&&<button onClick={()=>setTab("manual")} {...focusRing()} style={{padding:"10px",borderRadius:8,border:"2px solid #1e293b",background:"transparent",color:"#475569",fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>Skip — enter manually instead</button>}
            </div>
          )}
          {(tab==="manual"||initial)&&(
            <div style={{display:"flex",flexDirection:"column",gap:14}}>
              <label style={labelBase} htmlFor="f-title">Item name<input id="f-title" ref={firstRef} style={fieldBase} placeholder="e.g. Office chair, birthday gift…" value={form.title} onChange={e=>set("title",e.target.value)} aria-required="true"/></label>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                <label style={labelBase} htmlFor="f-cost">Cost (USD)<input id="f-cost" type="number" min="0" step="0.01" style={fieldBase} placeholder="0.00" value={form.cost} onChange={e=>set("cost",e.target.value)} aria-required="true"/></label>
                <label style={labelBase} htmlFor="f-priority">Priority<select id="f-priority" style={fieldBase} value={form.priority} onChange={e=>set("priority",e.target.value as Priority)}>{PRIORITIES.map(p=><option key={p}>{p}</option>)}</select></label>
              </div>
              <label style={labelBase} htmlFor="f-category">Budget category<select id="f-category" style={fieldBase} value={form.categoryId} onChange={e=>set("categoryId",e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.group} — {c.name}</option>)}</select></label>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
                <label style={labelBase} htmlFor="f-month">Month to fund<select id="f-month" style={fieldBase} value={form.month} onChange={e=>set("month",e.target.value)}>{MONTHS.map(m=><option key={m}>{m}</option>)}</select></label>
                <label style={labelBase} htmlFor="f-source">Store / source<select id="f-source" style={fieldBase} value={form.source} onChange={e=>set("source",e.target.value)}>{SOURCES.map(s=><option key={s}>{s}</option>)}</select></label>
              </div>
              <label style={labelBase} htmlFor="f-url">Product URL <span style={{fontWeight:400,color:"#64748b"}}>(optional)</span><input id="f-url" type="url" style={fieldBase} placeholder="Paste Amazon, eBay, or any product link…" value={form.url} onChange={e=>set("url",e.target.value)}/></label>
              <label style={labelBase} htmlFor="f-notes">Notes <span style={{fontWeight:400,color:"#64748b"}}>(optional)</span><input id="f-notes" style={fieldBase} placeholder="Needed by June 14th…" value={form.notes} onChange={e=>set("notes",e.target.value)}/></label>
              <button onClick={()=>valid&&onSave(form)} disabled={!valid} aria-disabled={!valid} {...focusRing()} style={{marginTop:4,padding:"14px",borderRadius:10,border:"2px solid transparent",background:valid?"#f59e0b":"#1e293b",color:valid?"#000":"#4b5563",fontWeight:700,fontSize:16,cursor:valid?"pointer":"not-allowed",fontFamily:"inherit"}}>{initial?.title?"Save changes":"Add to plan"}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════
   MAIN APP
══════════════════════════════════════════ */
export default function App() {
  const [income,       setIncome]      = useState(0);
  const [viewMonth,    setViewMonth]   = useState(currentMonthName);
  const [categories,   setCategories]  = useState<Category[]>(DEFAULT_CATEGORIES);
  const [wishlist,     setWishlist]    = useState<WishItem[]>([]);
  const [showModal,    setShowModal]   = useState(false);
  const [showMgr,      setShowMgr]     = useState(false);
  const [editingItem,  setEditingItem] = useState<WishItem|null>(null);
  const [prefillCat,   setPrefillCat]  = useState<Category|null>(null);
  const [loading,      setLoading]     = useState(true);
  const [saveStatus,   setSaveStatus]  = useState<SaveStatus>("idle");
  const [groupAccents, setGroupAccents]= useState<Record<string,string>>({});
  const [mgrWarnings,  setMgrWarnings] = useState<string[]>([]);
  const saveTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const initialized=useRef(false);

  /* Load */
  useEffect(()=>{
    fetch("/.netlify/functions/load-data").then(r=>r.json()).then((data:Partial<AppData&{groupAccents:Record<string,string>}>)=>{
      if(data.income!==undefined) setIncome(data.income);
      if(data.categories?.length) setCategories(data.categories);
      if(data.wishlist?.length)   setWishlist(data.wishlist);
      if(data.groupAccents)       setGroupAccents(data.groupAccents);
    }).catch(()=>{}).finally(()=>setLoading(false));
  },[]);

  /* Debounced save */
  const persist=useCallback((payload:object)=>{
    if(saveTimer.current) clearTimeout(saveTimer.current);
    setSaveStatus("saving");
    saveTimer.current=setTimeout(()=>{
      fetch("/.netlify/functions/save-data",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)})
        .then(r=>{if(!r.ok)throw new Error();setSaveStatus("saved");})
        .catch(()=>setSaveStatus("error"))
        .finally(()=>setTimeout(()=>setSaveStatus("idle"),2500));
    },800);
  },[]);

  useEffect(()=>{
    if(!initialized.current){if(!loading)initialized.current=true;return;}
    persist({income,categories,wishlist,groupAccents});
  },[income,categories,wishlist,groupAccents]);

  const updateBudget=(id:string,budget:number)=>setCategories(cs=>cs.map(c=>c.id===id?{...c,budget}:c));

  const monthItems=useMemo(()=>wishlist.filter(i=>i.month===viewMonth),[wishlist,viewMonth]);
  const wishlistByCategory=useMemo(()=>monthItems.reduce<Record<string,WishItem[]>>((acc,item)=>{(acc[item.categoryId]||=[]).push(item);return acc;},{}),[monthItems]);
  const grouped=useMemo(()=>categories.reduce<Record<string,Category[]>>((acc,cat)=>{(acc[cat.group]||=[]).push(cat);return acc;},{}),[categories]);

  const budgetTotal=categories.reduce((s,c)=>s+c.budget,0);
  const plannedTotal=monthItems.reduce((s,i)=>s+i.cost,0);
  const unfunded=monthItems.filter(i=>!i.funded).reduce((s,i)=>s+i.cost,0);
  const leftover=income-budgetTotal-unfunded;
  const noIncome=income===0;

  const saveItem=(form:FormState)=>{
    if(editingItem) setWishlist(w=>w.map(i=>i.id===editingItem.id?{...i,...form,cost:Number(form.cost)}:i));
    else setWishlist(w=>[...w,{...form,id:uid(),cost:Number(form.cost),funded:false}]);
    closeModal();
  };
  const closeModal=()=>{setShowModal(false);setEditingItem(null);setPrefillCat(null);};
  const openAdd=(cat:Category)=>{setPrefillCat(cat);setEditingItem(null);setShowModal(true);};
  const openEdit=(item:WishItem)=>{setEditingItem(item);setPrefillCat(null);setShowModal(true);};
  const deleteItem=(id:string)=>setWishlist(w=>w.filter(i=>i.id!==id));
  const toggleFunded=(id:string)=>setWishlist(w=>w.map(i=>i.id===id?{...i,funded:!i.funded}:i));
  const moveItem=(id:string,month:string)=>setWishlist(w=>w.map(i=>i.id===id?{...i,month}:i));
  const duplicateItem=(item:WishItem)=>{
    const dup:WishItem={...item,id:uid(),funded:false,title:`${item.title} (copy)`};
    setWishlist(w=>[...w,dup]);
    setEditingItem(dup);
    setPrefillCat(null);
    setShowModal(true);
  };

  const handleMgrSave=(cats:Category[],wl:WishItem[],warns:string[])=>{
    setCategories(cats);
    setWishlist(wl);
    setMgrWarnings(warns);
    setShowMgr(false);
  };

  const modalInitial:FormState|null=editingItem
    ?{...editingItem,cost:String(editingItem.cost)}
    :prefillCat
    ?{title:"",cost:"",source:"Amazon",url:"",categoryId:prefillCat.id,month:viewMonth,priority:"Want",notes:""}
    :null;

  function StatCard({label,value,sub,accent,muted}:{label:string;value:string;sub:string;accent:string;muted?:boolean}){
    return(
      <div role="region" aria-label={`${label}: ${value}`} style={{background:"#0f172a",border:`2px solid ${accent}55`,borderRadius:12,padding:"16px 18px",flex:1,minWidth:120}}>
        <div style={{fontSize:12,color:"#94a3b8",fontWeight:700,letterSpacing:"0.07em",textTransform:"uppercase"}}>{label}</div>
        <div style={{fontSize:22,fontWeight:800,color:muted?"#334155":accent,fontFamily:"monospace",marginTop:6}}>{value}</div>
        <div style={{fontSize:12,color:"#475569",marginTop:4}}>{sub}</div>
      </div>
    );
  }

  if(loading) return (
    <div style={{minHeight:"100vh",background:"#060912",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16}}>
      <Loader size={32} color="#f59e0b" style={{animation:"spin 1s linear infinite"}}/>
      <p style={{color:"#475569",fontSize:15,margin:0}}>Loading your budget…</p>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  return (
    <div style={{minHeight:"100vh",background:"#060912",color:"#e2e8f0",fontFamily:"system-ui,-apple-system,sans-serif"}}>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
      <SkipLink/>

      <header style={{borderBottom:"2px solid #1e293b",padding:"20px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
        <div>
          <p style={{margin:0,fontSize:12,color:"#64748b",fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase"}}>Proactive budget planner</p>
          <h1 style={{margin:"4px 0 0",fontSize:24,fontWeight:800,background:"linear-gradient(90deg,#f59e0b,#fb923c)",WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"}}>Future Purchase Planner</h1>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <SaveIndicator status={saveStatus}/>
          <label htmlFor="income-input" style={{display:"flex",alignItems:"center",gap:8,background:"#0f172a",border:`2px solid ${noIncome?"#92400e":"#334155"}`,borderRadius:10,padding:"8px 14px",cursor:"text"}}>
            <DollarSign size={16} color="#f59e0b" aria-hidden="true"/>
            <span style={{position:"absolute",left:-9999}}>Monthly income</span>
            <input id="income-input" type="number" aria-label="Monthly income in dollars" value={income||""} placeholder="Enter income"
              onChange={e=>setIncome(Number(e.target.value))}
              style={{background:"none",border:"none",color:noIncome?"#92400e":"#fbbf24",fontWeight:700,fontSize:16,outline:"none",width:110,fontFamily:"monospace"}}
            />
            <span aria-hidden="true" style={{fontSize:12,color:"#64748b"}}>/ mo</span>
          </label>
          <label htmlFor="month-select" style={{display:"flex",alignItems:"center",gap:8,background:"#0f172a",border:"2px solid #334155",borderRadius:10,padding:"8px 14px",cursor:"pointer"}}>
            <Calendar size={16} color="#60a5fa" aria-hidden="true"/>
            <span style={{position:"absolute",left:-9999}}>View month</span>
            <select id="month-select" aria-label="Select month to view" value={viewMonth} onChange={e=>setViewMonth(e.target.value)}
              style={{background:"none",border:"none",color:"#60a5fa",fontWeight:700,fontSize:15,outline:"none",cursor:"pointer",fontFamily:"inherit"}}
            >{MONTHS.map(m=><option key={m} style={{background:"#0f172a"}}>{m}</option>)}</select>
          </label>
          <button onClick={()=>setShowMgr(true)} aria-label="Manage budget categories" {...focusRing()}
            style={{display:"flex",alignItems:"center",gap:7,padding:"10px 14px",borderRadius:10,border:"2px solid #334155",background:"#0f172a",color:"#94a3b8",fontWeight:600,fontSize:14,cursor:"pointer",fontFamily:"inherit"}}
          ><Settings size={15} aria-hidden="true"/> Budgets</button>
          <button onClick={()=>{setEditingItem(null);setPrefillCat(null);setShowModal(true);}} aria-label="Add a new planned purchase" {...focusRing()}
            style={{display:"flex",alignItems:"center",gap:8,padding:"11px 18px",borderRadius:10,border:"2px solid transparent",background:"#f59e0b",color:"#000",fontWeight:700,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}
          ><Plus size={16} aria-hidden="true"/> Add purchase</button>
        </div>
      </header>

      <main id="main-content">
        {mgrWarnings.length>0&&(
          <div role="status" aria-live="polite" style={{margin:"16px 16px 0",padding:"12px 16px",background:"#1a1000",border:"2px solid #92400e",borderRadius:12,display:"flex",alignItems:"flex-start",gap:10}}>
            <AlertCircle size={18} color="#fbbf24" style={{flexShrink:0,marginTop:2}}/>
            <div>
              {mgrWarnings.map((w,i)=><p key={i} style={{margin:0,fontSize:13,color:"#fcd34d"}}>{w}</p>)}
              <button onClick={()=>setMgrWarnings([])} style={{marginTop:6,background:"none",border:"none",color:"#92400e",fontSize:12,cursor:"pointer",padding:0,fontFamily:"inherit"}}>Dismiss</button>
            </div>
          </div>
        )}
        {noIncome&&(
          <div role="note" style={{margin:"20px 16px 0",padding:"16px 20px",background:"#0f172a",border:"2px solid #92400e",borderRadius:12,display:"flex",alignItems:"flex-start",gap:12}}>
            <DollarSign size={20} color="#f59e0b" aria-hidden="true" style={{flexShrink:0,marginTop:2}}/>
            <div>
              <p style={{margin:"0 0 4px",fontSize:15,fontWeight:700,color:"#fbbf24"}}>Start by entering your monthly income</p>
              <p style={{margin:0,fontSize:13,color:"#92400e"}}>Type your take-home pay into the income field above.</p>
            </div>
          </div>
        )}
        <section aria-label="Budget summary" style={{padding:"20px 16px",display:"flex",gap:10,flexWrap:"wrap"}}>
          <StatCard label="Income"   value={noIncome?"—":fmt(income)}         sub={noIncome?"Enter income above":"This month"}               accent="#f59e0b" muted={noIncome}/>
          <StatCard label="Budgeted" value={fmt(budgetTotal)}                  sub="Recurring expenses"                                        accent="#8b5cf6"/>
          <StatCard label="Planned"  value={monthItems.length===0?"—":fmt(plannedTotal)} sub={monthItems.length===0?`Nothing in ${viewMonth}`:`${monthItems.length} item${monthItems.length!==1?"s":""}`} accent="#3b82f6" muted={monthItems.length===0}/>
          <StatCard label="Unfunded" value={unfunded===0?"—":fmt(unfunded)}    sub={unfunded===0?"Nothing planned yet":"Needs covering"}       accent="#f97316" muted={unfunded===0}/>
          <StatCard label={leftover<0?"Overplanned":"Leftover"} value={noIncome?"—":fmt(leftover)} sub={noIncome?"Set income to calculate":leftover<0?"Move wants to later month":"Available after plan"} accent={leftover<0&&!noIncome?"#ef4444":"#22c55e"} muted={noIncome}/>
        </section>
        {!noIncome&&leftover<0&&(
          <div role="alert" aria-live="assertive" style={{margin:"0 16px 16px",padding:"14px 16px",background:"#1a0505",border:"2px solid #991b1b",borderRadius:12,display:"flex",alignItems:"center",gap:10}}>
            <AlertTriangle size={20} color="#f87171" aria-hidden="true"/>
            <span style={{fontSize:14,color:"#fca5a5",fontWeight:600}}>Overplanned by {fmt(Math.abs(leftover))} — move "Want" or "Delay" items to a later month.</span>
          </div>
        )}
        {monthItems.length===0?(
          <div style={{margin:"0 16px 24px",padding:"40px 24px",background:"#0f172a",border:"2px dashed #1e293b",borderRadius:14,textAlign:"center"}}>
            <div aria-hidden="true" style={{marginBottom:16}}><ShoppingBag size={40} color="#334155"/></div>
            <p style={{margin:"0 0 8px",fontSize:18,fontWeight:700,color:"#475569"}}>Nothing planned for {viewMonth} yet</p>
            <p style={{margin:"0 0 24px",fontSize:14,color:"#334155",maxWidth:420,marginLeft:"auto",marginRight:"auto",lineHeight:1.6}}>Paste an Amazon share link or add items manually.</p>
            <button onClick={()=>{setEditingItem(null);setPrefillCat(null);setShowModal(true);}} {...focusRing()}
              style={{display:"inline-flex",alignItems:"center",gap:8,padding:"12px 24px",borderRadius:10,border:"2px solid transparent",background:"#f59e0b",color:"#000",fontWeight:700,fontSize:15,cursor:"pointer",fontFamily:"inherit"}}
            ><Plus size={16} aria-hidden="true"/> Add first purchase</button>
          </div>
        ):(
          <section aria-label={`All planned purchases for ${viewMonth}`} style={{margin:"0 16px 20px",padding:16,background:"#0f172a",border:"2px solid #1e293b",borderRadius:14}}>
            <h2 style={{margin:"0 0 12px",fontSize:13,color:"#64748b",fontWeight:700,letterSpacing:"0.07em",textTransform:"uppercase"}}>{viewMonth} — all planned purchases</h2>
            <ul style={{listStyle:"none",margin:0,padding:0,display:"flex",flexWrap:"wrap",gap:8}} role="list">
              {monthItems.map(item=>{
                const cat=categories.find(c=>c.id===item.categoryId);
                return(
                  <li key={item.id}>
                    <button onClick={()=>openEdit(item)} aria-label={`Edit ${item.title}, ${fmt(item.cost)}, ${item.priority}${cat?`, in ${cat.name}`:""}`} {...focusRing()}
                      style={{display:"flex",alignItems:"center",gap:6,padding:"7px 14px",background:item.funded?"#052e16":"#1e293b",border:`2px solid ${PRIORITY_COLOR[item.priority]}88`,borderRadius:20,cursor:"pointer",fontFamily:"inherit",outline:"none"}}
                    >
                      <span aria-hidden="true" style={{width:8,height:8,borderRadius:"50%",background:PRIORITY_COLOR[item.priority],flexShrink:0}}/>
                      <span style={{fontSize:13,fontWeight:600,color:item.funded?"#4ade80":"#f1f5f9"}}>{item.title}</span>
                      <span style={{fontSize:13,color:"#fbbf24",fontFamily:"monospace"}}>{fmt(item.cost)}</span>
                      {cat&&<span aria-hidden="true" style={{fontSize:11,color:"#64748b"}}>· {cat.name}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <div style={{padding:"0 16px 48px",display:"flex",flexDirection:"column",gap:14}}>
          {Object.entries(grouped).map(([group,cats])=>(
            <GroupBlock key={group} group={group} cats={cats} wishlistByCategory={wishlistByCategory}
              onAddClick={openAdd} onToggle={toggleFunded} onDelete={deleteItem} onEdit={openEdit}
              onBudgetUpdate={updateBudget} onMove={moveItem} onDuplicate={duplicateItem}
              accentOverride={groupAccents[group]}
            />
          ))}
        </div>
      </main>

      {showModal&&<ItemModal categories={categories} initial={modalInitial} onSave={saveItem} onClose={closeModal}/>}
      {showMgr&&<BudgetManager categories={categories} wishlist={wishlist} onClose={()=>setShowMgr(false)} onSave={handleMgrSave}/>}
    </div>
  );
}