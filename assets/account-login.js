(()=>{'use strict';
const ui=window.fcAccountUI;if(!ui||ui.redirecting)return;
const copy={
 en:['Sign in','Email','Password','Sign in','Signing in…','Invalid credentials or unverified account.','Sign-in unavailable.','Please try again later.'],
 it:['Accedi','Email','Password','Accedi','Accesso in corso…','Credenziali non valide o email non verificata.','Accesso non disponibile.','Riprova più tardi.'],
 de:['Anmelden','E-Mail','Passwort','Anmelden','Anmeldung läuft…','Ungültige Zugangsdaten oder nicht bestätigte E-Mail.','Anmeldung nicht verfügbar.','Bitte später erneut versuchen.'],
 es:['Acceder','Correo electrónico','Contraseña','Acceder','Accediendo…','Credenciales incorrectas o correo sin verificar.','Acceso no disponible.','Inténtalo más tarde.'],
 fr:['Se connecter','E-mail','Mot de passe','Se connecter','Connexion…','Identifiants incorrects ou e-mail non vérifié.','Connexion indisponible.','Veuillez réessayer plus tard.']};

const registrationText={en:'Create an account',it:'Crea un account',de:'Konto erstellen',es:'Crear una cuenta',fr:'Créer un compte'};
const recoveryText={en:'Forgot your password?',it:'Password dimenticata?',de:'Passwort vergessen?',es:'¿Olvidaste tu contraseña?',fr:'Mot de passe oublié ?'};
const form=document.getElementById('account-login'),message=document.getElementById('message'),button=document.getElementById('submit');
let submitting=false,t=copy[ui.language];
ui.bind(locale=>{
 const next=copy[locale];ui.translateStatus(t,next);t=next;
 for(const [id,i] of [['heading',0],['email-label',1],['password-label',2]])document.getElementById(id).textContent=t[i];
 button.textContent=t[submitting?4:3];
 document.getElementById('register-link').textContent=registrationText[locale];
 document.getElementById('recovery-link').textContent=recoveryText[locale];
 document.title=t[0]+' — Football Conductor';
});
let returning=false;
const returnAfterLogin=()=>{if(returning)return;location.replace(window.fcLoginReturn.take());returning=true};
window.addEventListener('pageshow',event=>{if(event.persisted){returning=false;submitting=false;form.reset();button.disabled=false;button.textContent=t[3]}});
(async()=>{
 // Profile has already received a 401. Consume this one-time marker so Login
 // does not immediately reissue the same unauthorized session request.
 try{
  const key='fc:player:skip-login-session-probe:v1';
  const skip=window.sessionStorage.getItem(key)==='1';
  window.sessionStorage.removeItem(key);
  if(skip)return;
 }catch{/* storage disabled: perform the normal session check */}
 try{const r=await fetch('/api/account/session',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const value=await r.json();if(!submitting&&value?.authenticated===true&&typeof value?.actor?.id==='string')returnAfterLogin();}catch{/* Restore failures leave the login available. */}})();
form.addEventListener('submit',async e=>{
 e.preventDefault();if(submitting)return;submitting=true;button.disabled=true;button.textContent=t[4];ui.feedback(message,'');
 const values=new FormData(form),password=String(values.get('password')||'');
 try{
  const r=await fetch('/api/account/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:String(values.get('email')||''),password})});
  if(!r.ok){ui.feedback(message,r.status===401?t[5]:r.status===429?t[7]:t[6]);return;}
  window.fcInboxNavigation?.invalidate();
  window.fcClubTrainingNavigation?.invalidate();
  try{
   for(const key of ['fc:admin:permissions:v1','fc:admin:nav-visible:v1','fc:player:anonymous:v1','fc:player:skip-login-session-probe:v1'])window.sessionStorage.removeItem(key);
  }catch{/* storage disabled */}
  // Keep the submitted state visible until navigation commits. Resetting the
  // form and re-enabling Sign in here caused an intermediate idle frame.
  returnAfterLogin();
 }catch{ui.feedback(message,t[6]);}finally{if(!returning){submitting=false;button.disabled=false;button.textContent=t[3];}}
});
})();
