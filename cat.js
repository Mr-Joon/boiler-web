// 모니터의 작동 상태를 누르면 뜨는 애옹이 팝업. 보기만 하며 보일러에는 명령을 보내지 않습니다.
import { $, el } from "./core.js?v=1.23.0";

// ==================== 그림 (360×300) ====================
const K="#3A2A33",W="#FFFFFF",S="#ECE6F1",P="#FFB3BF",R="#F0524A",B="#3FA2F2",Y="#FFBE2E";
const ln=(w=6)=>`stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const p=(d,f="none",w=6,x="")=>`<path d="${d}" fill="${f}" ${ln(w)} ${x}/>`;
const oval=(x,y,a,b,f,w=6,x2="")=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${w?ln(w):""} ${x2}/>`;
const g=(c,x,t="")=>`<g${c?` class="${c}"`:""}${t?` transform="${t}"`:""}>${x}</g>`;
const HEAD="M-80 10C-84-18-76-40-60-52C-64-66-64-82-58-92C-54-98-46-95-38-88C-31-82-25-76-20-70Q0-74 20-70C25-76 31-82 38-88C46-95 54-98 58-92C64-82 64-66 60-52C76-40 84-18 80 10C76 46 44 58 0 58C-44 58-76 46-80 10Z";
const eye=(x,c,s=1)=>g("",oval(x,2,15*s,18*s,c,5)+oval(x,3,8.5*s,12*s,K,0)+oval(x-5*s,-5*s,5*s,6*s,W,0)+oval(x+5*s,9*s,2.6*s,3*s,W,0));
const EYES={
 star:g("blink",eye(-36,B,1.08)+eye(36,Y,1.08)),
 open:g("blink",eye(-36,B)+eye(36,Y)),
 sleep:p("M-52 2q15 13 30 0M22 2q15 13 30 0"),
 bliss:p("M-52 6q15-18 30 0M22 6q15-18 30 0","none",7),
 shock:oval(-36,-2,19,22,W,5)+oval(36,-2,19,22,W,5)+oval(-36,0,6.5,7.5,B,4)+oval(36,0,6.5,7.5,Y,4),
 heart:[-36,36].map(x=>`<g transform="translate(${x} 2)"><g class="beat">${p("M0 17C-26-1-18-21-7-19Q-1-18 0-10Q1-18 7-19C18-21 26-1 0 17Z","#FF5C7A",5)}</g></g>`).join(""),
 dizzy:[[-36,B],[36,Y]].map(([x,c])=>oval(x,2,17,18,W,5)+`<g transform="translate(${x} 2)"><path class="swirl" d="M0 0q4-5 7 0q1 8-7 8q-10-1-9-10q3-10 13-8" fill="none" stroke="${c}" stroke-width="4.500" stroke-linecap="round"/></g>`).join(""),
 wink:g("",eye(-36,B)+p("M24-8L48 2L24 12"))
};
const MOUTH={
 w:p("M-13 22q7 10 13 0q6 10 13 0","none",5),
 grin:p("M-19 21q9 4 19-1q10 5 19 1q1 27-19 27q-20 0-19-27Z",R,5)+`<path d="M-9 41q9-9 18 0q-9 7-18 0Z" fill="${P}"/>`,
 tiny:oval(0,27,5,6,R,4), flat:p("M-9 26q9-5 18 0","none",5),
 scream:p("M-22 24q22-12 44 0q5 30-22 31q-27-1-22-31Z",R,5)+`<path d="M-11 47q11-10 22 0q-10 7-22 0Z" fill="${P}"/>`
};
const head=(e,m,{blush=1,ears=""}={})=>p(HEAD,W)+`<path d="M-52-82q-5 12-2 23l22-10ZM52-82q5 12 2 23l-22-10Z" fill="${P}"/>`+(blush?`<ellipse cx="-60" cy="25" rx="11" ry="7" fill="${blush>1?"#FF8C8C":P}"/><ellipse cx="60" cy="25" rx="11" ry="7" fill="${blush>1?"#FF8C8C":P}"/>`:"")+(blush>1?p("M-65 23l3 5M-58 22l3 5M55 23l3 5M62 22l3 5","none",2.5):"")+EYES[e]+`<path d="M-5 14h10l-5 6Z" fill="${K}" ${ln(3)}/>`+MOUTH[m]+p("M-76 8l-17-4M-75 18l-17 3M76 8l17-4M75 18l17 3","none",3.5);
const tag=(x,y,z=1,r=0)=>g("tag",`<rect x="-33" y="0" width="66" height="27" rx="11" fill="#FFD54F" ${ln(4)}/><text x="0" y="20" text-anchor="middle" font-weight="800" font-size="18" fill="${K}">애옹이</text>`,`translate(${x} ${y}) rotate(${r}) scale(${z})`);
const say=(t,x,y,s,c,r=0,cl="word")=>g(cl,`<text x="${x}" y="${y}" text-anchor="middle" transform="rotate(${r} ${x} ${y})" font-weight="900" font-size="${s}" fill="${c}" stroke="${K}" stroke-width="${Math.max(6,s/5)}" paint-order="stroke" stroke-linejoin="round">${t}</text>`);
const body=(x="")=>p("M-44 42C-60 78-60 112-44 124Q0 134 44 124C60 112 60 78 44 42Z",W)+x;
const foot=p("M-44 122q2-17 20-17t20 17q-20 8-40 0ZM4 122q2-17 20-17t20 17q-20 8-40 0Z",W,5);
const collar=p("M-46 60Q0 88 46 60","none",15)+`<path d="M-46 60Q0 88 46 60" fill="none" stroke="${R}" stroke-width="8" stroke-linecap="round"/>`;
const tail=(d)=>g("tail",`<path d="${d}" fill="none" stroke="${K}" stroke-width="27" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${W}" stroke-width="15" stroke-linecap="round"/>`);
const flame=(x,y,z,c="fire")=>`<g transform="translate(${x} ${y}) scale(${z})"><g class="${c}">${p("M2-62C8-44 32-34 32-6C32 14 18 26 0 26C-18 26-32 14-32-6C-32-20-24-28-20-38C-14-34-12-30-10-24C-2-34 4-46 2-62Z","#FF5A36",7)}<path d="M2-24C4-14 16-8 16 4C16 14 9 20 0 20C-9 20-16 14-16 4C-16-4-11-8-9-14C-5-12-4-9-3-6C1-10 3-16 2-24Z" fill="#FFD54F"/></g></g>`;
const spark=(x,y,z,c="#FFD54F")=>`<path transform="translate(${x} ${y}) scale(${z})" d="M0-16Q3-3 16 0Q3 3 0 16Q-3 3-16 0Q-3-3 0-16Z" fill="${c}" ${ln(4)}/>`;
const CAT={
 run:()=>p("M22 262q20-13 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0v26H22Z","#FF8A3D")+flame(46,222,1.02)+flame(318,222,1.02,"fire f2")+flame(84,240,.55,"fire f2")+flame(282,240,.55)
  +g("melt",p("M76 262C62 214 96 176 180 176C264 176 298 214 284 262Q180 276 76 262Z",W)+p("M96 262q4-20 26-20t26 20q-26 7-52 0ZM212 262q4-20 26-20t26 20q-26 7-52 0Z",W,5)+`<g transform="translate(180 150)">${g("nod",head("bliss","grin",{blush:2}))}</g>`+p("M142 214Q180 236 218 214","none",15)+`<path d="M142 214Q180 236 218 214" fill="none" stroke="${R}" stroke-width="8" stroke-linecap="round"/>`+tag(180,222))
  +g("steam",p("M108 52q-10-11 0-22t0-22M252 52q-10-11 0-22t0-22","none",0)+`<path d="M92 62q-11-12 0-24t0-24M268 62q-11-12 0-24t0-24" fill="none" stroke="#FFB27A" stroke-width="8" stroke-linecap="round"/>`)+say("뜨끈뜨끈",180,40,36,"#FFB27A",-3),
 stop:()=>p("M34 250q-8-32 24-36H176V276H52Q36 272 34 250Z","#F5E3C8")
  +g("breath",p("M150 276C150 196 186 172 244 172C310 172 336 210 334 276Z","#7FA6E8")+p("M152 232Q170 176 226 173Q206 196 206 236Q180 244 152 232Z","#CFE0FF",5)+`<g fill="#DCE8FF"><circle cx="246" cy="206" r="8"/><circle cx="296" cy="214" r="8"/><circle cx="270" cy="244" r="8"/><circle cx="312" cy="252" r="8"/><circle cx="228" cy="258" r="8"/></g>`)
  +`<g transform="translate(118 196) rotate(-7)">${g("doze",head("sleep","tiny")+g("bubble",oval(21,32,17,17,"#BFE6FF",4)+`<ellipse cx="15" cy="25" rx="4" ry="5" fill="#fff"/>`))}</g>`+""+tag(252,216,1.05,-4)
  +p("M14 282H346","none",7)+g("zz",["z","z","Z"].map((z,i)=>`<text x="${200+i*34}" y="${122-i*32}" font-weight="900" font-size="${28+i*13}" fill="#CFE0FF" stroke="${K}" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${z}</text>`).join(""))+say("쿨쿨",66,70,38,"#A9CBFF",-8,"word slowword"),
 soon:(t="3분")=>p("M70 282H290","none",7)+g("jump",`<g transform="translate(118 156)">${tail("M-40 112Q-86 118-94 92")}${body()}${foot}${collar}${tag(0,73)}${g("nod",head("star","grin"))}${g("arm",p("M-46 70Q-92 50-90 22Q-74 10-66 28Q-62 46-42 56",W))}</g>`)
  +g("sign",p("M276 274V150","none",12)+`<path d="M276 274V150" stroke="#C88A4B" stroke-width="5"/>`+`<rect x="216" y="92" width="122" height="72" rx="12" fill="#FFF3CF" ${ln(6)}/><text x="277" y="142" class="left" text-anchor="middle" font-weight="900" font-size="40" fill="${R}">${t}</text>`)+g("jump",p("M158 222Q232 196 290 214Q296 236 272 240Q214 232 160 246",W))
  +spark(214,62,.7)+spark(336,196,.9)+say("두근두근",266,46,36,"#FFD54F",4),
 bad:()=>p("M70 282H290","none",7)+g("shake",`<g transform="translate(180 152)">${`<path d="M44 108L78 112L74 98L100 96L90 80L112 68L94 58L106 40L84 42L78 28L66 46L62 84Z" fill="${W}" ${ln(6)}/>`}${body()}${foot}${collar}${tag(0,73)}${head("shock","scream",{blush:0})}${p("M-54 72Q-92 62-84 22Q-70 14-62 32Q-58 52-40 60",W)}${p("M54 72Q92 62 84 22Q70 14 62 32Q58 52 40 60",W)}<path d="M-52-30q12-10 24-6M52-30q-12-10-24-6" fill="none" ${ln(5)}/><path d="M-22-58v16M0-62v20M22-58v16" stroke="#8FA3D9" stroke-width="5" stroke-linecap="round"/></g>`)
  +g("drop",`<path d="M70 96q-16 22 0 30q16-8 0-30ZM292 96q-16 22 0 30q16-8 0-30Z" fill="#8FD3FF" ${ln(4)}/>`)+say("으악!",64,62,42,"#FF7A6B",-12,"word")+say("!!",312,70,50,"#FF7A6B",10,"word"),
 away:()=>p("M24 282H336","none",7)+g("walk",`<g transform="translate(140 158)">${tail("M40 108Q92 112 92 74")}${p("M30 50C74 44 84 66 82 92C80 116 56 118 38 112Z","#4FB98B")}${body()}${foot}${collar}${tag(0,73)}${head("wink","w")}${p("M-66-54Q-62-112 0-114Q62-112 66-54Q0-76-66-54Z","#FFD54F")}${p("M-90-50Q0-88 90-50Q0-64-90-50Z","#FFD54F")}${g("arm",p("M-46 66Q-90 44-88 18Q-72 8-64 26Q-60 44-40 54",W))}</g>`)+say("다녀올게~",280,52,32,"#CBC1D6",6),
 hand:()=>p("M24 282H336","none",7)+`<path d="M46 282v-26q0-10 10-10h72q10 0 10 10v26Z" fill="#8C95A8" ${ln(6)}/>`+g("btn",`<path d="M62 246v-14q0-12 30-12t30 12v14Z" fill="#54D39A" ${ln(6)}/>`)+`<g transform="translate(214 152)">${tail("M40 108Q92 104 84 64")}${body()}${foot}${collar}${tag(0,73)}${g("nod",head("open","w"))}${g("press",p("M-34 60Q-96 32-136 60Q-142 80-122 82Q-92 66-52 92",W))}</g>`+say("꾹!",84,116,50,"#7BE0B8",-10)
};
const heart=(x,y,z,c="#FF6B8A",d=0)=>`<g transform="translate(${x} ${y}) scale(${z})"><g class="float" data-delay="${d}">${p("M0 17C-26-1-18-21-7-19Q-1-18 0-10Q1-18 7-19C18-21 26-1 0 17Z",c,5)}</g></g>`;
const up=p("M-46 70Q-96 44-92 8Q-76-6-68 14Q-64 42-42 56",W)+p("M46 70Q96 44 92 8Q76-6 68 14Q64 42 42 56",W);
const stand=(e,m,{x=180,y=156,arms="",extra="",hat="",blush=1}={})=>`<g transform="translate(${x} ${y})">${tail("M40 108Q92 104 84 64")}${body()}${foot}${collar}${tag(0,73)}${head(e,m,{blush})}${hat}${arms}${extra}</g>`;
const fish=(x,y,z)=>`<g transform="translate(${x} ${y}) scale(${z})">${p("M36 0L62-18V18Z","#6FB7F2")}${p("M-44 0Q-8-32 40 0Q-8 32-44 0Z","#8FCBFF")}<circle cx="-22" cy="-4" r="4.500" fill="${K}"/>${p("M-4-10q8 10 0 20M12-9q7 9 0 18","none",4)}</g>`;
const line=p("M40 282H320","none",7);
const REACT={
 hi:()=>line+g("rjump",stand("star","grin",{arms:g("",up)}))+spark(304,60,1.1)+spark(326,120,.7)+spark(40,150,.8)+say("야옹!",62,72,40,"#FFD54F",-10),
 love:()=>line+g("rsway",stand("heart","w",{blush:2}))+heart(56,200,1,"#FF6B8A",0)+heart(306,190,1.2,"#FF8FB0",.25)+heart(80,120,.75,"#FFB3C6",.5)+heart(290,104,.8,"#FF6B8A",.4)+say("좋아~",180,36,40,"#FF8FB0",4),
 spin:()=>line+g("rspin",stand("dizzy","tiny",{arms:up}))+say("빙글빙글",180,36,36,"#A9CBFF",-3),
 punch:()=>line+stand("open","grin",{x:200})+g("rpunch",p("M20 214C10 140 48 92 104 92C160 92 196 140 184 210C172 262 120 276 84 268C44 264 24 246 20 214Z",W,8)+`<g fill="#FFB3BF" ${ln(5)}><path d="M68 216Q70 178 102 178Q136 180 138 216Q128 238 102 234Q78 238 68 216Z"/><ellipse cx="52" cy="168" rx="14" ry="18"/><ellipse cx="82" cy="138" rx="14" ry="18"/><ellipse cx="122" cy="138" rx="14" ry="18"/><ellipse cx="153" cy="168" rx="14" ry="18"/></g>`)+say("냥펀치!",250,40,40,"#FF9A5C",5),
 eat:()=>line+g("rchew",stand("open","grin",{blush:2}))+g("rfish",fish(180,214,.95))+say("냠냠",64,70,42,"#8FD3FF",-8)+say("냠!",308,96,34,"#8FD3FF",8),
 jelly:()=>line+g("rjelly",stand("wink","w",{blush:2}))+say("말랑말랑",180,36,36,"#FFB3C6",3),
 party:()=>line+Array.from({length:26},(_,i)=>`<g transform="translate(${14+i*13.3} ${(i*53)%90})"><rect class="conf" data-delay="${-(i*.137%1.4).toFixed(2)}" width="${i%3?9:12}" height="${i%2?13:8}" rx="2" fill="${["#FFD54F","#FF6B8A","#7BE0B8","#8FCBFF","#C9B8FF"][i%5]}"/></g>`).join("")+`<g transform="translate(40 50) scale(.83)">`+g("rjump",stand("star","grin",{arms:up,x:168,hat:p("M-30-66L2-128L32-66Q0-78-30-66Z","#C9B8FF")+`<circle cx="2" cy="-128" r="10" fill="#FFD54F" ${ln(5)}/><path d="M-18-88q20 6 36-4M-9-106q11 4 20-2" fill="none" stroke="#FF6B8A" stroke-width="6" stroke-linecap="round"/>`}))+"</g>"+say("애옹 파티!",82,44,32,"#FFD54F",-6)
};

