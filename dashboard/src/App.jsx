import React,{useEffect,useState}from'react';
import {LayoutDashboard, Bot, Users, Send, Images, ClipboardList, Shield, LogOut, X, RefreshCw, Menu, Activity, Plus, ArrowUpRight, UserRound, KeyRound, MessageSquare, Radio, Workflow, Link2, Film, PlayCircle, Code2, Database} from 'lucide-react';
const API=import.meta.env.VITE_API_URL||'';
export default function App(){const[token,setToken]=useState(localStorage.getItem('hub_token')||'');
const[page,setPage]=useState('dashboard');
const[menuOpen,setMenuOpen]=useState(false);
const[authTabRecover,setAuthTabRecover]=useState(!!new URLSearchParams(window.location.hash.slice(1)).get('reset_token'));
const[data,setData]=useState({});
const[err,setErr]=useState('');
const[loading,setLoading]=useState(false);
const[health,setHealth]=useState('checking');
const[currentAdmin,setCurrentAdmin]=useState(null);
const[lastUpdated,setLastUpdated]=useState(null);
const[login,setLogin]=useState({username:'admin',password:''});
const[passwordForm,setPasswordForm]=useState({current_password:'',new_password:'',confirm_password:''});
const[passwordMessage,setPasswordMessage]=useState('');
const[passwordBusy,setPasswordBusy]=useState(false);
const[otp,setOtp]=useState('');
const[recovery,setRecovery]=useState('');
const[resetToken,setResetToken]=useState(new URLSearchParams(window.location.hash.slice(1)).get('reset_token')||'');
const[resetPassword,setResetPassword]=useState('');
const[verifyToken,setVerifyToken]=useState(new URLSearchParams(window.location.hash.slice(1)).get('verify_recovery')||'');
const[verifyMessage,setVerifyMessage]=useState('');
const[backupCodes,setBackupCodes]=useState([]);
const[backupCodeOtp,setBackupCodeOtp]=useState('');
const[recoveryStatus,setRecoveryStatus]=useState(null);
const[twofaStatus,setTwofaStatus]=useState(null);
const[admins,setAdmins]=useState([]);
const[recoveryEmail,setRecoveryEmail]=useState('');
const[adminForm,setAdminForm]=useState({username:'',password:'',role:'operator',recovery_email:''});
const[twofa,setTwofa]=useState({secret:'',uri:'',code:''});
const[schedule,setSchedule]=useState('');
const[mediaId,setMediaId]=useState('');
const[bot,setBot]=useState({name:'',token:''});
const[chatForm,setChatForm]=useState({bot_id:'',chat_id:'1006015662083'});
const[mtprotoForm,setMtprotoForm]=useState({phone:'',code:'',password:'',title:'',about:'',kind:'group'});
const[mtprotoPhase,setMtprotoPhase]=useState('phone');
const[mtprotoStatus,setMtprotoStatus]=useState({authorized:false,chats:[]});
const[mtprotoMessage,setMtprotoMessage]=useState('');
const[mtprotoBusy,setMtprotoBusy]=useState(false);
const[mtprotoQrLink,setMtprotoQrLink]=useState('');
const[videoSources,setVideoSources]=useState([]);
const[videoCatalog,setVideoCatalog]=useState({sources:[],total:0});
const[videoView,setVideoView]=useState('all');
const[selectedVideo,setSelectedVideo]=useState(null);
const[developerKeys,setDeveloperKeys]=useState([]);
const[apiKeyName,setApiKeyName]=useState('External Video App');
const[createdApiKey,setCreatedApiKey]=useState('');
const[apiKeyBusy,setApiKeyBusy]=useState(false);
const[videoHistoryBusy,setVideoHistoryBusy]=useState(false);
const[videoScanProgress,setVideoScanProgress]=useState('');
const[scanSourceSelection,setScanSourceSelection]=useState([]);
const[videoSearch,setVideoSearch]=useState(()=>localStorage.getItem('hub_video_search')||'');
const[videoSourceFilter,setVideoSourceFilter]=useState(()=>localStorage.getItem('hub_video_source_filter')||'all');
const[videoFavoritesOnly,setVideoFavoritesOnly]=useState(()=>localStorage.getItem('hub_video_favorites_only')==='true');
const[videoFavorites,setVideoFavorites]=useState(()=>{try{return JSON.parse(localStorage.getItem('hub_video_favorites')||'[]')}catch{return []}});

const[videoBusy,setVideoBusy]=useState(false);
const[archiveJobs,setArchiveJobs]=useState([]);
const[archiveSource,setArchiveSource]=useState('');
const[archiveMessage,setArchiveMessage]=useState('');
const[archiveFile,setArchiveFile]=useState(null);
const[archiveProgress,setArchiveProgress]=useState(0);
const[archiveBusy,setArchiveBusy]=useState(false);
const[archiveUploadId,setArchiveUploadId]=useState(()=>localStorage.getItem('hub_r2_upload_id')||'');
const[workflowForm,setWorkflowForm]=useState({name:'',trigger:'new_subscriber',instruction:''});
const[workflowOutput,setWorkflowOutput]=useState({});
const[workflows,setWorkflows]=useState([]);
const[c,setC]=useState({bot_id:'',title:'',message:''});
async function req(path,opts={}){let h={...(opts.body instanceof FormData?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})};
let r=await fetch(API+path,{...opts,headers:h});
let j=await r.json().catch(()=>({}));
if(!r.ok)throw Error(j.detail||'Yêu cầu thất bại');
return j}
async function downloadMedia(id,filename){try{let r=await fetch(API+'/v1/media/'+id+'/download',{headers:{Authorization:'Bearer '+token}});
if(!r.ok){let j=await r.json().catch(()=>({}));
throw Error(j.detail||'Không tải được file')}let blob=await r.blob();
let url=URL.createObjectURL(blob);
let a=document.createElement('a');
a.href=url;
a.download=filename||'media';
document.body.appendChild(a);
a.click();
a.remove();
URL.revokeObjectURL(url)}catch(e){setErr(e.message)}}async function loadAdmins(){try{setAdmins(await req('/v1/admins'))}catch(e){setErr(e.message)}}
async function loadDeveloperKeys(){try{setDeveloperKeys(await req('/v1/developer-keys'))}catch(e){setErr(e.message)}}async function load(){if(!token)return;
setLoading(true);
const keys=['dashboard','bots','users','campaigns','media','audit','chats','workflows'];
try{
const results=await Promise.allSettled(keys.map(k=>req('/v1/'+k)));
const next={...data};const failed=[];
results.forEach((result,i)=>{if(result.status==='fulfilled')next[keys[i]]=result.value;else failed.push(keys[i])});
setData(next);setLastUpdated(new Date());
setErr(failed.length?'Không tải được: '+failed.join(', ')+'. Hãy thử làm mới.':'');
}catch(e){setErr(e.message)}finally{setLoading(false)}}
async function checkHealth(){try{let r=await fetch(API+'/health');if(!r.ok)throw Error('API không phản hồi');let j=await r.json();setHealth(j.status==='ok'?'online':'offline')}catch(e){setHealth('offline')}}
async function loadCurrentAdmin(){if(!token)return;try{setCurrentAdmin(await req('/v1/auth/me'))}catch{setCurrentAdmin(null)}}
useEffect(()=>{load();checkHealth();loadCurrentAdmin()},[token]);
useEffect(()=>{if(token&&(page==='chats'||page==='videos'))runMtproto('status')},[token,page]);
useEffect(()=>{if(!token||page!=='chats'||(mtprotoPhase!=='qr'&&mtprotoPhase!=='password'))return;const timer=setInterval(()=>runMtproto('auth/qr/status'),3000);return()=>clearInterval(timer)},[token,page,mtprotoPhase]);
useEffect(()=>{if(token&&page==='admins')loadAdmins()},[token,page]);
useEffect(()=>{if(token&&page==='api-docs')loadDeveloperKeys()},[token,page]);
useEffect(()=>{if(token&&page==='archive'){loadVideoSources();loadArchiveJobs();if(!videoCatalog.total)syncVideoCatalog()}},[token,page]);
useEffect(()=>{if(token&&page==='videos'){loadVideoSources();}},[token,page]);
useEffect(()=>{if(token&&page==='all-videos'){loadVideoSources();runMtproto('status');if(!videoCatalog.total)syncVideoCatalog()}},[token,page]);
useEffect(()=>{localStorage.setItem('hub_video_favorites',JSON.stringify(videoFavorites))},[videoFavorites]);
useEffect(()=>{localStorage.setItem('hub_video_search',videoSearch)},[videoSearch]);
useEffect(()=>{localStorage.setItem('hub_video_source_filter',videoSourceFilter)},[videoSourceFilter]);
useEffect(()=>{localStorage.setItem('hub_video_favorites_only',String(videoFavoritesOnly))},[videoFavoritesOnly]);
async function loadVideoSources(){try{setVideoSources(await req('/v1/video-sources'));}catch(e){setErr(e.message)}}
async function loadArchiveJobs(){try{setArchiveJobs(await req('/v1/video-archive/jobs'));}catch(e){setErr(e.message)}}
async function uploadArchivePart(jobId,partNumber,blob,onProgress){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open('PUT',API+'/v1/video-archive/'+encodeURIComponent(jobId)+'/part?part_number='+partNumber);
  xhr.setRequestHeader('Authorization','Bearer '+token);
  xhr.setRequestHeader('Content-Type',archiveFile.type||'application/octet-stream');
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(event.loaded)};
  xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText||'{}')}catch{}if(xhr.status>=200&&xhr.status<300)resolve(data);else reject(Error(data.detail||'Part '+partNumber+' tải thất bại'))};
  xhr.onerror=()=>reject(Error('Mạng bị gián đoạn ở part '+partNumber+'. Phiên tải đã được giữ để tiếp tục.'));
  xhr.ontimeout=()=>reject(Error('Part '+partNumber+' quá thời gian. Hãy bấm tiếp tục để thử lại.'));
  xhr.timeout=120000;
  xhr.send(blob);
 });
}
async function cancelArchiveUpload(){if(!archiveUploadId)return;try{await req('/v1/video-archive/'+encodeURIComponent(archiveUploadId)+'/abort',{method:'DELETE'});localStorage.removeItem('hub_r2_upload_id');setArchiveUploadId('');setArchiveProgress(0);await loadArchiveJobs();setErr('Đã hủy phiên tải lên.')}catch(e){setErr(e.message)}}
async function uploadArchiveVideo(e){
 e.preventDefault();
 if(!archiveFile||!archiveSource||!archiveMessage){setErr('Chọn nguồn, video và tệp cần lưu.');return}
 if(!window.confirm('Xác nhận video này do bạn sở hữu hoặc đã được chủ sở hữu cấp phép lưu trữ và phát trên website?'))return;
 setArchiveBusy(true);setArchiveProgress(0);setErr('');
 try{
  let jobId=archiveUploadId;
  let status;
  if(jobId){
   status=await req('/v1/video-archive/'+encodeURIComponent(jobId));
   if(status.source_id!==archiveSource||String(status.message_id)!==String(archiveMessage)||status.filename!==archiveFile.name||Number(status.size_bytes)!==archiveFile.size){
    throw Error('Tệp hoặc video không khớp phiên đang dở. Hãy hủy phiên cũ rồi chọn đúng tệp ban đầu.');
   }
  }else{
   status=await req('/v1/video-archive/init',{method:'POST',body:JSON.stringify({source_id:archiveSource,message_id:archiveMessage,filename:archiveFile.name,content_type:archiveFile.type,size_bytes:archiveFile.size,rights_confirmed:true})});
   jobId=status.id;setArchiveUploadId(jobId);localStorage.setItem('hub_r2_upload_id',jobId);
  }
  const partSize=Number(status.part_size||10*1024*1024);
  const partCount=Math.ceil(archiveFile.size/partSize);
  const completed=new Map((status.parts||[]).map(part=>[Number(part.partNumber),part]));
  const doneBytes=()=>Array.from(completed.keys()).reduce((sum,n)=>sum+Math.min(partSize,archiveFile.size-(n-1)*partSize),0);
  setArchiveProgress(Math.floor(doneBytes()/archiveFile.size*100));
  for(let partNumber=1;partNumber<=partCount;partNumber++){
   if(completed.has(partNumber))continue;
   const start=(partNumber-1)*partSize,end=Math.min(archiveFile.size,start+partSize);
   const blob=archiveFile.slice(start,end);
   const baseBytes=doneBytes();
   const result=await uploadArchivePart(jobId,partNumber,blob,loaded=>setArchiveProgress(Math.min(99,Math.floor((baseBytes+loaded)/archiveFile.size*100))));
   completed.set(partNumber,result.part);
   setArchiveProgress(Math.min(99,Math.floor(doneBytes()/archiveFile.size*100)));
   await loadArchiveJobs();
  }
  const parts=Array.from(completed.values()).sort((a,b)=>a.partNumber-b.partNumber);
  await req('/v1/video-archive/'+encodeURIComponent(jobId)+'/complete',{method:'POST',body:JSON.stringify({parts})});
  localStorage.removeItem('hub_r2_upload_id');setArchiveUploadId('');setArchiveProgress(100);setArchiveFile(null);
  await loadArchiveJobs();await syncVideoCatalog();setErr('');
 }catch(error){setErr(error.message+' Phiên multipart vẫn được giữ; chọn lại đúng tệp rồi bấm tiếp tục.');await loadArchiveJobs()}
 finally{setArchiveBusy(false)}
}
async function syncVideoCatalog(){setVideoBusy(true);try{const result=await req('/v1/video-catalog?limit=100');setVideoCatalog(result);setErr('');}catch(e){setErr(e.message)}finally{setVideoBusy(false)}}
async function loadMoreVideoHistory(sourceId){const source=videoCatalog.sources?.find(x=>x.source_id===sourceId);if(!source?.has_more||!source.next_offset_id)return;setVideoHistoryBusy(true);try{const page=await req('/v1/video-catalog?source_id='+encodeURIComponent(sourceId)+'&offset_id='+encodeURIComponent(source.next_offset_id)+'&limit=100');setVideoCatalog(old=>{const incoming=page.sources?.[0];if(!incoming)return old;const sources=old.sources.map(x=>{if(x.source_id!==sourceId)return x;const seen=new Set((x.items||[]).map(v=>v.id));const added=(incoming.items||[]).filter(v=>!seen.has(v.id));return {...x,items:[...(x.items||[]),...added],has_more:incoming.has_more,next_offset_id:incoming.next_offset_id,scanned_messages:(x.scanned_messages||0)+(incoming.scanned_messages||0),error:incoming.error||null}});return {...old,sources,total:sources.reduce((n,x)=>n+(x.items||[]).length,0)}});setErr('')}catch(e){setErr(e.message)}finally{setVideoHistoryBusy(false)}}
async function loadAllVideoHistory(sourceIds=null){setVideoHistoryBusy(true);setVideoScanProgress('Đang chuẩn bị quét toàn bộ lịch sử…');try{let current=videoCatalog;const allowed=sourceIds?.length?new Set(sourceIds):null;const blocked=new Set();let pages=0;while(true){const pending=(current.sources||[]).filter(x=>x.accessible&&x.has_more&&x.next_offset_id&&(!allowed||allowed.has(x.source_id))&&!blocked.has(x.source_id));if(!pending.length)break;let progressed=false;for(const source of pending){try{setVideoScanProgress('Đang quét '+source.source_name+' · '+pages+' lượt trang đã xử lý');const page=await req('/v1/video-catalog?source_id='+encodeURIComponent(source.source_id)+'&offset_id='+encodeURIComponent(source.next_offset_id)+'&limit=100');const incoming=page.sources?.[0];if(!incoming){blocked.add(source.source_id);continue}const seen=new Set((source.items||[]).map(v=>v.id));const added=(incoming.items||[]).filter(v=>!seen.has(v.id));current={...current,sources:current.sources.map(x=>x.source_id===source.source_id?{...x,items:[...(x.items||[]),...added],has_more:incoming.has_more,next_offset_id:incoming.next_offset_id,scanned_messages:(x.scanned_messages||0)+(incoming.scanned_messages||0),error:incoming.error||null}:x)};current.total=current.sources.reduce((n,x)=>n+(x.items||[]).length,0);setVideoCatalog(current);pages++;progressed=true;if(incoming.error||(!incoming.has_more&&!incoming.next_offset_id))blocked.add(source.source_id);await new Promise(resolve=>setTimeout(resolve,250));}catch(error){blocked.add(source.source_id);current={...current,sources:current.sources.map(x=>x.source_id===source.source_id?{...x,error:error.message}:x)};setVideoCatalog(current)}}if(!progressed)break}setVideoCatalog(current);const remaining=(current.sources||[]).filter(x=>x.accessible&&x.has_more&&x.next_offset_id&&(!allowed||allowed.has(x.source_id)));setVideoScanProgress(remaining.length?'Đã dừng ở nguồn gặp lỗi; có thể bấm quét lại.':'Đã quét hết lịch sử của các nguồn được chọn.');setErr('')}catch(e){setErr(e.message);setVideoScanProgress('Quét bị gián đoạn; tiến độ đã lưu để tiếp tục.')}finally{setVideoHistoryBusy(false)}}
async function signin(e){e.preventDefault();
try{let j=await req('/v1/auth/login',{method:'POST',body:JSON.stringify({...login,otp_code:otp||null})});
localStorage.setItem('hub_token',j.access_token);
setToken(j.access_token)}catch(e){setErr(e.message)}}async function requestPasswordReset(e){e.preventDefault();
try{let j=await req('/v1/auth/password-reset/request',{method:'POST',body:JSON.stringify({username_or_email:recovery})});
setErr(j.message)}catch(e){setErr(e.message)}}async function verifyRecoveryEmail(){try{let j=await req('/v1/auth/recovery-email/verify',{method:'POST',body:JSON.stringify({token:verifyToken})});
setVerifyMessage('Email đã được xác minh: '+j.recovery_email);
setRecoveryStatus({email:j.recovery_email,verified:true,pending_email:null});
setVerifyToken('');
window.history.replaceState({},'',window.location.pathname)}catch(e){setErr(e.message)}}async function confirmPasswordReset(e){e.preventDefault();
try{let j=await req('/v1/auth/password-reset/confirm',{method:'POST',body:JSON.stringify({token:resetToken,new_password:resetPassword})});
setErr(j.message);
setResetToken('');
setResetPassword('');
window.history.replaceState({},'',window.location.pathname)}catch(e){setErr(e.message)}}async function act(fn){try{await fn();
await load()}catch(e){setErr(e.message)}}
async function runMtproto(path,body={}){
 setMtprotoBusy(true);setMtprotoMessage('');
 try{
  const method=path==='status'||path==='auth/qr/status'?'GET':'POST';
  const result=await req('/v1/mtproto/'+path,{method,...(method==='GET'?{}:{body:JSON.stringify(body)})});
  if(path==='status'){setMtprotoStatus(result);setMtprotoPhase(result.authorized?'authorized':'phone');}
  if(path==='auth/qr/start'){
   if(result.authorized){setMtprotoPhase('authorized');setMtprotoMessage('Telegram đã được kết nối.');}
   else {setMtprotoQrLink(result.url||'');setMtprotoPhase('qr');setMtprotoMessage('Liên kết đăng nhập đã sẵn sàng. Bấm nút bên dưới để mở Telegram và xác nhận.');}
  }
  if(path==='auth/qr/status'){
   if(result.authorized){setMtprotoPhase('authorized');setMtprotoQrLink('');setMtprotoMessage('Đăng nhập Telegram thành công.');const status=await req('/v1/mtproto/status');setMtprotoStatus(status);}
   else if(result.passwordRequired){setMtprotoPhase('password');setMtprotoMessage('Telegram yêu cầu mật khẩu xác minh 2 bước.');}
   else if(result.error){setMtprotoPhase('phone');setMtprotoQrLink('');setMtprotoMessage('Đăng nhập QR chưa hoàn tất: '+result.error);}
   else if(result.url){setMtprotoQrLink(result.url);setMtprotoPhase('qr');}
   else if(result.expired){setMtprotoPhase('phone');setMtprotoQrLink('');setMtprotoMessage('Liên kết đã hết hạn hoặc phiên đăng nhập đã dừng. Hãy tạo liên kết mới.');}
  }
  if(path==='auth/start'){setMtprotoPhase('code');setMtprotoMessage('Telegram đã gửi mã xác minh.');}
  if(path==='auth/verify'){if(result.passwordRequired){setMtprotoPhase('password');setMtprotoMessage('Tài khoản yêu cầu mật khẩu xác minh 2 bước.');}else if(result.authorized){setMtprotoPhase('authorized');setMtprotoMessage('Đăng nhập Telegram thành công.');const status=await req('/v1/mtproto/status');setMtprotoStatus(status);}}
  if(path==='auth/password'){if(result.pending){setMtprotoPhase('qr');setMtprotoMessage('Đã gửi xác minh 2 bước cho Telegram, đang hoàn tất đăng nhập...');}else{setMtprotoPhase('authorized');setMtprotoMessage('Xác minh 2 bước thành công.');const status=await req('/v1/mtproto/status');setMtprotoStatus(status);}}
  if(path==='auth/logout'){setMtprotoPhase('phone');setMtprotoQrLink('');setMtprotoStatus({authorized:false,chats:[]});setMtprotoForm({...mtprotoForm,code:'',password:''});setMtprotoMessage('Đã đăng xuất phiên Telegram.');}
  if(path==='chats'){setMtprotoStatus(old=>({...old,chats:[result.chat,...(old.chats||[])]}));setMtprotoForm({...mtprotoForm,title:'',about:''});setMtprotoMessage('Đã tạo '+(result.chat?.type==='channel'?'Channel':'Group')+' bằng MTProto.');}
 }catch(e){setMtprotoMessage(e.message||'MTProto request failed.');}
 finally{setMtprotoBusy(false);}
}
const allVideoItems=(videoCatalog.sources||[]).flatMap(source=>(source.items||[]).map(item=>({...item,_source:source.source_name}))).sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
const filteredVideoItems=allVideoItems.filter(item=>(videoSourceFilter==='all'||item.source_id===videoSourceFilter)&&(!videoFavoritesOnly||videoFavorites.includes(item.id))&&(!videoSearch.trim()||(item.title||'').toLowerCase().includes(videoSearch.trim().toLowerCase())||(item._source||'').toLowerCase().includes(videoSearch.trim().toLowerCase())));
if(!token)return <main className="login">
<section className="login-brand">
<small>CONTROL CENTER</small>
<h1>Telegram Hub</h1>
<p>Quản trị bot và hệ thống Telegram tập trung.</p>
</section>
<nav className="auth-tabs" aria-label="Tài khoản">
<button type="button" className={!resetToken&&!authTabRecover?'active':''} onClick={()=>{setAuthTabRecover(false);setErr('')}}>Đăng nhập</button>
<button type="button" className={authTabRecover||resetToken?'active':''} onClick={()=>{setAuthTabRecover(true);setErr('')}}>Lấy lại mật khẩu</button>
</nav>
{err&&<p className="error">{err}</p>}
{resetToken?<section className="auth-card">
<div className="auth-icon">!</div>
<h2>Khôi phục mật khẩu chưa khả dụng</h2>
<p>Luồng gửi email và xác nhận liên kết đặt lại mật khẩu chưa được triển khai ở backend. Không nhập mật khẩu mới tại màn hình này.</p>
<button type="button" onClick={()=>{setResetToken('');setAuthTabRecover(false);window.history.replaceState({},'',window.location.pathname)}}>Quay lại đăng nhập</button>
</section>:authTabRecover?<section className="auth-card">
<div className="auth-icon">!</div>
<h2>Khôi phục mật khẩu</h2>
<p>Chức năng gửi email khôi phục chưa được cấu hình. Để tránh tạo cảm giác đã gửi email thành công, thao tác này hiện tạm khóa.</p>
<button type="button" className="text-action" onClick={()=>setAuthTabRecover(false)}>← Quay lại đăng nhập</button>
</section>:<section className="auth-card">
<div className="auth-icon">◈</div>
<h2>Đăng nhập quản trị</h2>
<p>Đăng nhập để quản lý bot, người dùng và chiến dịch.</p>
<form onSubmit={signin}>
<label htmlFor="login-username">Tên đăng nhập</label>
<input id="login-username" autoComplete="username" placeholder="Tên đăng nhập" value={login.username} onChange={e=>setLogin({...login,username:e.target.value})}/>
<label htmlFor="login-password">Mật khẩu</label>
<input id="login-password" type="password" autoComplete="current-password" placeholder="Mật khẩu" value={login.password} onChange={e=>setLogin({...login,password:e.target.value})}/>
<button>Đăng nhập</button>
</form>
<button type="button" className="text-action" onClick={()=>{setAuthTabRecover(true);setErr('')}}>Quên mật khẩu?</button>
<small>Tài khoản quản trị được khởi tạo an toàn qua Cloudflare.</small>
</section>}
</main>;
let nav=[['dashboard','Tổng quan'],['bots','Bots'],['chats','Groups & Channels'],['users','Người dùng'],['campaigns','Chiến dịch'],['media','Media'],['workflows','AI Workflow'],['videos','Video Hub'],['all-videos','Tất cả video'],['player','Phát video'],['archive','Kho lưu trữ R2'],['api-docs','API Docs'],['profile','Hồ sơ cá nhân'],['audit','Nhật ký'],['admins','Quản trị']];
return <div className="app">
{menuOpen&&<button className="menu-scrim" aria-label="Đóng menu" onClick={()=>setMenuOpen(false)}/>}
<aside className={menuOpen?'navigation open':'navigation'} aria-label="Menu điều hướng">
<div className="nav-brand"><span className="brand-mark">◈</span><div><b>Telegram Hub</b><small>CONTROL CENTER</small></div><button className="nav-close" onClick={()=>setMenuOpen(false)} aria-label="Đóng menu"><X size={18}/></button></div>
<div className="nav-section"><small>WORKSPACE</small>{nav.slice(0,12).map(([id,n])=>
<button key={id} className={page===id?'active':''} onClick={()=>{setPage(id);setMenuOpen(false)}}><span className="nav-symbol">{({dashboard:<LayoutDashboard/>,bots:<Bot/>,chats:<MessageSquare/>,users:<Users/>,campaigns:<Send/>,media:<Images/>,workflows:<Workflow/>,profile:<UserRound/>,videos:<Film/>, 'all-videos':<Film/>,player:<PlayCircle/>,archive:<Database/>,'api-docs':<Code2/>})[id]}</span><span className="nav-label">{n}</span></button>)}</div>
<div className="nav-section"><small>SYSTEM</small>{nav.slice(12).map(([id,n])=>
<button key={id} className={page===id?'active':''} onClick={()=>{setPage(id);setMenuOpen(false)}}><span className="nav-symbol">{id==='audit'?<ClipboardList/>:<Shield/>}</span><span className="nav-label">{n}</span></button>)}</div>
<div className="nav-bottom"><span className={'status-dot '+(health==='online'?'is-online':health==='offline'?'is-offline':'is-checking')}/><span>Cloudflare Worker</span><small>{health==='online'?'API ĐANG HOẠT ĐỘNG':health==='offline'?'API KHÔNG KẾT NỐI':'ĐANG KIỂM TRA API'}</small><button onClick={()=>{localStorage.removeItem('hub_token');setToken('');setMenuOpen(false)}}><LogOut size={15}/> Đăng xuất</button></div>
</aside>
<main>
<header className="topbar">
<button className="menu-toggle" onClick={()=>setMenuOpen(true)} aria-label="Mở menu"><Menu size={19}/></button>
<div className="topbar-title"><small>TELEGRAM HUB / WORKSPACE</small><h1>{nav.find(x=>x[0]===page)?.[1]}</h1></div>
<div className="refresh-wrap"><button className={'refresh-button '+(loading?'is-loading':'')} onClick={()=>{load();checkHealth()}} aria-label="Làm mới" disabled={loading}><RefreshCw size={17}/></button><small>{lastUpdated?'Cập nhật '+lastUpdated.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}):'Chưa cập nhật'}</small></div>
</header>{err&&<p className="error">{err}</p>}{verifyToken&&<section className="panel">
<h3>Xác minh email khôi phục</h3>
<p>Liên kết xác minh đã được mở. Xác nhận để kích hoạt email khôi phục.</p>
<button onClick={verifyRecoveryEmail}>Xác minh email</button>
</section>}{verifyMessage&&<p>{verifyMessage}</p>}
{page==='profile'&&<>
<section className="panel profile-card">
<div className="profile-heading"><span className="profile-avatar"><UserRound size={23}/></span><div><small>ACCOUNT PROFILE</small><h3>Hồ sơ cá nhân</h3><p>Thông tin tài khoản quản trị đang đăng nhập.</p></div></div>
<div className="profile-fields"><div><span>Tên đăng nhập</span><b>{currentAdmin?.username||'—'}</b></div><div><span>Vai trò</span><b>{currentAdmin?.role||'—'}</b></div><div><span>Trạng thái</span><b className="profile-status">Đang đăng nhập</b></div></div>
</section>
<section className="panel"><h3><KeyRound size={17}/> Đổi mật khẩu</h3><p>Mật khẩu mới phải có ít nhất 8 ký tự. Thao tác yêu cầu xác nhận mật khẩu hiện tại.</p>
<form onSubmit={async e=>{e.preventDefault();setPasswordMessage('');if(passwordForm.new_password!==passwordForm.confirm_password){setPasswordMessage('Mật khẩu xác nhận không khớp.');return;}setPasswordBusy(true);try{const result=await req('/v1/auth/password/change',{method:'POST',body:JSON.stringify({current_password:passwordForm.current_password,new_password:passwordForm.new_password})});setPasswordMessage(result.message||'Đổi mật khẩu thành công.');setPasswordForm({current_password:'',new_password:'',confirm_password:''});}catch(e){setPasswordMessage(e.message)}finally{setPasswordBusy(false)}}}>
<label>Mật khẩu hiện tại</label><input type="password" autoComplete="current-password" value={passwordForm.current_password} onChange={e=>setPasswordForm({...passwordForm,current_password:e.target.value})} required/>
<label>Mật khẩu mới</label><input type="password" minLength="8" autoComplete="new-password" value={passwordForm.new_password} onChange={e=>setPasswordForm({...passwordForm,new_password:e.target.value})} required/>
<label>Xác nhận mật khẩu mới</label><input type="password" minLength="8" autoComplete="new-password" value={passwordForm.confirm_password} onChange={e=>setPasswordForm({...passwordForm,confirm_password:e.target.value})} required/>
<button type="submit" disabled={passwordBusy}>{passwordBusy?'Đang cập nhật…':'Cập nhật mật khẩu'}</button></form>{passwordMessage&&<p className="profile-message" role="status">{passwordMessage}</p>}</section>
<section className="panel"><h3>Phiên đăng nhập</h3><p>Phiên hiện tại được xác thực bằng access token. Đăng xuất sẽ xóa token khỏi thiết bị này.</p><button className="profile-logout" onClick={()=>{localStorage.removeItem('hub_token');setToken('');setCurrentAdmin(null)}}><LogOut size={16}/> Đăng xuất</button></section>
</>}
{page==='dashboard'&&<>
<section className="hero">
<small>TELEGRAM AUTOMATION PLATFORM</small>
<h2>Quản trị Telegram Hub.</h2>
<p>Theo dõi bot, subscriber, chiến dịch và media.</p>
</section>
<section className="stats">{[['Bots','bots'],['Người dùng','users'],['Chiến dịch','campaigns'],['Media','media']].map(([n,k])=>
<article key={k}>
<span>{n}</span>
{loading&&!data.dashboard?<div className="stat-skeleton"/>:<b>{data.dashboard?.[k]??0}</b>}
</article>)}</section>
{err&&!data.dashboard&&<section className="panel state-panel"><b>Không tải được dữ liệu tổng quan</b><p>{err}</p><button onClick={load}>Thử tải lại</button></section>}
{!loading&&!err&&data.dashboard&&Number(data.dashboard.bots||0)===0&&<section className="panel empty-start"><small>BẮT ĐẦU SỬ DỤNG</small><h3>Chưa có bot nào được kết nối</h3><p>Kết nối bot Telegram đầu tiên để bắt đầu quản lý người dùng và gửi chiến dịch.</p><button onClick={()=>setPage('bots')}><Plus size={16}/> Thêm bot đầu tiên</button></section>}
<section className="panel quick-actions"><h3>Truy cập nhanh</h3><button onClick={()=>setPage('bots')}><Bot size={17}/> Thêm bot <ArrowUpRight size={14}/></button><button onClick={()=>setPage('campaigns')}><Send size={17}/> Tạo chiến dịch <ArrowUpRight size={14}/></button><button onClick={()=>setPage('media')}><Images size={17}/> Tải media <ArrowUpRight size={14}/></button></section>
<section className="panel"><h3>Chiến dịch gần đây</h3>{(data.campaigns||[]).slice(0,3).length?(data.campaigns||[]).slice(0,3).map(x=><div className="recent-row" key={x.id}><b>{x.title}</b><span>{x.status} · Đã gửi {x.sent_count||0} · Lỗi {x.failed_count||0}</span></div>):<p className="muted">Chưa có chiến dịch. Các chiến dịch mới sẽ xuất hiện tại đây.</p>}</section>
</>}
{page==='bots'&&<>
<section className="panel">
<h3>Tạo bot mới qua @BotFather</h3>
<p>1. Mở BotFather trên Telegram và gửi lệnh <code>/newbot</code>.</p>
<p>2. Đặt tên hiển thị và username kết thúc bằng <code>bot</code>.</p>
<p>3. Sao chép API token BotFather cấp, quay lại đây để hoàn tất kết nối.</p>
<a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="button">Mở @BotFather ↗</a>
<hr/>
<h3>Kết nối bot vào Telegram Hub</h3>
<form onSubmit={e=>{e.preventDefault();
act(async()=>{const created=await req('/v1/bots',{method:'POST',body:JSON.stringify(bot)});
setBot({name:'',token:''});
await load();
return created;})}}>
<input placeholder="Tên hiển thị của bot" value={bot.name} onChange={e=>setBot({...bot,name:e.target.value})} required/>
<input type="password" autoComplete="off" placeholder="Dán token API từ @BotFather" value={bot.token} onChange={e=>setBot({...bot,token:e.target.value})} required/>
<p>Hub sẽ kiểm tra token bằng Telegram getMe, mã hóa token khi lưu và tự đăng ký webhook. Token không được hiển thị lại sau khi lưu.</p>
<button type="submit">Xác minh và kết nối bot</button>
</form>
</section>
<Rows rows={data.bots} render={x=>
<>
<b>{x.name}</b>
<span>@{x.username}</span>
<button onClick={()=>act(()=>req('/v1/bots/'+x.id,{method:'PATCH'}))}>{x.enabled?'Tắt':'Bật'}</button>
<button onClick={()=>act(()=>req('/v1/bots/'+x.id,{method:'DELETE'}))}>Xóa</button>
</>}/>
</>}
{page==='chats'&&<>
<section className="panel">
<h3><MessageSquare size={17}/> Đăng nhập Telegram cá nhân · MTProto</h3>
<p>Tài khoản Telegram cá nhân đăng nhập bằng số điện thoại, OTP và 2FA. Tạo Group/Channel thật bằng MTProto, không dùng Bot API.</p>
{mtprotoPhase==='phone'&&<div className="mtproto-login-options"><button type="button" disabled={mtprotoBusy} onClick={()=>runMtproto('auth/qr/start',{})}>Đăng nhập bằng ứng dụng Telegram</button><p className="muted">Dùng trên cùng thiết bị: Hub sẽ mở Telegram để mày xác nhận, không cần quét QR.</p><details><summary>Đăng nhập bằng số điện thoại (dự phòng)</summary>{mtprotoPhase==='phone'&&<form onSubmit={e=>{e.preventDefault();runMtproto('auth/start',{phone:mtprotoForm.phone})}}>
<label>Số điện thoại quốc tế</label><input placeholder="+84901234567" autoComplete="tel" value={mtprotoForm.phone} onChange={e=>setMtprotoForm({...mtprotoForm,phone:e.target.value})} required/>
<button type="submit" disabled={mtprotoBusy}>Gửi mã OTP</button>
</form>}
</details></div>}
{mtprotoPhase==='qr'&&<div className="notice"><b>Đang chờ xác nhận trong Telegram</b><p>Mở Telegram trên thiết bị này, xác nhận đăng nhập rồi quay lại Hub.</p><a className="button" href={mtprotoQrLink} onClick={()=>{}} target="_self" rel="noreferrer">Mở ứng dụng Telegram</a><p>Nếu chưa tự chuyển, bấm nút trên. Hub sẽ tự kiểm tra trạng thái mỗi vài giây.</p><button type="button" className="text-action" onClick={()=>{setMtprotoPhase('phone');setMtprotoQrLink('')}}>Hủy đăng nhập</button></div>}
{mtprotoPhase==='code'&&<form onSubmit={e=>{e.preventDefault();runMtproto('auth/verify',{phone:mtprotoForm.phone,code:mtprotoForm.code})}}>
<label>Mã OTP Telegram</label><input autoComplete="one-time-code" value={mtprotoForm.code} onChange={e=>setMtprotoForm({...mtprotoForm,code:e.target.value})} required/>
<button type="submit" disabled={mtprotoBusy}>Xác minh OTP</button>
</form>}
{mtprotoPhase==='password'&&<form onSubmit={e=>{e.preventDefault();runMtproto('auth/password',{password:mtprotoForm.password})}}>
<label>Mật khẩu xác minh 2 bước</label><input type="password" autoComplete="current-password" value={mtprotoForm.password} onChange={e=>setMtprotoForm({...mtprotoForm,password:e.target.value})} required/>
<button type="submit" disabled={mtprotoBusy}>Xác minh 2FA</button>
</form>}
{mtprotoPhase==='authorized'&&<div><p className="notice">Tài khoản Telegram đã được xác thực{mtprotoStatus.phone?' · '+mtprotoStatus.phone:''}.</p><button type="button" disabled={mtprotoBusy} onClick={()=>runMtproto('auth/logout',{})}>Đăng xuất phiên Telegram</button></div>}
{mtprotoMessage&&<p className="notice" role="status">{mtprotoMessage}</p>}
{mtprotoPhase==='authorized'&&<form onSubmit={e=>{e.preventDefault();runMtproto('chats',{title:mtprotoForm.title,about:mtprotoForm.about,type:mtprotoForm.kind})}}>
<hr/><h3>Tạo Group / Channel mới</h3>
<label>Tên</label><input maxLength="128" value={mtprotoForm.title} onChange={e=>setMtprotoForm({...mtprotoForm,title:e.target.value})} placeholder="Tên Group hoặc Channel" required/>
<label>Loại chat</label><select value={mtprotoForm.kind} onChange={e=>setMtprotoForm({...mtprotoForm,kind:e.target.value})}><option value="group">Group (Supergroup)</option><option value="channel">Channel (Broadcast)</option></select>
<label>Mô tả</label><textarea maxLength="255" value={mtprotoForm.about} onChange={e=>setMtprotoForm({...mtprotoForm,about:e.target.value})} placeholder="Mô tả (không bắt buộc)"/>
<button type="submit" disabled={mtprotoBusy}>Tạo bằng MTProto</button>
</form>}
{mtprotoStatus.chats?.length>0&&<div className="recent-row"><b>Chat trong tài khoản</b>{mtprotoStatus.chats.slice(0,12).map((x,i)=><p key={x.id||i}>{x.title} · {x.type} · {x.id}</p>)}</div>}
</section>
<section className="panel">
<h3><MessageSquare size={17}/> Kết nối Group / Channel qua Bot API</h3>
<p>Nhập Chat ID cá nhân hoặc Group/Channel. Với Chat ID cá nhân 1006015662083 đã điền sẵn, hãy chọn bot và bảo đảm tài khoản Telegram đã mở bot rồi bấm Start. Với Group/Channel, thêm bot và cấp quyền quản trị.</p>
<form onSubmit={e=>{e.preventDefault();act(async()=>{await req('/v1/chats',{method:'POST',body:JSON.stringify({bot_id:Number(chatForm.bot_id),chat_id:chatForm.chat_id})});setChatForm({bot_id:'',chat_id:'1006015662083'});await load()})}}>
<label>Bot quản lý</label>
<select value={chatForm.bot_id} onChange={e=>setChatForm({...chatForm,bot_id:e.target.value})} required disabled={!(data.bots||[]).some(b=>b.enabled)}><option value="">{(data.bots||[]).some(b=>b.enabled)?"Chọn bot quản lý":"Chưa có bot đang bật"}</option>{(data.bots||[]).filter(b=>b.enabled).map(b=><option key={b.id} value={b.id}>{b.name} · @{b.username}</option>)}</select>
{!(data.bots||[]).some(b=>b.enabled)&&<div className="notice" role="status"><b>Chưa có bot khả dụng để quản lý chat.</b><p>Hãy kết nối bot bằng token từ @BotFather trong mục Bots, sau đó quay lại đây và tải lại danh sách.</p><button type="button" onClick={()=>setPage("bots")}>Đi tới mục Bots</button> <button type="button" onClick={load}>Tải lại danh sách bot</button></div>}
{(data.bots||[]).some(b=>!b.enabled)&&<p className="muted">Có {(data.bots||[]).filter(b=>!b.enabled).length} bot đang tắt. Bật bot trong mục Bots để chọn quản lý chat.</p>}
<label>Chat ID hoặc @username</label>
<input placeholder="1006015662083 hoặc -1001234567890 hoặc @username" value={chatForm.chat_id} onChange={e=>setChatForm({...chatForm,chat_id:e.target.value})} required/>
<p>Chat cá nhân: người dùng phải bấm Start với bot. Group/Channel: bot phải có quyền quản trị. Hub xác minh trực tiếp qua Telegram trước khi lưu.</p>
<button type="submit">Xác minh và kết nối</button>
</form>
</section>
<Rows rows={data.chats} render={x=><>
<b>{x.title}</b><span>{x.chat_type} · {x.bot_name||('Bot #'+x.bot_id)}</span><em>{x.username?'@'+x.username:x.chat_id}</em>{x.invite_link&&<a href={x.invite_link} target="_blank" rel="noreferrer">Liên kết mời ↗</a>}
<form className="chat-publish-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const message=form.elements.message.value;const selectedMedia=form.elements.media_id.value;act(async()=>{await req('/v1/chats/'+x.id+'/send',{method:'POST',body:JSON.stringify({message,media_id:selectedMedia||null})});form.reset()})}}>
<input name="message" maxLength="4096" placeholder="Nội dung gửi vào chat…"/>
<select name="media_id" defaultValue=""><option value="">Không đính kèm media</option>{(data.media||[]).map(m=><option key={m.id} value={m.id}>{m.filename}</option>)}</select>
<button type="submit">Gửi vào chat</button>
</form>
<button onClick={()=>act(()=>req('/v1/chats/'+x.id,{method:'DELETE'}))}>Ngắt kết nối</button>
</>}/>
</>}
{page==='api-docs'&&<>
 <section className="panel api-docs-hero"><small>DEVELOPER PLATFORM / V1</small><h3><Code2 size={19}/> External Video API</h3><p>API đọc danh mục và phát video được cấp quyền. Base URL:</p><code>https://hub.ocodejs.studio/external/v1</code><div className="api-docs-badges"><span>HTTPS</span><span>JSON</span><span>API Key</span><span>Read-only</span></div></section>
 <section className="panel api-key-panel"><h3>API keys</h3><p>Tạo key riêng cho từng website hoặc ứng dụng. Key chỉ hiển thị một lần; lưu ở backend của ứng dụng, không nhúng vào JavaScript phía trình duyệt.</p>
 <form onSubmit={async e=>{e.preventDefault();setApiKeyBusy(true);setCreatedApiKey('');try{const result=await req('/v1/developer-keys',{method:'POST',body:JSON.stringify({name:apiKeyName})});setCreatedApiKey(result.api_key);await loadDeveloperKeys()}catch(error){setErr(error.message)}finally{setApiKeyBusy(false)}}}>
 <label>Tên ứng dụng</label><input value={apiKeyName} onChange={e=>setApiKeyName(e.target.value)} maxLength={80} required placeholder="Tên website / ứng dụng"/>
 <button type="submit" disabled={apiKeyBusy||!apiKeyName.trim()}>{apiKeyBusy?'Đang tạo…':'＋ Tạo API key'}</button></form>
 {createdApiKey&&<div className="api-key-created"><b>Key mới — sao chép ngay, chỉ hiển thị lần này</b><code>{createdApiKey}</code><button type="button" onClick={()=>navigator.clipboard?.writeText(createdApiKey)}>Sao chép API key</button></div>}
 {developerKeys.map(k=><div className="api-key-row" key={k.id}><div><b>{k.name}</b><small>{k.created_at} · {k.last_used_at?'Dùng gần nhất: '+k.last_used_at:'Chưa sử dụng'}</small></div><span className={k.revoked?'revoked':'key-active'}>{k.revoked?'Đã thu hồi':'Hoạt động'}</span>{!k.revoked&&<button type="button" className="api-revoke" onClick={async()=>{if(!confirm('Thu hồi API key này? Ứng dụng đang dùng key sẽ bị ngắt.'))return;try{await req('/v1/developer-keys/'+encodeURIComponent(k.id),{method:'DELETE'});await loadDeveloperKeys()}catch(error){setErr(error.message)}}}>Thu hồi</button>}</div>)}
 </section>
 <section className="panel api-reference"><h3>1. Xác thực</h3><p>Gửi API key qua header <code>X-API-Key</code>. Không truyền key trong query string hoặc mã nguồn frontend công khai.</p><pre>{'X-API-Key: th_live_YOUR_KEY'}</pre><h3>2. Danh sách video đủ điều kiện phát</h3><div className="api-method"><b>GET</b><code>/videos?limit=30&amp;offset=0&amp;q=keyword</code></div><pre>{'curl \"https://hub.ocodejs.studio/external/v1/videos?limit=30\" \\\n  -H \"X-API-Key: th_live_YOUR_KEY\"'}</pre><p>Chỉ trả các mục có URL media HTTPS và đã được quản trị viên xác nhận quyền phát hành. Giới hạn limit 1–100.</p><h3>3. Chi tiết một video</h3><div className="api-method"><b>GET</b><code>/videos/{'{source_id}'}/{'{message_id}'}</code></div><pre>{'GET /external/v1/videos/-1001234567890/456'}</pre><h3>4. Đăng ký URL phát hợp lệ</h3><div className="api-method api-admin-method"><b>PUT</b><code>/v1/video-catalog/{'{source_id}'}/{'{message_id}'}/playback</code></div><p>Chỉ admin mới được gọi bằng JWT quản trị. Chỉ đăng ký URL HTTPS của file/stream mà bạn sở hữu hoặc có giấy phép phân phối.</p><pre>{`curl -X PUT "https://hub.ocodejs.studio/v1/video-catalog/-1001234567890/456/playback" \\\n  -H "Authorization: Bearer ADMIN_JWT" \\\n  -H "Content-Type: application/json" \\\n  -d '{"playback_url":"https://cdn.example.com/licensed/movie.mp4","rights_confirmed":true}'`}</pre><h3>5. Phát trên website bên ngoài</h3><pre>{'<video controls playsinline src=\"VIDEO.playback_url\"></video>'}</pre><p>Với HLS (.m3u8), trình duyệt cần hỗ trợ HLS native hoặc tích hợp hls.js. API hiện chỉ cung cấp URL media đã duyệt; không proxy, tải hoặc phát lại file Telegram riêng tư.</p></section>
 <section className="panel"><h3>HTTP status</h3><div className="api-status-row"><b>200</b><span>Thành công</span></div><div className="api-status-row"><b>401</b><span>Thiếu, sai hoặc key đã thu hồi</span></div><div className="api-status-row"><b>404</b><span>Video không tồn tại hoặc chưa được duyệt phát</span></div><div className="api-status-row"><b>405</b><span>External API chỉ hỗ trợ GET</span></div></section>
 </>}
{page==='archive'&&<>
 <section className="panel video-hub-head"><div className="video-hub-title"><div><small>R2 VIDEO STORAGE</small><h3><Database size={19}/> Kho lưu trữ video</h3></div><button type="button" className="video-subtle-button" onClick={()=>{loadArchiveJobs();loadVideoSources()}}>Làm mới</button></div><p>Tải lên video do mày sở hữu hoặc đã được cấp phép. File được lưu trong Cloudflare R2, không đưa vào GitHub. Hỗ trợ multipart đến 100 GB, chia phần 10 MB và tiếp tục phần chưa xong khi mạng gián đoạn.</p><div className="notice"><b>Kiểm soát quyền</b><p>Chỉ admin, nguồn đang bật và đã được xác nhận quyền mới được phép lưu. Việc xác nhận trong Dashboard không thay thế hợp đồng hoặc giấy phép của chủ sở hữu.</p></div></section>
 {currentAdmin?.role==='admin'?<section className="panel"><h3>Tải video có giấy phép lên R2</h3><form onSubmit={uploadArchiveVideo} className="archive-upload-form">
 <label>Nguồn đã được xác nhận quyền</label><select value={archiveSource} onChange={e=>{setArchiveSource(e.target.value);setArchiveMessage('')}} required><option value="">Chọn nguồn</option>{videoSources.filter(x=>x.enabled&&x.rights_verified).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
 <label>Video trong danh mục</label><select value={archiveMessage} onChange={e=>setArchiveMessage(e.target.value)} required><option value="">Chọn video</option>{(videoCatalog.sources||[]).filter(x=>x.source_id===archiveSource).flatMap(x=>x.items||[]).map(x=><option key={x.message_id} value={x.message_id}>{x.title||'Video'} · #{x.message_id}</option>)}</select>
 <label>Tệp video của mày</label><input type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.m4v,.mov,.webm,.ogv" onChange={e=>setArchiveFile(e.target.files?.[0]||null)} required/>
 {archiveFile&&<small>{archiveFile.name} · {(archiveFile.size/1048576).toFixed(1)} MB</small>}
 <label className="archive-confirm"><input type="checkbox" required/> Tôi xác nhận có quyền hợp pháp lưu trữ và phát tệp video này.</label>
 <button type="submit" disabled={archiveBusy||!archiveSource||!archiveMessage||!archiveFile}>{archiveBusy?'Đang tải từng phần…':archiveUploadId?'Tiếp tục tải lên':'Tải lên kho R2'}</button>{archiveUploadId&&!archiveBusy&&<button type="button" className="video-subtle-button" onClick={cancelArchiveUpload}>Hủy phiên tải dở</button>}
 {archiveBusy&&<div className="archive-progress"><div><span>Tiến độ multipart</span><b>{archiveProgress}%</b></div><progress max="100" value={archiveProgress}/></div>}
 </form></section>:<section className="panel"><p>Chỉ tài khoản admin được tải video vào kho lưu trữ.</p></section>}
 <section className="panel"><div className="video-panel-heading"><h3>Hàng đợi và lịch sử tải lên</h3><span className="video-count">{archiveJobs.length} tác vụ</span></div>
 {archiveJobs.length?archiveJobs.map(job=><article className="archive-job" key={job.id}><div><b>{job.filename}</b><small>Nguồn {job.source_id} · Video #{job.message_id}</small><small>{(Number(job.size_bytes||0)/1048576).toFixed(1)} MB · {job.created_at?new Date(job.created_at+'Z').toLocaleString('vi-VN'):''}</small></div><div><span className={'archive-status '+job.status}>{job.status==='completed'?'Hoàn tất':job.status==='failed'?'Thất bại':job.status==='uploading'?'Đang tải':'Đang chờ'}</span><progress max="100" value={job.progress||0}/>{job.error&&<small className="error">{job.error}</small>}</div></article>):<p className="muted">Chưa có tác vụ tải lên.</p>}
 </section>
 </>}
{page==='player'&&<>
 <section className="panel video-hub-head"><div className="video-hub-title"><div><small>VIDEO PLAYER</small><h3><PlayCircle size={19}/> Phát video</h3></div><button type="button" className="video-subtle-button" onClick={()=>setPage('all-videos')}>← Thư viện</button></div><p>Trình phát sử dụng đường dẫn media được cấp quyền hoặc nội dung Telegram cho phép nhúng.</p></section>
 <section className="panel video-player-panel">
 {selectedVideo?<>
 <div className="video-player-heading"><b>{selectedVideo.title||'Video Telegram'}</b><small>{selectedVideo._source||selectedVideo.source_name||'Telegram'} · {selectedVideo.date?new Date(selectedVideo.date).toLocaleString('vi-VN'):'Ngày đăng không rõ'}</small></div>
 {(()=>{const direct=selectedVideo.playback_url||selectedVideo.video_url||selectedVideo.media_url;let safe='';try{const u=new URL(direct||'');if(u.protocol==='https:')safe=u.href}catch{}const match=(selectedVideo.telegram_url||'').match(/^https?:\/\/t\.me\/([A-Za-z0-9_]+)\/(\d+)/);return safe?<video className="video-native-player" controls playsInline preload="metadata" src={safe}>Trình duyệt không hỗ trợ phát video.</video>:match?<div className="telegram-embed-wrap"><iframe title="Telegram video post" src={'https://t.me/'+match[1]+'/'+match[2]+'?embed=1&mode=tme'} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen loading="lazy"/></div>:<div className="video-player-unavailable"><PlayCircle size={34}/><b>Bài đăng này chưa hỗ trợ phát nhúng</b><p>Nguồn Telegram không cung cấp URL media công khai. Mở bài gốc bằng tài khoản có quyền truy cập để xem video.</p><a href={selectedVideo.telegram_url} target="_blank" rel="noreferrer">Mở video trên Telegram ↗</a></div>})()}
 <div className="video-player-meta"><span>{(Number(selectedVideo.size_bytes||0)/1048576).toFixed(1)} MB</span>{selectedVideo.duration_seconds? <span>{Math.floor(selectedVideo.duration_seconds/60)}:{String(selectedVideo.duration_seconds%60).padStart(2,'0')}</span>:null}<a href={selectedVideo.telegram_url} target="_blank" rel="noreferrer">Mở bài đăng gốc ↗</a></div>
 </>:<div className="video-empty"><PlayCircle size={32}/><b>Chưa chọn video</b><p>Chọn một video trong mục Tất cả video để mở trình phát.</p><button type="button" onClick={()=>setPage('all-videos')}>Mở thư viện video</button></div>}
 </section>
 </>}
{page==='videos'&&<>
<section className="panel video-hub-head">
<div className="video-hub-title"><div><small>TELEGRAM VIDEO CATALOG</small><h3><Film size={18}/> Video Hub</h3></div><button type="button" onClick={syncVideoCatalog} disabled={videoBusy||mtprotoBusy}>{videoBusy?<><RefreshCw size={15} className="spin"/> Đang đồng bộ…</>:<><RefreshCw size={15}/> Đồng bộ video</>}</button></div>
<p>Quét lịch sử theo từng trang từ các nguồn Telegram tài khoản có quyền truy cập. Video mở tại bài đăng gốc; Hub không tải lại hoặc phát lại nội dung.</p>
<div className="video-summary"><b>{videoCatalog.total||0}</b><span>video tìm thấy</span><b>{videoSources.filter(x=>x.enabled).length}</b><span>nguồn đang bật</span></div>
{!mtprotoStatus.authorized&&<div className="notice"><b>Chưa kết nối tài khoản Telegram.</b><p>Vào Groups &amp; Channels để đăng nhập Telegram cá nhân, sau đó quay lại đây và bấm Đồng bộ video.</p><button type="button" onClick={()=>setPage('chats')}>Kết nối Telegram</button></div>}
</section>
<section className="panel video-source-panel"><div className="video-panel-heading"><h3>Nguồn Telegram</h3><button type="button" className="video-subtle-button" onClick={loadVideoSources}>Tải lại nguồn</button></div>
{videoSources.length?videoSources.map(source=><div className="video-source-row" key={source.id}><div><b>{source.name}</b><small>{source.id}</small><small>{source.rights_verified?'✓ Admin đã xác nhận quyền lưu trữ':'Chưa xác nhận quyền lưu trữ'}</small>{source.rights_verified&&source.rights_note&&<small>Ghi chú: {source.rights_note}</small>}</div><div className="video-source-controls"><label className="video-toggle"><input type="checkbox" checked={!!source.enabled} onChange={async e=>{const enabled=e.target.checked;try{await req('/v1/video-sources/'+encodeURIComponent(source.id),{method:'PATCH',body:JSON.stringify({enabled})});setVideoSources(old=>old.map(x=>x.id===source.id?{...x,enabled}:x));}catch(error){setErr(error.message)}}}/><span>{source.enabled?'Bật':'Tắt'}</span></label>{currentAdmin?.role==='admin'&&<button type="button" className="video-subtle-button" onClick={async()=>{const approve=!source.rights_verified;if(approve&&!window.confirm('Xác nhận rằng bạn có quyền hợp pháp tải xuống và lưu trữ media từ nguồn '+source.name+' vào R2? Hãy chắc chắn có sự cho phép của chủ sở hữu nội dung.'))return;const note=approve?(window.prompt('Ghi chú hồ sơ cấp phép (tối đa 500 ký tự, không nhập bí mật):','')||''):'';try{const updated=await req('/v1/video-sources/'+encodeURIComponent(source.id)+'/rights',{method:'PATCH',body:JSON.stringify({rights_confirmed:approve,rights_note:note})});setVideoSources(old=>old.map(x=>x.id===source.id?{...x,...updated}:x));}catch(error){setErr(error.message)}}}>{source.rights_verified?'Thu hồi xác nhận quyền':'Xác nhận quyền lưu trữ'}</button>}</div></div>):<p className="muted">Đang tải danh sách nguồn…</p>}
</section>
<section className="panel video-results">
<div className="video-panel-heading"><h3>Thư viện video</h3><span className="video-count">{videoCatalog.total||0} video</span></div>
<div className="video-view-tabs"><button type="button" className={videoView==='all'?'active':''} onClick={()=>setVideoView('all')}>Tất cả video</button><button type="button" className={videoView==='sources'?'active':''} onClick={()=>setVideoView('sources')}>Theo nguồn</button></div>
{videoView==='all'?<><div className="video-library-tools"><span>Đã tìm thấy {videoCatalog.total||0} video</span><button type="button" className="video-subtle-button" onClick={loadAllVideoHistory} disabled={videoHistoryBusy||!(videoCatalog.sources||[]).some(x=>x.has_more)}>{videoHistoryBusy?'Đang quét lịch sử…':'Quét tiếp lịch sử'}</button></div>
{(videoCatalog.sources||[]).flatMap(source=>(source.items||[]).map(item=>({...item,_source:source.source_name}))).sort((a,b)=>new Date(b.date||0)-new Date(a.date||0)).map(item=><article className="video-item" key={item.id}><div className="video-thumb"><Film size={23}/></div><div className="video-item-info"><b>{item.title||'Video Telegram'}</b><small>{item._source} · {item.date?new Date(item.date).toLocaleString('vi-VN'):'Chưa rõ ngày'}{item.duration_seconds?' · '+Math.floor(item.duration_seconds/60)+':'+String(item.duration_seconds%60).padStart(2,'0'):''}</small><small>{(Number(item.size_bytes||0)/1048576).toFixed(1)} MB</small><div className="video-item-actions"><button type="button" className="video-play-button" onClick={()=>{setSelectedVideo(item);setPage('player')}}><PlayCircle size={15}/> Phát video</button><a href={item.telegram_url} target="_blank" rel="noreferrer">Bài gốc ↗</a></div></div></article>)}
{!(videoCatalog.total||0)&&<div className="video-empty"><Film size={30}/><b>Chưa có video trong danh sách</b><p>Đồng bộ để quét 100 tin nhắn đầu tiên của mỗi nguồn đang bật.</p></div>}
{(videoCatalog.sources||[]).some(x=>x.has_more)&&<p className="muted">Còn lịch sử chưa quét. Bấm nút phía trên để tiếp tục; mỗi lượt quét giới hạn số trang nhằm tránh quá tải Telegram.</p>}
</>:<>{videoCatalog.sources?.length?videoCatalog.sources.map(source=><div className="video-source-results" key={source.source_id}><div className="video-source-results-head"><b>{source.source_name}</b><span>{source.accessible?(source.items?.length||0)+' video':'Không truy cập được'}</span></div>{source.error&&<p className="muted">{source.error}</p>}{source.items?.length?source.items.map(item=><article className="video-item" key={item.id}><div className="video-thumb"><Film size={23}/></div><div className="video-item-info"><b>{item.title||'Video Telegram'}</b><small>{item.date?new Date(item.date).toLocaleString('vi-VN'):'Chưa rõ ngày'}{item.duration_seconds?' · '+Math.floor(item.duration_seconds/60)+':'+String(item.duration_seconds%60).padStart(2,'0'):''}</small><small>{(Number(item.size_bytes||0)/1048576).toFixed(1)} MB</small><a href={item.telegram_url} target="_blank" rel="noreferrer">Mở bài đăng gốc trên Telegram ↗</a></div></article>):<p className="muted video-empty-source">{source.accessible?'Chưa tìm thấy video trong phần lịch sử đã quét.':'Tài khoản chưa tham gia hoặc không có quyền xem nguồn này.'}</p>}{source.has_more&&<button type="button" className="video-subtle-button" disabled={videoHistoryBusy} onClick={()=>loadMoreVideoHistory(source.source_id)}>{videoHistoryBusy?'Đang tải…':'Tải thêm lịch sử nguồn này'}</button>}</div>):<div className="video-empty"><Film size={30}/><b>Chưa có dữ liệu</b><p>Bấm Đồng bộ video để bắt đầu.</p></div>}</>}
</section>
</>}
{page==='all-videos'&&<>
<section className="panel video-hub-head"><div className="video-hub-title"><div><small>VIDEO LIBRARY</small><h3><Film size={18}/> Tất cả video</h3></div><button type="button" onClick={syncVideoCatalog} disabled={videoBusy}>{videoBusy?'Đang đồng bộ…':'Đồng bộ'}</button></div><p>Danh sách video tổng hợp từ tất cả nguồn Telegram đang bật và có thể truy cập.</p><div className="video-summary"><b>{videoCatalog.total||0}</b><span>video đã tìm thấy</span><b>{(videoCatalog.sources||[]).filter(x=>x.has_more).length}</b><span>nguồn còn lịch sử</span><b>{(videoCatalog.sources||[]).filter(x=>x.accessible).length}</b><span>nguồn truy cập được</span></div></section>
<section className="panel video-results"><div className="video-panel-heading"><h3>Thư viện tổng hợp</h3><span className="video-count">{videoCatalog.total||0} video</span></div><div className="video-library-tools"><span>Gom từ mọi nguồn đang bật · bộ lọc được lưu trên thiết bị này</span><button type="button" className="video-subtle-button" onClick={()=>setScanSourceSelection((videoCatalog.sources||[]).filter(x=>x.accessible&&x.has_more).map(x=>x.source_id))} disabled={videoHistoryBusy||!(videoCatalog.sources||[]).some(x=>x.accessible&&x.has_more)}>Chọn tất cả nguồn còn lịch sử</button><button type="button" className="video-subtle-button video-scan-primary" onClick={()=>loadAllVideoHistory()} disabled={videoHistoryBusy||!(videoCatalog.sources||[]).some(x=>x.accessible&&x.has_more)}>{videoHistoryBusy?'Đang quét toàn bộ…':'Quét tất cả nguồn đến hết lịch sử'}</button></div><div className="video-multi-source-picker"><div><b>Chọn nguồn cần quét</b><small>Chọn nhiều nguồn; hệ thống xử lý lần lượt để hạn chế Telegram giới hạn tốc độ.</small></div>{(videoCatalog.sources||[]).filter(x=>x.accessible&&x.has_more).map(source=><label key={source.source_id}><input type="checkbox" checked={scanSourceSelection.includes(source.source_id)} onChange={e=>setScanSourceSelection(old=>e.target.checked?[...old,source.source_id]:old.filter(id=>id!==source.source_id))}/><span>{source.source_name}</span><small>{source.items?.length||0} video · {Number(source.scanned_messages||0).toLocaleString('vi-VN')} tin đã quét{source.has_more?' · còn tiếp':' · hoàn tất'}</small></label>)}{!(videoCatalog.sources||[]).some(x=>x.accessible&&x.has_more)&&<p className="muted">Không còn nguồn khả dụng cần quét.</p>}</div>
<div className="video-library-filters"><input value={videoSearch} onChange={e=>setVideoSearch(e.target.value)} placeholder="Tìm tên video hoặc nguồn Telegram…"/><select value={videoSourceFilter} onChange={e=>setVideoSourceFilter(e.target.value)}><option value="all">Tất cả nguồn</option>{(videoCatalog.sources||[]).map(source=><option key={source.source_id} value={source.source_id}>{source.source_name}</option>)}</select><button type="button" className={videoFavoritesOnly?'active':''} onClick={()=>setVideoFavoritesOnly(x=>!x)}>★ {videoFavoritesOnly?'Đang xem yêu thích':'Chỉ yêu thích'}</button><span>{filteredVideoItems.length} kết quả</span></div>
{filteredVideoItems.map(item=><article className="video-item" key={item.id}><div className="video-thumb"><Film size={23}/></div><div className="video-item-info"><b>{item.title||'Video Telegram'}</b><small>{item._source} · {item.date?new Date(item.date).toLocaleString('vi-VN'):'Chưa rõ ngày'}{item.duration_seconds?' · '+Math.floor(item.duration_seconds/60)+':'+String(item.duration_seconds%60).padStart(2,'0'):''}</small><small>{(Number(item.size_bytes||0)/1048576).toFixed(1)} MB</small><div className="video-item-actions"><button type="button" className="video-play-button" onClick={()=>{setSelectedVideo(item);setPage('player')}}><PlayCircle size={15}/> Mở</button><button type="button" className="video-favorite-button" aria-label="Đánh dấu yêu thích" onClick={()=>setVideoFavorites(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id])}>{videoFavorites.includes(item.id)?'★ Đã thích':'☆ Yêu thích'}</button><a href={item.telegram_url} target="_blank" rel="noreferrer">Bài gốc ↗</a></div></div></article>)}
{!filteredVideoItems.length&&<p className="muted video-empty-source">{videoFavoritesOnly?'Chưa có video yêu thích phù hợp.':'Không tìm thấy video khớp bộ lọc.'}</p>}
{!(videoCatalog.total||0)&&<div className="video-empty"><Film size={30}/><b>Chưa có video trong thư viện</b><p>Bấm Đồng bộ để quét lịch sử từ các nguồn Telegram.</p></div>}
{(videoCatalog.sources||[]).some(x=>x.has_more)&&<p className="muted">Còn lịch sử chưa quét. Mỗi lượt xử lý tối đa 300 tin nhắn mỗi nguồn để hạn chế giới hạn tốc độ Telegram; bấm tiếp cho đến khi hết lịch sử.</p>}
</section>
</>}
{page==='workflows'&&<>
<section className="panel">
<h3><Workflow size={17}/> AI Workflow Studio</h3>
<p>Khu vực thiết kế luồng tự động hóa cho Telegram Hub. Bản thiết kế được lưu vào Hub; việc chạy AI thực tế cần kết nối runtime/model SDK và khóa API phía backend, không đặt khóa trong trình duyệt.</p>
<form onSubmit={e=>{e.preventDefault();act(async()=>{await req('/v1/workflows',{method:'POST',body:JSON.stringify({name:workflowForm.name,trigger_type:workflowForm.trigger,instruction:workflowForm.instruction})});setWorkflowForm({name:'',trigger:'new_subscriber',instruction:''});await load()})}}>
<label>Tên workflow</label><input placeholder="Ví dụ: Chào mừng thành viên mới" value={workflowForm.name} onChange={e=>setWorkflowForm({...workflowForm,name:e.target.value})} required/>
<label>Sự kiện kích hoạt</label><select value={workflowForm.trigger} onChange={e=>setWorkflowForm({...workflowForm,trigger:e.target.value})}><option value="new_subscriber">Thành viên mới</option><option value="new_message">Tin nhắn mới</option><option value="scheduled">Theo lịch</option><option value="manual">Chạy thủ công</option></select>
<label>Chỉ dẫn cho AI</label><textarea placeholder="Mô tả nhiệm vụ, quy tắc và kết quả mong muốn…" value={workflowForm.instruction} onChange={e=>setWorkflowForm({...workflowForm,instruction:e.target.value})} required/>
<button type="submit">Lưu bản thiết kế workflow</button>
</form>
</section>
<section className="panel"><h3>AI Runtime</h3><p><b>Trạng thái: đã tích hợp Apiway AI runtime.</b> Workflow chạy thật qua Apiway AI, lưu lịch sử và audit ở backend. Chỉ gọi AI khi quản trị viên bấm Chạy thử; mỗi lần chạy có thể sử dụng credit.</p><p>Trigger tự động theo sự kiện Telegram sẽ được bật riêng sau khi kết nối nguồn sự kiện.</p></section>
{(data.workflows||[]).length>0&&<section className="panel"><h3>Workflow đã lưu</h3>{data.workflows.map(x=><div className="recent-row" key={x.id}><b>{x.name}</b><span>{x.trigger_type.replaceAll('_',' ')} · {x.status}</span><p>{x.instruction}</p><button onClick={()=>act(async()=>{const result=await req('/v1/workflows/'+x.id+'/run',{method:'POST',body:JSON.stringify({input:{event:x.trigger_type,source:'manual_test',message:{text:'Xin chào, tôi cần hỗ trợ'},test:true}})});setWorkflowOutput({...workflowOutput,[x.id]:result.output})})}>Chạy thử AI</button><button onClick={()=>act(()=>req('/v1/workflows/'+x.id,{method:'DELETE'}))}>Xóa bản nháp</button>{workflowOutput[x.id]&&<pre className="workflow-output">{workflowOutput[x.id]}</pre>}</div>)}</section>}
</>}
{page==='users'&&<Rows rows={data.users} render={x=>
<>
<b>{x.first_name||'User'}</b>
<span>@{x.username||x.telegram_id}</span>
<em>{x.status}</em>
</>}/>}
{page==='campaigns'&&<>
<section className="panel">
<h3>Tạo chiến dịch</h3>
<form onSubmit={e=>{e.preventDefault();
act(()=>req('/v1/campaigns',{method:'POST',body:JSON.stringify({...c,bot_id:Number(c.bot_id),media_id:mediaId||null,scheduled_at:schedule?new Date(schedule).toISOString():null})}))}}>
<select value={c.bot_id} onChange={e=>setC({...c,bot_id:e.target.value})} required>
<option value="">Chọn bot</option>{(data.bots||[]).map(b=>
<option value={b.id}>{b.name}</option>)}</select>
<input placeholder="Tên chiến dịch" value={c.title} onChange={e=>setC({...c,title:e.target.value})} required/>
<textarea placeholder="Nội dung (có thể để trống nếu gửi media)" value={c.message} onChange={e=>setC({...c,message:e.target.value})}/>
<select value={mediaId} onChange={e=>setMediaId(e.target.value)}>
<option value="">Không đính kèm media</option>{(data.media||[]).map(m=>
<option value={m.id}>{m.filename}</option>)}</select>
<label>Lên lịch gửi (để trống để gửi ngay)</label>
<input type="datetime-local" value={schedule} onChange={e=>setSchedule(e.target.value)}/>
<button>Đưa vào hàng đợi</button>
</form>
</section>
<Rows rows={data.campaigns} render={x=>
<>
<b>{x.title}</b>
<span>{x.status}</span>
<em>Đã gửi {x.sent_count} · Lỗi {x.failed_count} · {x.scheduled_at||''}</em>{['queued','scheduled','sending'].includes(x.status)&&<button onClick={()=>act(()=>req('/v1/campaigns/'+x.id+'/cancel',{method:'POST'}))}>Hủy</button>}</>}/>
</>}
{page==='media'&&<>
<section className="panel">
<h3>Tải file lên</h3>
<input type="file" onChange={e=>{let f=e.target.files[0];
if(f)act(async()=>{let d=new FormData();
d.append('file',f);
await req('/v1/media',{method:'POST',body:d})})}}/>
</section>
<Rows rows={data.media} render={x=>
<>
<b>{x.filename}</b>
<span>{(x.size/1048576).toFixed(2)} MB</span>
<button onClick={()=>downloadMedia(x.id,x.filename)}>Tải xuống</button>
</>}/>
</>}
{page==='audit'&&<Rows rows={data.audit} render={x=>
<>
<b>{x.action}</b>
<span>{x.detail}</span>
</>}/>}
{page==='admins'&&<>
<section className="panel">
<h3>Tạo tài khoản quản trị</h3>
<p>Tạo tài khoản nội bộ. Mật khẩu phải có ít nhất 8 ký tự.</p>
<form onSubmit={e=>{e.preventDefault();
act(async()=>{await req('/v1/admins',{method:'POST',body:JSON.stringify({username:adminForm.username,password:adminForm.password,role:adminForm.role})});
setAdminForm({username:'',password:'',role:'operator',recovery_email:''});
await loadAdmins()})}}>
<input placeholder="Tên đăng nhập" value={adminForm.username} onChange={e=>setAdminForm({...adminForm,username:e.target.value})} required/>
<input type="password" minLength="8" placeholder="Mật khẩu tối thiểu 8 ký tự" value={adminForm.password} onChange={e=>setAdminForm({...adminForm,password:e.target.value})} required/>
<select value={adminForm.role} onChange={e=>setAdminForm({...adminForm,role:e.target.value})}>
<option value="operator">Operator</option>
<option value="viewer">Viewer</option>
<option value="admin">Admin</option>
</select>
<button>Tạo tài khoản</button>
</form>
</section>
<section className="panel">
<h3>Danh sách tài khoản</h3>
<p>Hiện backend chỉ hỗ trợ xem và tạo tài khoản. Chỉnh sửa vai trò, khóa tài khoản, 2FA và email khôi phục chưa được bật.</p>
<Rows rows={admins} render={x=>
<>
<b>{x.username}</b>
<span>Vai trò: {x.role}</span>
<em>{x.enabled?'Đang hoạt động':'Đã vô hiệu hóa'}</em>
</>}/>
</section>
</>}<footer>Telegram Hub · API v1 · Đăng nhập: {currentAdmin?.username||'Quản trị viên'}</footer>
</main>
</div>}
function Rows({rows=[],render}){return <section className="panel rows">{rows.length?rows.map(x=>
<div className="row" key={x.id}>{render(x)}</div>):<p className="muted">Chưa có dữ liệu.</p>}</section>}
