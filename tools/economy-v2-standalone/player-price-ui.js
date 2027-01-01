/* Page wiring of the player price calculator. */
(function(root){
"use strict";
const P=root.ECOV2_PRICE,byId=id=>document.getElementById(id);
const money=v=>v>=1e6?(v/1e6).toLocaleString("it-IT",{maximumFractionDigits:2})+" M CC":Math.round(v/1e3).toLocaleString("it-IT")+" mila CC";
function show(){
 const out=byId("priceResult");
 try{
  const others=byId("priceOthers").value.trim().split(/[\s;]+/).filter(Boolean);
  const read=v=>Number(String(v).replace(",","."));
  const r=P.playerPrice({age:read(byId("priceAge").value),suitabilities:[read(byId("priceSkill").value),...others.map(read)]});
  out.textContent=money(r.low)+" – "+money(r.high)+" (valore centrale "+money(r.value)+"; bonus ruoli +"+(r.bonus*100).toLocaleString("it-IT",{maximumFractionDigits:1})+"%)";
 }catch{out.textContent="Inserisci un'età da 16 a 39 e suitability da 1 a 99.";}
}
for(const id of ["priceAge","priceSkill","priceOthers"])byId(id).oninput=show;
const ages=[16,18,21,24,27,30,33,36];
const row=(tag,cells)=>{const tr=document.createElement("tr");for(const c of cells){const x=document.createElement(tag);x.textContent=c;tr.append(x);}return tr;};
byId("priceHead").append(row("th",["Suitability",...ages.map(a=>a+" anni")]));
for(const s of [55,60,65,70,73,76,79,82,85,88,91])
 byId("priceTable").append(row("td",[s,...ages.map(age=>(P.playerPrice({age,suitabilities:[s]}).value/1e6).toLocaleString("it-IT",{maximumFractionDigits:2}))]));
show();
})(globalThis);