// 다가오면 하는 인사. 이름 뒤의 조건이 맞을 때만 나옵니다.
const wave=g("arm",p("M-46 70Q-96 44-92 8Q-76-6-68 14Q-64 42-42 56",W));
const scarf=p("M-50 58Q0 92 50 58Q56 76 44 84Q0 106-44 84Q-56 76-50 58Z",R)+p("M26 86L48 88L54 126L30 128Z",R)+`<path d="M31 112l21-2M29 100l21-2" stroke="${W}" stroke-width="4"/>`;
const snow=(x,y,z,d)=>`<g transform="translate(${x} ${y}) scale(${z})"><g class="snow" data-delay="${d}"><path d="M0-14V14M-12-7L12 7M-12 7L12-7" stroke="#CFE9FF" stroke-width="5" stroke-linecap="round"/></g></g>`;
const GREET={
 wave:()=>line+g("rjump",stand("star","grin",{arms:wave,x:172}))+heart(312,150,.9)+spark(40,150,.8)+say("어서 와~!",180,42,42,"#FFD54F",-4),
 peek:()=>`<defs><clipPath id="catBox"><path d="M0-60H360V206H0Z"/></clipPath></defs><g clip-path="url(#catBox)">${g("peek",`<g transform="translate(180 150) scale(1.1)">${head("star","grin",{blush:2})}</g>`)}</g>`+p("M34 206H326V282H34Z","#C88A4B",7)+p("M34 232H326","none",4)+p("M104 216q0-30 24-30t24 30q-24 10-48 0ZM208 216q0-30 24-30t24 30q-24 10-48 0Z",W)+say("까꿍!",180,40,46,"#FF8FB0",-4),
 five:()=>line+stand("star","grin",{x:130})+g("five",p("M178 226Q200 150 232 132","none",34)+`<path d="M178 226Q200 150 232 132" fill="none" stroke="${W}" stroke-width="23" stroke-linecap="round"/><g transform="translate(252 104)">${oval(0,0,42,44,W)}<g fill="${P}"><ellipse cx="0" cy="12" rx="16" ry="13"/><circle cx="-22" cy="-8" r="8"/><circle cx="-7" cy="-21" r="8"/><circle cx="10" cy="-21" r="8"/><circle cx="24" cy="-7" r="8"/></g></g>`)+spark(318,70,1)+spark(322,150,.8)+say("하이파이브!",170,36,34,"#7BE0B8",-3),
 come:()=>line+g("come",g("walk",stand("bliss","grin",{blush:2,arms:up})))+`<path d="M30 250h34M18 226h34M30 202h24" stroke="#CBC1D6" stroke-width="7" stroke-linecap="round"/>`+say("우다다다!",190,36,38,"#FF9A5C",-4),
 miss:()=>line+g("rsway",stand("heart","w",{blush:2}))+heart(56,200,1,"#FF6B8A",0)+heart(306,190,1.2,"#FF8FB0",.25)+heart(80,120,.75,"#FFB3C6",.5)+heart(290,104,.8,"#FF6B8A",.4)+say("보고 싶었어~",180,36,34,"#FF8FB0",3),
 gift:()=>line+g("rsway",stand("open","w",{x:150,blush:2,arms:p("M46 74Q84 76 108 92Q104 112 84 106Q60 98 38 98",W)}))+g("rjump",fish(284,216,.95))+spark(330,160,.8)+say("선물이야!",180,36,38,"#8FD3FF",3),
 morning:()=>`<g transform="translate(300 84)"><g class="sun">${Array.from({length:8},(_,i)=>`<path d="M0-40V-52" transform="rotate(${i*45})" stroke="${Y}" stroke-width="7" stroke-linecap="round"/>`).join("")}${oval(0,0,28,28,"#FFD54F",5)}</g></g>`+line+g("breath",stand("bliss","grin",{x:160,arms:up}))+say("좋은 아침!",150,36,38,"#FFD54F",-3),
 cold:()=>line+g("rsway",stand("open","w",{blush:2,extra:scarf+tag(-8,80)}))+snow(50,90,1,0)+snow(316,110,1.1,-.6)+snow(74,190,.8,-1.1)+snow(298,220,.9,-1.6)+say("밖에 추웠지?",180,36,34,"#A9CBFF",-3)
};
const WHEN={
 morning:()=>{const hour=(new Date().getUTCHours()+9)%24;return hour>=6&&hour<10},
 cold:()=>(info?.outside??99)<=0
};

