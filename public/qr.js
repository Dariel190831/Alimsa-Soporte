// Generador de códigos QR sin dependencias (ISO/IEC 18004, modo byte, corrección de errores nivel M).
// Uso: qrSVG('https://...') devuelve un <svg> listo para insertar. Basta para enlaces de hasta ~200 caracteres.
(function(){
'use strict';
// Nivel M: códigos de corrección por bloque y número de bloques, versiones 1 a 40
const ECC_M=[10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28];
const BLK_M=[1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49];
const bit=(x,i)=>((x>>>i)&1)!==0;
function modulosDatos(v){ let r=(16*v+128)*v+64; if(v>=2){ const n=Math.floor(v/7)+2; r-=(25*n-10)*n-55; if(v>=7) r-=36; } return r; }
const palabrasDatos=v=>Math.floor(modulosDatos(v)/8)-ECC_M[v-1]*BLK_M[v-1];
// Aritmética de Reed-Solomon en GF(256)
function gmul(x,y){ let z=0; for(let i=7;i>=0;i--){ z=(z<<1)^((z>>>7)*0x11D); z^=((y>>>i)&1)*x; } return z; }
function divisor(g){ const r=new Array(g).fill(0); r[g-1]=1; let raiz=1;
  for(let i=0;i<g;i++){ for(let j=0;j<g;j++){ r[j]=gmul(r[j],raiz); if(j+1<g) r[j]^=r[j+1]; } raiz=gmul(raiz,2); } return r; }
function resto(datos,div){ const r=new Array(div.length).fill(0);
  for(const b of datos){ const f=b^r.shift(); r.push(0); div.forEach((c,i)=>r[i]^=gmul(c,f)); } return r; }

function qrMatriz(texto){
  const bytes=Array.from(new TextEncoder().encode(texto));
  let v=1; for(;v<=40;v++){ const cc=v<10?8:16; if(4+cc+bytes.length*8<=palabrasDatos(v)*8) break; }
  if(v>40) throw new Error('Texto demasiado largo para un QR');
  const N=v*4+17, cap=palabrasDatos(v)*8;
  // flujo de bits: modo byte (0100), longitud, datos, terminador y relleno
  const bb=[]; const pon=(val,n)=>{ for(let i=n-1;i>=0;i--) bb.push((val>>>i)&1); };
  pon(4,4); pon(bytes.length,v<10?8:16); bytes.forEach(b=>pon(b,8));
  pon(0,Math.min(4,cap-bb.length)); pon(0,(8-bb.length%8)%8);
  for(let p=0xEC;bb.length<cap;p^=0xEC^0x11) pon(p,8);
  const datos=[]; for(let i=0;i<bb.length;i+=8){ let b=0; for(let j=0;j<8;j++) b=(b<<1)|bb[i+j]; datos.push(b); }
  // bloques con corrección de errores, intercalados
  const nb=BLK_M[v-1], ne=ECC_M[v-1], brutas=Math.floor(modulosDatos(v)/8), cortos=nb-brutas%nb, largoCorto=Math.floor(brutas/nb);
  const div=divisor(ne), bloques=[];
  for(let i=0,k=0;i<nb;i++){ const d=datos.slice(k,k+largoCorto-ne+(i<cortos?0:1)); k+=d.length;
    const e=resto(d,div); if(i<cortos) d.push(0); bloques.push(d.concat(e)); }
  const final=[];
  for(let i=0;i<bloques[0].length;i++) bloques.forEach((b,j)=>{ if(i!==largoCorto-ne||j>=cortos) final.push(b[i]); });
  // matriz y patrones fijos
  const m=[...Array(N)].map(()=>new Array(N).fill(false)), fn=[...Array(N)].map(()=>new Array(N).fill(false));
  const fija=(x,y,d)=>{ m[y][x]=d; fn[y][x]=true; };
  for(let i=0;i<N;i++){ fija(6,i,i%2===0); fija(i,6,i%2===0); }
  const buscador=(cx,cy)=>{ for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++){ const x=cx+dx,y=cy+dy;
    if(x>=0&&x<N&&y>=0&&y<N){ const d=Math.max(Math.abs(dx),Math.abs(dy)); fija(x,y,d!==2&&d!==4); } } };
  buscador(3,3); buscador(N-4,3); buscador(3,N-4);
  if(v>=2){ const na=Math.floor(v/7)+2, paso=v===32?26:Math.ceil((v*4+4)/(na*2-2))*2, pos=[6];
    for(let p=N-7;pos.length<na;p-=paso) pos.splice(1,0,p);
    pos.forEach((a,i)=>pos.forEach((b,j)=>{ if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0)) return;
      for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) fija(a+dx,b+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1); })); }
  const formato=mask=>{ const d=(0<<3)|mask; let r=d; for(let i=0;i<10;i++) r=(r<<1)^((r>>>9)*0x537); const b=((d<<10)|r)^0x5412;
    for(let i=0;i<=5;i++) fija(8,i,bit(b,i)); fija(8,7,bit(b,6)); fija(8,8,bit(b,7)); fija(7,8,bit(b,8));
    for(let i=9;i<15;i++) fija(14-i,8,bit(b,i));
    for(let i=0;i<8;i++) fija(N-1-i,8,bit(b,i)); for(let i=8;i<15;i++) fija(8,N-15+i,bit(b,i)); fija(8,N-8,true); };
  formato(0);
  if(v>=7){ let r=v; for(let i=0;i<12;i++) r=(r<<1)^((r>>>11)*0x1F25); const b=(v<<12)|r;
    for(let i=0;i<18;i++){ const a=N-11+i%3, c=Math.floor(i/3); fija(a,c,bit(b,i)); fija(c,a,bit(b,i)); } }
  // colocar los datos en zigzag
  let i=0;
  for(let der=N-1;der>=1;der-=2){ if(der===6) der=5;
    for(let vert=0;vert<N;vert++) for(let j=0;j<2;j++){ const x=der-j, sube=((der+1)&2)===0, y=sube?N-1-vert:vert;
      if(!fn[y][x]&&i<final.length*8){ m[y][x]=bit(final[i>>>3],7-(i&7)); i++; } } }
  // máscara: se prueban las 8 y se elige la de menor penalización
  const mascara=k=>{ for(let y=0;y<N;y++) for(let x=0;x<N;x++){ if(fn[y][x]) continue; let inv;
    switch(k){ case 0:inv=(x+y)%2===0;break; case 1:inv=y%2===0;break; case 2:inv=x%3===0;break; case 3:inv=(x+y)%3===0;break;
      case 4:inv=(Math.floor(x/3)+Math.floor(y/2))%2===0;break; case 5:inv=x*y%2+x*y%3===0;break;
      case 6:inv=(x*y%2+x*y%3)%2===0;break; default:inv=((x+y)%2+x*y%3)%2===0; }
    if(inv) m[y][x]=!m[y][x]; } };
  const penal=()=>{ let p=0, osc=0;
    for(let a=0;a<N;a++){ for(const fila of [true,false]){ let run=1;
      for(let b=1;b<=N;b++){ const c=b<N&&(fila?m[a][b]===m[a][b-1]:m[b][a]===m[b-1][a]); if(c) run++; else { if(run>=5) p+=run-2; run=1; } }
      for(let b=0;b+6<N;b++){ const g=k=>fila?m[a][b+k]:m[b+k][a];
        if(g(0)&&!g(1)&&g(2)&&g(3)&&g(4)&&!g(5)&&g(6)) p+=40; } } }
    for(let y=0;y+1<N;y++) for(let x=0;x+1<N;x++){ const c=m[y][x]; if(c===m[y][x+1]&&c===m[y+1][x]&&c===m[y+1][x+1]) p+=3; }
    m.forEach(f=>f.forEach(c=>{ if(c) osc++; })); p+=Math.floor(Math.abs(osc*20-N*N*10)/(N*N))*10; return p; };
  let mejor=0, minP=Infinity;
  for(let k=0;k<8;k++){ mascara(k); formato(k); const p=penal(); if(p<minP){ minP=p; mejor=k; } mascara(k); }
  mascara(mejor); formato(mejor);
  return m;
}

function qrSVG(texto,{margen=4,clase='qr'}={}){
  const m=qrMatriz(texto), N=m.length, t=N+margen*2; let d='';
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) if(m[y][x]) d+=`M${x+margen} ${y+margen}h1v1h-1z`;
  return `<svg class="${clase}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
if(typeof window!=='undefined'){ window.qrSVG=qrSVG; window.qrMatriz=qrMatriz; }
if(typeof module!=='undefined') module.exports={qrSVG,qrMatriz};
})();
