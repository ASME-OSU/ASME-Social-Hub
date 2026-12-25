// Drawn Story backgrounds. Each is an SVG that fills the 1080 × 1920 page, made
// only from the colors it is given, so the editor's samples, the live preview and
// the published image all match. Positions are fixed: the same design always
// draws the same picture.
const W=1080,H=1920,TAU=Math.PI*2;
const n=value=>Math.round(value);
function sequence(seed){let state=seed;return ()=>{state=(state*16807)%2147483647;return state/2147483647;};}
const polar=(cx,cy,r,angle)=>`${n(cx+r*Math.cos(angle))} ${n(cy+r*Math.sin(angle))}`;

function contour(cx,cy,r,phase){
  const points=[];
  for(let i=0;i<56;i++){const t=i/56*TAU;points.push(polar(cx,cy,r*(1+.13*Math.sin(3*t+phase)+.07*Math.sin(5*t-phase*1.7)),t));}
  return `M${points.join('L')}Z`;
}
function gear(cx,cy,r,teeth,turn=0){
  const step=TAU/teeth,root=r*.86,points=[];
  for(let i=0;i<teeth;i++){const t=i*step+turn;points.push(polar(cx,cy,root,t-step*.29),polar(cx,cy,r,t-step*.17),polar(cx,cy,r,t+step*.17),polar(cx,cy,root,t+step*.29));}
  const circle=(size)=>`M${n(cx-size)} ${n(cy)}a${n(size)} ${n(size)} 0 1 0 ${n(size*2)} 0a${n(size)} ${n(size)} 0 1 0 ${n(-size*2)} 0Z`;
  const holes=Array.from({length:6},(_,i)=>{const [x,y]=polar(cx,cy,r*.52,i*TAU/6+turn).split(' ').map(Number),s=n(r*.14);return `M${x-s} ${y}a${s} ${s} 0 1 0 ${s*2} 0a${s} ${s} 0 1 0 ${-s*2} 0Z`;}).join('');
  return `M${points.join('L')}Z${holes}${circle(r*.2)}`;
}
function wave(y,height,length,shift){
  let path=`M${-shift} ${y}`;
  for(let x=-shift;x<W+length;x+=length)path+=`q${n(length/4)} ${-height} ${n(length/2)} 0t${n(length/2)} 0`;
  return path;
}
const DRAW={
  'contour-lines':([a,b])=>{
    const rings=(cx,cy,count,start,phase,color)=>Array.from({length:count},(_,i)=>`<path d="${contour(cx,cy,start+i*74,phase+i*.13)}" stroke="${color}"/>`).join('');
    return `<g fill="none" stroke-width="4">${rings(930,330,9,70,.4,a)}${rings(120,1640,9,60,2.2,b)}</g>`;
  },
  'gear-train':([a,b,c])=>`<g fill-rule="evenodd"><path fill="${a}" d="${gear(985,300,360,24)}"/><path fill="${b}" d="${gear(526,424,150,10,.1)}"/><path fill="${c}" d="${gear(80,1590,390,26,.05)}"/><path fill="${a}" d="${gear(566,1730,140,9,.2)}"/></g>`,
  'racing-stripes':([a,b,c])=>{
    const size=52,flags=[];
    for(let row=0;row<3;row++)for(let i=0;i<48;i++)if((row+i)%2===0)flags.push(`M${-300+i*size} ${1320+row*size}h${size}v${size}h${-size}z`);
    return `<g transform="rotate(-24 540 960)"><path fill="${a}" d="M-600 330H1800V520H-600z"/><path fill="${b}" d="M-600 548H1800V606H-600z"/><path fill="${c}" d="M-600 1240H1800V1290H-600z"/><path fill="${c}" d="${flags.join('')}"/><path fill="${a}" d="M-600 1506H1800V1660H-600z"/></g>`;
  },
  confetti:(colors,reading)=>{
    const next=sequence(4211),shapes=[];
    // One piece per cell of a loose grid, so there are no clumps or bare patches.
    for(let row=0;row<15;row++)for(let col=0;col<8;col++){
      const x=n((col+.2+next()*.6)*W/8),y=n((row+.2+next()*.6)*H/15),turn=n(next()*180),color=colors[n(next()*100)%3],kind=next(),s=n(16+next()*16);
      if(reading&&x<1000&&y>520&&y<1700)continue;
      shapes.push(kind<.4?`<rect x="${x-s}" y="${y-n(s/2.6)}" width="${s*2}" height="${n(s/1.3)}" rx="4" fill="${color}" transform="rotate(${turn} ${x} ${y})"/>`
        :kind<.68?`<circle cx="${x}" cy="${y}" r="${n(s*.62)}" fill="${color}"/>`
        :`<path d="M${x-s*2} ${y}q${s} ${-s*1.6} ${s*2} 0t${s*2} 0" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" transform="rotate(${turn} ${x} ${y})"/>`);
    }
    return shapes.join('');
  },
  halftone:([a,b],reading)=>{
    const reach=reading?860:1150;
    const dots=color=>`<g fill="${color}">`,first=[],second=[];
    for(let row=0;row<=27;row++)for(let col=0;col<=15;col++){
      const x=col*72+(row%2?36:0),y=row*72,near=1-Math.hypot(W-x,y)/reach,far=1-Math.hypot(x,H-y)/reach;
      if(near>.06)first.push(`<circle cx="${x}" cy="${y}" r="${n(6+near*30)}"/>`);
      else if(far>.06)second.push(`<circle cx="${x}" cy="${y}" r="${n(6+far*30)}"/>`);
    }
    return `${dots(a)}${first.join('')}</g>${dots(b)}${second.join('')}</g>`;
  },
  waves:([a,b,c])=>{
    const up=(y,height,length,shift,color)=>`<path fill="${color}" d="${wave(y,height,length,shift)}V${H}H${-shift}Z"/>`,down=(y,height,length,shift,color)=>`<path fill="${color}" d="${wave(y,height,length,shift)}V0H${-shift}Z"/>`;
    return down(400,130,1180,300,c)+down(270,110,980,120,b)+down(140,90,860,460,a)+up(1440,130,1240,520,c)+up(1580,110,1020,200,b)+up(1730,90,900,640,a);
  },
  snowfall:([,b])=>{
    const next=sequence(977),flakes=[],dots=[];
    for(const [x,y,size]of [[930,250,150],[130,560,95],[960,1010,80],[150,1330,120],[860,1650,170],[420,130,70],[470,1800,75]]){
      let path='';
      for(let i=0;i<6;i++){const t=i*TAU/6+.2;path+=`M${x} ${y}L${polar(x,y,size,t)}`;for(const at of [.5,.75]){const [px,py]=polar(x,y,size*at,t).split(' ').map(Number);path+=`M${px} ${py}L${polar(px,py,size*.24,t+.8)}M${px} ${py}L${polar(px,py,size*.24,t-.8)}`;}}
      flakes.push(`<path d="${path}"/>`);
    }
    for(let row=0;row<13;row++)for(let col=0;col<7;col++)dots.push(`<circle cx="${n((col+next())*W/7)}" cy="${n((row+next())*H/13)}" r="${n(5+next()*9)}"/>`);
    return `<g fill="${b}">${dots.join('')}</g><g fill="none" stroke="${b}" stroke-width="7" stroke-linecap="round">${flakes.join('')}</g>`;
  },
  sunburst:([a,b])=>{
    const rays=[];
    for(let i=0;i<28;i++)rays.push(`<path fill="${i%4===0?b:a}" d="M540 1980L${polar(540,1980,2400,(i-.25)*TAU/56-Math.PI)}L${polar(540,1980,2400,(i+.25)*TAU/56-Math.PI)}Z"/>`);
    return rays.join('');
  }
};
export const DRAWN_BACKGROUNDS=Object.freeze(Object.keys(DRAW));
/**
 * The artwork for a drawn background, or '' for one made in CSS. `fills` are three hex colors.
 * `reading` keeps loose pieces out from behind the words of a text-only Story.
 */
export function storyPattern(background,fills,{className='decoration',sample=false,reading=false}={}){
  return Object.hasOwn(DRAW,background)?`<svg class="${className}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="${sample?'xMidYMin slice':'none'}" aria-hidden="true">${DRAW[background](fills,reading)}</svg>`:'';
}
