import React,{useEffect,useState}from'react';

function inspect(){
 const nav=typeof navigator!=='undefined'?navigator:{};
 const win=typeof window!=='undefined'?window:{};
 const storage=nav.storage||{};
 return [
  {name:'WebGPU',ok:Boolean(nav.gpu),detail:'GPU effects and compositing'},
  {name:'WebCodecs',ok:Boolean(win.VideoDecoder&&win.VideoEncoder),detail:'Frame-accurate decode and export'},
  {name:'Local project storage',ok:Boolean(storage.getDirectory),detail:'Origin Private File System (OPFS)'},
  {name:'Workspace folder access',ok:Boolean(win.showDirectoryPicker),detail:'Open and save a local workspace'},
  {name:'AudioWorklet',ok:Boolean(win.AudioWorkletNode),detail:'Low-latency audio processing'}
 ];
}

export default function FreeCutReadiness(){
 const [features,setFeatures]=useState([]);
 useEffect(()=>{setFeatures(inspect());},[]);
 const supported=features.filter(x=>x.ok).length;
 return <details className="cs-engine-readiness">
  <summary><span className="cs-engine-readiness-dot"/><span>EDITOR ENGINE COMPATIBILITY</span><strong>{features.length?supported+'/'+features.length+' APIs':'CHECKING'}</strong></summary>
  <div className="cs-engine-readiness-body">
   <p>FreeCut uses modern browser media and storage APIs. This check helps identify which parts of its engine this browser can run.</p>
   {features.map(item=><div className="cs-engine-feature" key={item.name}><span className={item.ok?'is-supported':'is-missing'}>{item.ok?'✓':'—'}</span><span><b>{item.name}</b><small>{item.detail}</small></span><em>{item.ok?'AVAILABLE':'UNAVAILABLE'}</em></div>)}
   <small className="cs-engine-readiness-note">A browser capability check only. The FreeCut engine is not yet connected to this editor.</small>
  </div>
 </details>
}
