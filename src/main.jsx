import React,{useCallback,useEffect,useMemo,useRef,useState}from'react';import{createRoot}from'react-dom/client';import{ArrowUpRight,ArrowDownRight,ArrowClockwise,BookmarkSimple,CaretDown,ClockCounterClockwise,Command,Fire,MagnifyingGlass,SlidersHorizontal,X}from'@phosphor-icons/react';import'./style.css';import VideoStudio from './VideoStudio.jsx';import NET from'vanta/dist/vanta.net.min';import*as THREE from'three';
const CHAINS=[{id:'8453',name:'Base',mark:'B',tone:'base'}],pick=(o,k,f=null)=>{for(const x of k)if(o?.[x]!=null&&o[x]!=='')return o[x];return f},num=v=>v==null||v===''?null:Number.isFinite(Number(v))?Number(v):null;
function cash(v){let n=num(v);if(n===null)return'—';let a=Math.abs(n);return'$'+(a>=1e9?(n/1e9).toFixed(2)+'B':a>=1e6?(n/1e6).toFixed(2)+'M':a>=1e3?(n/1e3).toFixed(1)+'K':a>=1?n.toLocaleString('en-US',{maximumFractionDigits:2}):n.toLocaleString('en-US',{maximumSignificantDigits:3}))}
function pct(v){let n=num(v);return n===null?'—':(n>0?'+':'')+n.toFixed(2)+'%'}function shortAddr(v){return v?v.slice(0,6)+'…'+v.slice(-4):'—'}function ago(v){if(!v)return'Recently';let t=typeof v==='number'?v*(v<1e12?1000:1):Date.parse(v);if(!Number.isFinite(t))return'Recently';let m=Math.max(0,Math.floor((Date.now()-t)/6e4));return m<60?m+'m ago':m<1440?Math.floor(m/60)+'h ago':Math.floor(m/1440)+'d ago'}
function imageOf(...items){for(const o of items){if(!o)continue;const meta=o.metadata&&typeof o.metadata==="object"?o.metadata:{};const v=pick(o,['img_url','imgUrl','image_url','imageUrl','token_image','tokenImage','logo_url','logoUrl','logoURI','image','logo'],pick(meta,['image','image_url','imageUrl','image_uri','imageUri','media','img_url'],null));if(typeof v==="string"&&v.trim()){let url=v.trim();if(url.startsWith("ipfs://"))url="https://www.clanker.world/ipfs/"+url.slice(7).replace(/^ipfs\//,"");if(url.startsWith("ar://"))url="https://arweave.net/"+url.slice(5);return url}if(v&&typeof v==="object"){const nested=pick(v,['url','uri','src'],null);if(typeof nested==="string")return nested}}return''}
function norm(r,i=0,related=null){
 const t=r?.token||r?.tokenData||r||{},a=r?.attributes||r?.pool?.attributes||{},m=r?.market||r?.marketData||r?.poolMarketData||t?.market||{},rel=r?.relationships?.base_token?.data;
 const linked=related?.get?.(rel?.id)||{},ta=linked?.attributes||{};
 const relId=String(rel?.id||'');
 const idAddress=(relId.match(/0x[a-fA-F0-9]{40}/)||[])[0]||'';
 const address=pick(t,['tokenAddress','address','contractAddress','token_address','contract_address'],pick(r,['tokenAddress','address','contractAddress'],pick(ta,['address','token_address','tokenAddress'],idAddress)));
 const symbol=pick(t,['symbol','ticker','tokenSymbol','token_symbol'],pick(r,['symbol','ticker','tokenSymbol','token_symbol'],pick(ta,['symbol','ticker','tokenSymbol','token_symbol'],'TOKEN')));
 const changes=a.price_change_percentage||a.priceChangePercentage||{};
 const volumes=a.volume_usd||a.volumeUsd||{};
 const tx=a.transactions||{};
 const deployed=pick(t,['deployedAt','createdAt','timestamp'],pick(a,['pool_created_at','created_at'],pick(r,['deployedAt','createdAt','timestamp'],null)));
 return {id:address||r?.id||symbol+i,address,symbol,name:pick(t,['name','tokenName','token_name'],pick(r,['name','tokenName','token_name'],pick(ta,['name','tokenName','token_name'],symbol))),image:imageOf(t,r,ta),
 price:pick(m,['priceUsd','priceUSD','price','tokenPrice'],pick(r,['priceUsd','priceUSD','price'],pick(t,['priceUsd','price'],pick(a,['base_token_price_usd','token_price_usd'],null)))),
 change:pick(m,['priceChange24h','priceChange24hPercent','change24h','change24hPercent'],pick(r,['priceChange24h','priceChange24hPercent','change24h'],pick(changes,['h24','24h'],null))),
 change1h:pick(changes,['h1','1h'],null),change4h:pick(changes,['h4','4h'],null),change12h:pick(changes,['h12','12h'],null),change24h:pick(changes,['h24','24h'],pick(r,['priceChange24h','priceChange24hPercent'],null)),
 volume:pick(m,['volume24h','volume24hUsd','volumeUSD24h','volume'],pick(r,['volume24h','volume24hUsd','volumeUSD24h'],pick(volumes,['h24','24h'],null))),
 liquidity:pick(m,['liquidity','liquidityUsd','liquidityUSD'],pick(r,['liquidity','liquidityUsd'],pick(a,['reserve_in_usd','liquidity_usd'],null))),
 cap:pick(m,['marketCap','marketCapUsd','fdv','fdvUsd'],pick(r,['marketCap','marketCapUsd','fdv'],pick(a,['market_cap_usd','fdv_usd'],null))),
 deployed,chainId:String(pick(t,['chainId','chain_id'],pick(r,['chainId','chain_id'],pick(a,['chain_id'], '8453')))),poolAddress:pick(a,['address'],''),transactions24h:tx.h24||null
 };
}
function list(p){if(Array.isArray(p))return p;for(let k of['tokens','results','items','data','trending','pools']){if(Array.isArray(p?.[k]))return p[k];if(Array.isArray(p?.data?.[k]))return p.data[k];if(Array.isArray(p?.data?.data?.[k]))return p.data.data[k]}return[]}
function trendingList(payload){
 const root=payload?.data&& !Array.isArray(payload.data)?payload.data:payload;
 const rows=list(root);
 const included=Array.isArray(root?.included)?root.included:Array.isArray(payload?.included)?payload.included:[];
 const related=new Map(included.map(x=>[x.id,x]));
 return rows.map((x,i)=>{
  const token=x?.token||x?.tokenData||x?.token_data||x?.baseToken||x?.base_token||{};
  const attrs=x?.attributes||x?.pool?.attributes||{};
  const rel=x?.relationships?.base_token?.data;
  const linked=related.get(rel?.id)||{};
  const ta=linked.attributes||{};
  const relAddress=(String(rel?.id||'').match(/0x[a-fA-F0-9]{40}/)||[])[0]||'';
  const address=pick(token,['address','tokenAddress','token_address','contractAddress','contract_address'],pick(x,['address','tokenAddress','token_address','contractAddress','contract_address'],pick(ta,['address','token_address','tokenAddress','contract_address'],relAddress)));
  const symbol=pick(token,['symbol','ticker','tokenSymbol','token_symbol'],pick(x,['symbol','ticker','tokenSymbol','token_symbol'],pick(ta,['symbol','ticker','tokenSymbol','token_symbol'],'')));
  const name=pick(token,['name','tokenName','token_name'],pick(x,['name','tokenName','token_name'],pick(ta,['name','tokenName','token_name'],symbol)));
  const poolChain=String(x?.id||'').split('_')[0]||'8453';
  return norm({...x,token:{...token,address,symbol,name,chainId:pick(token,['chainId','chain_id'],pick(ta,['chain_id'],poolChain))}},i,related);
 }).filter(x=>/^0x[a-fA-F0-9]{40}$/.test(x.address||''));
}
function Mark({t,size=''}){return <span className={'token-mark '+size}>{t.image&&<img src={t.image} alt="" aria-hidden="true" loading="lazy" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.nextElementSibling.style.display='grid'}}/>}<span style={{display:t.image?'none':'grid'}}>{(t.symbol||'?')[0]}</span></span>}
function App(){
 const [tokens,setTokens]=useState([]);
 const [feedStatus,setFeedStatus]=useState('LOADING TOKEN DATA');
 useEffect(()=>{let live=true;fetch('/api/dashboard?chainId=8453').then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'Feed unavailable');return d}).then(d=>{if(live){setTokens(trendingList(d.trending));setFeedStatus('CLANKER DATA READY')}}).catch(()=>{if(live)setFeedStatus('VIDEO EDITOR READY · TOKEN FEED UNAVAILABLE')});return()=>{live=false}},[]);
 return <main className="clankshort-app"><header className="clankshort-topbar"><a className="brand" href="/" aria-label="ClankShort home"><span className="brand-symbol"><i/><i/><i/></span><span>clank<span className="brand-light">short</span></span></a><span className="clankshort-status"><i className="live-dot"/> {feedStatus}</span></header><VideoStudio tokens={tokens}/></main>;
}
createRoot(document.getElementById('root')).render(<App/>);
