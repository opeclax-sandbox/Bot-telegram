import React,{useEffect,useState}from'react';
import {LayoutDashboard, Bot, Users, Send, Images, ClipboardList, Shield, LogOut, X, RefreshCw, Menu, Activity, Plus, ArrowUpRight, UserRound, KeyRound} from 'lucide-react';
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
URL.revokeObjectURL(url)}catch(e){setErr(e.message)}}async function loadAdmins(){try{setAdmins(await req('/v1/admins'))}catch(e){setErr(e.message)}}async function load(){if(!token)return;
setLoading(true);
const keys=['dashboard','bots','users','campaigns','media','audit'];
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
useEffect(()=>{if(token&&page==='admins')loadAdmins()},[token,page]);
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
<div className="auth-icon">↻</div>
<h2>Đặt mật khẩu mới</h2>
<p>Tạo mật khẩu mới có ít nhất 8 ký tự cho tài khoản của bạn.</p>
<form onSubmit={confirmPasswordReset}>
<input type="password" minLength="8" autoComplete="new-password" placeholder="Mật khẩu mới (tối thiểu 8 ký tự)" value={resetPassword} onChange={e=>setResetPassword(e.target.value)} required/>
<button>Đặt lại mật khẩu</button>
</form>
</section>:authTabRecover?<section className="auth-card">
<div className="auth-icon">✉</div>
<h2>Khôi phục qua Gmail</h2>
<p>Nhập email khôi phục đã liên kết với tài khoản. Hệ thống sẽ gửi hướng dẫn đặt lại mật khẩu nếu email hợp lệ.</p>
<form onSubmit={requestPasswordReset}>
<label htmlFor="recovery-email">Email khôi phục</label>
<input id="recovery-email" type="email" autoComplete="email" placeholder="name@gmail.com" value={recovery} onChange={e=>setRecovery(e.target.value)} required/>
<button>Gửi liên kết qua email</button>
</form>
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
let nav=[['dashboard','Tổng quan'],['bots','Bots'],['users','Người dùng'],['campaigns','Chiến dịch'],['media','Media'],['profile','Hồ sơ cá nhân'],['audit','Nhật ký'],['admins','Quản trị']];
return <div className="app">
{menuOpen&&<button className="menu-scrim" aria-label="Đóng menu" onClick={()=>setMenuOpen(false)}/>}
<aside className={menuOpen?'navigation open':'navigation'} aria-label="Menu điều hướng">
<div className="nav-brand"><span className="brand-mark">◈</span><div><b>Telegram Hub</b><small>CONTROL CENTER</small></div><button className="nav-close" onClick={()=>setMenuOpen(false)} aria-label="Đóng menu"><X size={18}/></button></div>
<div className="nav-section"><small>WORKSPACE</small>{nav.slice(0,6).map(([id,n])=>
<button key={id} className={page===id?'active':''} onClick={()=>{setPage(id);setMenuOpen(false)}}><span className="nav-symbol">{({dashboard:<LayoutDashboard/>,bots:<Bot/>,users:<Users/>,campaigns:<Send/>,media:<Images/>,profile:<UserRound/>})[id]}</span><span className="nav-label">{n}</span></button>)}</div>
<div className="nav-section"><small>SYSTEM</small>{nav.slice(6).map(([id,n])=>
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
act(()=>req('/v1/campaigns',{method:'POST',body:JSON.stringify({...c,bot_id:Number(c.bot_id),media_id:mediaId?Number(mediaId):null,scheduled_at:schedule?new Date(schedule).toISOString():null})}))}}>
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
<form onSubmit={e=>{e.preventDefault();
act(async()=>{await req('/v1/admins',{method:'POST',body:JSON.stringify({...adminForm,recovery_email:adminForm.recovery_email||null})});
setAdminForm({username:'',password:'',role:'operator',recovery_email:''});
await loadAdmins()})}}>
<input placeholder="Tên đăng nhập" value={adminForm.username} onChange={e=>setAdminForm({...adminForm,username:e.target.value})} required/>
<input type="password" minLength="8" placeholder="Mật khẩu tối thiểu 8 ký tự" value={adminForm.password} onChange={e=>setAdminForm({...adminForm,password:e.target.value})} required/>
<input type="email" placeholder="Email khôi phục tài khoản" value={adminForm.recovery_email} onChange={e=>setAdminForm({...adminForm,recovery_email:e.target.value})}/>
<select value={adminForm.role} onChange={e=>setAdminForm({...adminForm,role:e.target.value})}>
<option value="operator">Operator</option>
<option value="viewer">Viewer</option>
<option value="admin">Admin</option>
</select>
<button>Tạo tài khoản</button>
</form>
</section>
<section className="panel">
<h3>Xác thực hai lớp (2FA)</h3>
<p>Trạng thái: {twofaStatus?.enabled?'Đang bật':'Chưa bật'} · Mã dự phòng còn lại: {twofaStatus?.backup_codes_remaining??'—'}</p>
<button onClick={()=>act(async()=>{let x=await req('/v1/auth/2fa/setup',{method:'POST'});
setTwofa({...twofa,secret:x.secret,uri:x.otpauth_url})})}>Tạo khóa 2FA</button>{twofa.secret&&<>
<p>Nhập thủ công trong Authenticator: <b>{twofa.secret}</b>
</p>
<small>{twofa.uri}</small>
<input placeholder="Mã 6 số" value={twofa.code} onChange={e=>setTwofa({...twofa,code:e.target.value})}/>
<button onClick={()=>act(async()=>{let result=await req('/v1/auth/2fa/enable',{method:'POST',body:JSON.stringify({code:twofa.code})});
setBackupCodes(result.backup_codes||[]);
setTwofaStatus({enabled:true,backup_codes_remaining:(result.backup_codes||[]).length});
setTwofa({secret:'',uri:'',code:''})})}>Xác nhận và bật 2FA</button>
</>}{backupCodes.length>0&&<div className="notice">
<h4>Mã dự phòng 2FA — chỉ hiển thị lần này</h4>
<p>Lưu các mã này ở nơi an toàn. Mỗi mã chỉ sử dụng được một lần.</p>
<pre>{backupCodes.join('\n')}</pre>
<button onClick={()=>setBackupCodes([])}>Đã lưu, ẩn mã</button>
</div>}<input inputMode="numeric" placeholder="Mã Authenticator hiện tại để tạo lại" value={backupCodeOtp} onChange={e=>setBackupCodeOtp(e.target.value)}/>
<button onClick={()=>act(async()=>{let result=await req('/v1/auth/2fa/backup-codes/regenerate',{method:'POST',body:JSON.stringify({code:backupCodeOtp})});
setBackupCodes(result.backup_codes);
setTwofaStatus({enabled:true,backup_codes_remaining:result.backup_codes.length});
setBackupCodeOtp('')})}>Tạo lại mã dự phòng</button>
</section>
<section className="panel">
<h3>Email khôi phục của tài khoản hiện tại</h3>
<p>Trạng thái: {recoveryStatus?.verified?'Đã xác minh':'Chưa xác minh'}{recoveryStatus?.email?' · '+recoveryStatus.email:''}{recoveryStatus?.pending_email?' · Đang chờ xác minh '+recoveryStatus.pending_email:''}</p>
<form onSubmit={e=>{e.preventDefault();
act(async()=>{let j=await req('/v1/auth/recovery-email/request',{method:'POST',body:JSON.stringify({email:recoveryEmail})});
setVerifyMessage(j.message);
setRecoveryStatus({...(recoveryStatus||{}),verified:false,pending_email:recoveryEmail});
setRecoveryEmail('')})}}>
<input type="email" placeholder="Email để nhận liên kết xác minh" value={recoveryEmail} onChange={e=>setRecoveryEmail(e.target.value)} required/>
<button>Gửi liên kết xác minh</button>
</form>
</section>
<Rows rows={admins} render={x=>
<>
<b>{x.username}</b>
<select value={x.role} onChange={e=>act(async()=>{await req('/v1/admins/'+x.id+'/role?role='+e.target.value,{method:'PATCH'});
await loadAdmins()})}>
<option value="admin">Admin</option>
<option value="operator">Operator</option>
<option value="viewer">Viewer</option>
</select>
<em>{x.totp_enabled?'2FA bật':'2FA tắt'}</em>{x.enabled&&<button onClick={()=>act(async()=>{await req('/v1/admins/'+x.id+'/disable',{method:'PATCH'});
await loadAdmins()})}>Vô hiệu hóa</button>}</>}/>
</>}<footer>Telegram Hub · API v1 · Đăng nhập: {currentAdmin?.username||'Quản trị viên'}</footer>
</main>
</div>}
function Rows({rows=[],render}){return <section className="panel rows">{rows.length?rows.map(x=>
<div className="row" key={x.id}>{render(x)}</div>):<p className="muted">Chưa có dữ liệu.</p>}</section>}