// ==================== 팝업 ====================
const box = $("cat"), stage = $("catStage"), PARTY = 10; // 열 번째마다 파티
let info = null, shown = "", count = 0, timer = 0, greeted = false; // greeted: 다가와서 저절로 열린 경우
/** 모두 한 번씩 나온 뒤에 다시 섞고, 이어서 같은 것이 나오지 않게 고릅니다. */
function picker(list) {
  let bag = [], last = "";
  return () => {
    bag = bag.filter((k) => list().includes(k));
    if (!bag.length) {
      bag = list().map((k) => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
      if (bag[0] === last) bag.push(bag.shift());
    }
    return last = bag.shift();
  };
}
const nextReact = picker(() => Object.keys(REACT).filter((k) => k !== "party"));
const nextGreet = picker(() => Object.keys(GREET).filter((k) => WHEN[k]?.() ?? true));

function put(svg) {
  stage.innerHTML = `<svg class="cat" viewBox="0 0 360 300" aria-hidden="true">${svg}</svg>`; // 위의 그림만 넣습니다. 서버에서 받은 글자는 넣지 않습니다.
  for (const node of stage.querySelectorAll("[data-delay]")) node.style.animationDelay = `${node.dataset.delay}s`;
}
/** 지금 상태의 모습. 같은 모습이면 움직임이 처음으로 돌아가지 않게 그대로 둡니다. */
function pose() {
  if (timer || shown === info.pose) return label();
  shown = info.pose;
  put(CAT[shown]());
  label();
}
const label = () => { const text = stage.querySelector(".left"); if (text) text.textContent = info.sign ?? ""; };

/** 글자 너비를 어림해 한 줄에 들어가는 크기로 적습니다. */
const fit = (text) => Math.min(8, 39 / [...text].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? .93 : c === " " ? .25 : c === "℃" ? 1 : .6), 0));
function show() {
  if (!box.open || !info) return;
  box.dataset.kind = info.pose;
  $("catTitle").textContent = info.title;
  $("catBig").textContent = info.big;
  $("catBig").style.setProperty("--size", fit(info.big));
  $("catBar").hidden = info.ratio == null;
  $("catBar").firstElementChild.style.width = `${Math.round(Math.min(1, Math.max(0, info.ratio ?? 0)) * 100)}%`;
  $("catNote").textContent = info.note;
  $("catWater").textContent = info.water;
  $("catRoom").textContent = info.room;
  pose();
}

