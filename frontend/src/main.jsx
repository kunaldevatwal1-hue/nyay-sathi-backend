import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './styles.css';

let accessToken='';
const api=async(path,options={},retry=true)=>{
 const response=await fetch(path,{...options,credentials:'include',headers:{...(options.body instanceof FormData?{}:{'content-type':'application/json'}),...(accessToken?{authorization:`Bearer ${accessToken}`}:{})}});
 if(response.status===401&&retry&&!path.startsWith('/api/auth/login')){
   const refreshed=await fetch('/api/auth/refresh',{method:'POST',credentials:'include'});
   if(refreshed.ok){
     accessToken=(await refreshed.json()).token;
     return api(path,options,false);
   }
 }
 if(!response.ok)throw new Error((await response.json().catch(()=>({message:'Request failed'}))).message||'Request failed');
 return response.status===204?null:response.json();
};

function Login({onLogin}){
 const[email,setEmail]=useState('');const[password,setPassword]=useState('');const[error,setError]=useState('');
 const submit=async(e)=>{e.preventDefault();setError('');try{const r=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})});accessToken=r.token;onLogin()}catch(e){setError(e.message)}};
 return <main className="login"><section><h1>Nyay Sathi</h1><p>न्याय साथी | Legal practice workspace</p><form onSubmit={submit}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<div className="error">{error}</div>}<button>Sign in</button></form></section></main>;
}

function App(){
 const[token,setToken]=useState(accessToken);const[view,setView]=useState('cases');
 const[cases,setCases]=useState([]);const[templates,setTemplates]=useState([]);const[selectedCase,setSelectedCase]=useState(null);const[selectedTemplate,setSelectedTemplate]=useState(null);const[draft,setDraft]=useState(null);const[html,setHtml]=useState('');const[files,setFiles]=useState([]);const[message,setMessage]=useState('');
 useEffect(()=>{if(token){api('/api/cases').then(setCases).catch(()=>{});api('/api/templates').then(setTemplates).catch(()=>{})}},[token]);
 if(!token)return <Login onLogin={()=>setToken(accessToken)}/>;
 const createDraft=async()=>{if(!selectedCase||!selectedTemplate)return setMessage('Select a case and template');try{const d=await api('/api/drafts',{method:'POST',body:JSON.stringify({case_id:selectedCase.id,template_id:selectedTemplate.id,title:selectedTemplate.name})});setDraft(d);setView('draft')}catch(e){setMessage(e.message)}};
 const generate=async()=>{try{const r=await api(`/api/drafts/${draft.id}/generate`,{method:'POST'});setDraft({...draft,...r});setHtml(r.html);setMessage('Draft ready for review')}catch(e){setMessage(e.message)}};
 const render=async()=>{try{await api(`/api/drafts/${draft.id}/render`,{method:'POST'});setMessage('PDF and DOCX rendered')}catch(e){setMessage(e.message)}};
 const approve=async()=>{try{const r=await api(`/api/drafts/${draft.id}/approve`,{method:'POST'});setDraft({...draft,...r});setMessage('Document approved')}catch(e){setMessage(e.message)}};
 const upload=async()=>{if(!selectedCase||!files.length)return;const fd=new FormData();[...files].forEach(f=>fd.append('files',f));try{await api(`/api/cases/${selectedCase.id}/documents`,{method:'POST',body:fd});setMessage('Supporting documents uploaded')}catch(e){setMessage(e.message)}};
 return <div className="app"><header><strong>Nyay Sathi</strong><nav><button onClick={()=>setView('cases')}>Cases</button><button onClick={()=>setView('templates')}>Templates</button><button onClick={()=>setView('wizard')}>New document</button> </nav><button className="logout" onClick={async()=>{await api('/api/auth/logout',{method:'POST'}).catch(()=>{});accessToken='';setToken(null)}}>Sign out</button></header>
 <main>{message&&<div className="notice">{message}</div>}
 {view==='cases'&&<section><h1>Cases</h1><div className="grid">{cases.map(c=><button key={c.id} className="card" onClick={()=>{setSelectedCase(c);setView('wizard')}}><b>{c.case_number}</b><span>{c.court_name}</span><small>{c.case_status}</small></button>)}</div></section>}
 {view==='templates'&&<section><h1>Template library</h1><div className="grid">{templates.map(t=><button key={t.id} className="card" onClick={()=>{setSelectedTemplate(t);setView('wizard')}}><b>{t.name}</b><span>{t.category||'General'}</span><small>{t.approval_status}</small></button>)}</div></section>}
 {view==='wizard'&&<section><h1>Generate document</h1><div className="wizard"><label><b>1. Select case</b><select value={selectedCase?.id||''} onChange={e=>setSelectedCase(cases.find(c=>c.id===Number(e.target.value)))}><option value="">Choose case</option>{cases.map(c=><option key={c.id} value={c.id}>{c.case_number}</option>)}</select></label><label><b>2. Select template</b><select value={selectedTemplate?.id||''} onChange={e=>setSelectedTemplate(templates.find(t=>t.id===Number(e.target.value)))}><option value="">Choose template</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label><b>3. Supporting documents</b><input type="file" multiple accept=".pdf,.docx,.jpg,.jpeg,.png" onChange={e=>setFiles(e.target.files)}/><button onClick={upload}>Upload</button></label><button className="primary" onClick={createDraft}>Create draft</button></div></section>}
 {view==='draft'&&draft&&<section><h1>Document draft</h1><div className="editor"><textarea value={html||draft.rendered_html||''} onChange={e=>setHtml(e.target.value)} placeholder="Generate to create editable content"/><div className="actions"><button onClick={generate}>Generate</button><button onClick={render}>Render PDF / DOCX</button><button className="primary" onClick={approve}>Approve</button></div></div>{draft.state==='APPROVED'&&<div className="downloads"><a href={`/api/drafts/${draft.id}/download?format=pdf`} target="_blank">Download PDF</a><a href={`/api/drafts/${draft.id}/download?format=docx`}>Download DOCX</a></div>}<div className="state">State: {draft.state}</div></section>}
 </main></div>;
}
createRoot(document.getElementById('root')).render(<App/>);