/** 모니터가 새로 그려질 때마다 내용을 받습니다. { pose, title, big, ratio, note, water, room, sign, outside } */
export function setCat(next) {
  info = next;
  show();
}
export function openCat() {
  if (!info || box.open) return;
  rest();
  box.showModal();
  show();
}
/** 누가 다가왔을 때: 4초 동안 인사하고 지금 상태로 바뀝니다. */
export function greetCat() {
  if (!info || document.querySelector("dialog[open]")) return;
  openCat();
  greeted = true;
  $("catClose").blur(); // 누르지 않았는데 × 에 테두리가 보이지 않게
  react(GREET[nextGreet()](), 4000);
}
export const closeCat = () => { if (box.open) box.close(); };
/** 떠났을 때: 저절로 열린 것만 닫습니다. */
export const byeCat = () => { if (greeted) closeCat(); };
/** 잠깐 다른 모습을 보여 주고 지금 상태로 돌아갑니다. */
function react(svg, time) {
  put(svg);
  clearTimeout(timer);
  timer = setTimeout(() => { rest(); if (box.open) pose(); }, time);
}
function rest() {
  clearTimeout(timer);
  [timer, shown, count] = [0, "", 0];
}
box.addEventListener("close", () => { rest(); greeted = false; stage.replaceChildren(); });
box.onclick = (e) => { if (e.target === box) box.close(); }; // 바깥쪽
$("catClose").onclick = () => box.close();

// 누를 때마다 다른 반응. 여섯 가지가 모두 나온 뒤에 다시 섞습니다.
stage.onclick = () => {
  const next = ++count % PARTY ? nextReact() : "party";
  react(REACT[next](), next === "party" ? 3600 : 1900);
  if (count > 1) stage.append(el("span", { className: "count", textContent: `${count}번` }));
};
