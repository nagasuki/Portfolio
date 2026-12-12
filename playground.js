import { experiments } from "./effects.js";

const $ = selector => document.querySelector(selector);
const stage = $("#stage"), controls = $("#lab-controls"), result = $("#lab-result");
const W = 640, H = 360;
function button(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  controls.append(b);
  return b;
}
function slider(label, min, max, value, change) {
  const wrap = document.createElement("label"), input = document.createElement("input");
  const text = document.createElement("span");
  Object.assign(input, {type:"range", min, max, value});
  input.oninput = () => {
    text.textContent = label + " · " + input.value;
    change(Number(input.value));
  };
  wrap.append(text,input);
  controls.append(wrap);
  input.oninput();
}
function canvas(label) {
  const el = document.createElement("canvas");
  el.width = W;
  el.height = H;
  el.setAttribute("aria-label", label);
  stage.append(el);
  return el;
}
function simulation(draw) {
  let frame, last, visible = false;
  let play = document.documentElement.dataset.motion !== "Off";
  const tick = now => {
    draw(Math.min((now-last)/1000,.04));
    last = now;
    frame = requestAnimationFrame(tick);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    last = performance.now();
    if (play && visible && !document.hidden) frame = requestAnimationFrame(tick);
    else draw(0);
  };
  const toggle = button(play ? "Pause" : "Play", () => {
    play = !play;
    toggle.textContent = play ? "Pause" : "Play";
    sync();
  });
  const motion = new MutationObserver(() => {
    if (document.documentElement.dataset.motion === "Off") {
      play = false;
      toggle.textContent = "Play";
      sync();
    }
  });
  motion.observe(document.documentElement, { attributes:true, attributeFilter:["data-motion"] });
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  observer.observe(stage);
  document.addEventListener("visibilitychange", sync);
  return () => {
    observer.disconnect();
    motion.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", sync);
  };
}

function path() {
  $("#lab-help").textContent = "Toggle walls to reroute the explorer from S to G. Gold marks the shortest path. Blue tiles show the search area.";
  const compact = stage.clientWidth < 520;
  const cols = compact ? 9 : 17, rows = compact ? 8 : 10;
  const start = (rows / 2 - 1) * cols + 1, goal = (rows / 2 + 1) * cols - 2;
  const cells = [], walls = new Set();
  const grid = document.createElement("div");
  grid.className = "path-grid";
  grid.style.setProperty("--columns", cols);
  stage.append(grid);
  const distance = i => Math.abs(i%cols-goal%cols)+Math.abs(Math.floor(i/cols)-Math.floor(goal/cols));
  function search() {
    const open = new Set([start]), visited = new Set(), cost = {[start]:0}, parent = {};
    while (open.size) {
      const score = i => cost[i]+distance(i);
      const current = [...open].reduce((a,b) => score(a)<score(b) ? a : b);
      open.delete(current);
      visited.add(current);
      if (current === goal) break;
      for (const next of [current-1,current+1,current-cols,current+cols]) {
        if (next<0 || next>=cells.length || Math.abs(next%cols-current%cols)>1 ||
            walls.has(next) || visited.has(next) || cost[next]<=cost[current]+1) continue;
        cost[next] = cost[current]+1;
        parent[next] = current;
        open.add(next);
      }
    }
    const route = new Set();
    for (let i = parent[goal]; i !== undefined; i = parent[i]) route.add(i);
    cells.forEach((cell,i) => {
      cell.className = walls.has(i) ? "wall" : route.has(i) ? "route" : visited.has(i) ? "searched" : "";
      cell.setAttribute("aria-pressed",String(walls.has(i)));
    });
    result.textContent = visited.has(goal) ? cost[goal] + " steps · " + visited.size + " tiles explored" : "No path. Remove a wall or reset.";
  }
  for (let i=0;i<cols*rows;i++) {
    const cell = document.createElement("button");
    cell.tabIndex = i === start+1 ? 0 : -1;
    cell.setAttribute("aria-label", "Wall at column "+(i%cols+1)+", row "+(Math.floor(i/cols)+1));
    if (i===start || i===goal) {
      cell.textContent = i===start ? "S" : "G";
      cell.setAttribute("aria-label", i===start ? "Start" : "Goal");
      cell.dataset.endpoint = "";
    }
    cell.onclick = () => {
      if (i===start || i===goal) return;
      if (walls.has(i)) walls.delete(i); else walls.add(i);
      search();
    };
    cell.onkeydown = e => {
      const delta = {ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1}[e.key];
      if (!delta) return;
      e.preventDefault();
      const next = cells[i+delta];
      if (next) {
        grid.querySelector('[tabindex="0"]').tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      }
    };
    cells.push(cell);
    grid.append(cell);
  }
  function reset() {
    walls.clear();
    for (let y=0;y<rows;y++) {
      if (y!==2) walls.add(y*cols+Math.floor(cols/3));
      if (y!==rows-3) walls.add(y*cols+Math.floor(cols*2/3));
    }
    search();
  }
  reset();
  button("Reset", reset);
  button("Clear walls", () => { walls.clear(); search(); });
  const observer = new ResizeObserver(() => {
    if (compact !== (stage.clientWidth < 520)) $(".lab-tabs [aria-pressed=true]").click();
  });
  observer.observe(stage);
  return () => observer.disconnect();
}

function physics() {
  $("#lab-help").textContent = "Drag and release the orb. Adjust gravity and energy retained after each bounce.";
  const el = canvas("Gravity and bounce simulation"), c = el.getContext("2d");
  let x=120,y=60,vx=180,vy=0,g,bounce,drag=false,last=0;
  function draw(dt) {
    if (!drag) {
      vy += g*dt;
      x += vx*dt;
      y += vy*dt;
      if (x<22 || x>618) { x=Math.max(22,Math.min(618,x)); vx=-vx*bounce; }
      if (y<22 || y>338) { y=Math.max(22,Math.min(338,y)); vy=-vy*bounce; }
    }
    c.clearRect(0,0,W,H);
    c.fillStyle="#706a9e";
    c.fillRect(0,359,W,1);
    c.fillStyle="#ffcf86";
    c.beginPath(); c.arc(x,y,22,0,Math.PI*2); c.fill();
    c.fillStyle="#fff4cf";
    c.fillRect(x-11,y-12,8,6);
  }
  function move(e) {
    if (!drag) return;
    const rect=el.getBoundingClientRect();
    const nx=Math.max(22,Math.min(618,(e.clientX-rect.left)*W/rect.width));
    const ny=Math.max(22,Math.min(338,(e.clientY-rect.top)*H/rect.height));
    const t=Math.max(16,e.timeStamp-last)/1000;
    vx=(nx-x)/t; vy=(ny-y)/t;
    x=nx; y=ny; last=e.timeStamp; draw(0);
  }
  el.onpointerdown=e=>{el.setPointerCapture(e.pointerId); drag=true; move(e); vx=vy=0;};
  el.onpointermove=move;
  el.onlostpointercapture=e=>{drag=false; if(e.timeStamp-last>100) vx=vy=0;};
  slider("Gravity",0,1600,720,v=>g=v);
  slider("Bounce %",0,100,80,v=>bounce=v/100);
  button("Launch",()=>{ x=80;y=300;vx=315;vy=-600;draw(0); });
  return simulation(draw);
}

function net() {
  $("#lab-help").textContent = "Compare local prediction with waiting for a server round trip. Both markers follow the same movement input. Latency is simulated.";
  const c=canvas("Predicted and delayed player movement").getContext("2d");
  let time=0, ping;
  const position=t=>320+260*Math.sin(t*2.6);
  function draw(dt) {
    time+=dt;
    c.clearRect(0,0,W,H);
    c.font="22px monospace";
    ["Local prediction","Server response"].forEach((label,i)=>{
      const y=115+i*145;
      c.fillStyle="#505370"; c.fillRect(40,y,560,2);
      c.fillStyle=i ? "#ffcb86" : "#97e8de";
      c.fillText(label,40,y-44);
      c.fillRect(position(time-i*ping/1000)-14,y-14,28,28);
    });
  }
  slider("Round trip (ms)",0,600,220,v=>{ping=v; draw(0);});
  button("Step 50 ms",()=>draw(.05));
  return simulation(draw);
}

function terrain() {
  $("#lab-help").textContent = "Generate an island using layered value noise. Reuse a seed and sea level to reproduce the same map.";
  const c=canvas("Procedural island map").getContext("2d");
  let seed=42, level=46;
  const colors=["#344575","#4968a0","#6bb3c3","#f3db99","#92bb7a","#598b71","#48605c","#b8b8b5","#f1eddc"];
  function draw() {
    let state=seed+1;
    const random=()=> (state=state*16807%2147483647)/2147483647;
    const field=Array.from({length:128*128},random);
    function noise(x,y) {
      const i=Math.floor(x)+128*Math.floor(y);
      const a=x%1,b=y%1;
      return (field[i]*(1-a)+field[i+1]*a)*(1-b)+(field[i+128]*(1-a)+field[i+129]*a)*b;
    }
    let land=0;
    for(let y=0;y<90;y++) for(let x=0;x<160;x++) {
      const h=.95-Math.hypot((x-80)/88,(y-45)/57)+noise(x/20,y/20)*.54+noise(x/6,y/6)*.24+noise(x/2,y/2)*.09-level/100;
      if (h>=0) land++;
      const band=h<0 ? (h<-.22?0:h<-.08?1:2) : h<.055?3:Math.min(8,4+Math.floor(h*5));
      c.fillStyle=colors[band]; c.fillRect(x*4,y*4,4,4);
    }
    result.textContent=Math.round(land/144)+"% land";
  }
  slider("Seed",0,999,42,v=>{seed=v;draw();});
  slider("Sea level",15,85,46,v=>{level=v;draw();});
  button("New island",()=>{
    const input=controls.querySelector("input");
    input.value=Math.floor(Math.random()*1000);
    input.oninput();
  });
}

function shader() {
  $("#lab-help").textContent = "Tune the frequency and phase of a wave field. Each pixel blends between violet and sea green.";
  const el=canvas("Interactive wave shader");
  const gl=el.getContext("webgl");
  let phase=0, scale=8, render, cleanup;
  if (gl) {
    const program=gl.createProgram();
    function compile(type,code) {
      const sh=gl.createShader(type);
      gl.shaderSource(sh,code);
      gl.compileShader(sh);
      gl.attachShader(program,sh);
      gl.deleteShader(sh);
    }
    compile(gl.VERTEX_SHADER,"attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}");
    compile(gl.FRAGMENT_SHADER,`precision mediump float;
      uniform float phase,scale;
      void main(){
        vec2 uv=gl_FragCoord.xy/vec2(640.,360.)*scale;
        float t=.5+.5*sin(uv.x+phase+sin(uv.y+phase)+cos(uv.x*.7-uv.y));
        gl_FragColor=vec4(mix(vec3(.21,.13,.45),vec3(.39,.91,.80),t),1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      result.textContent="Shader compilation failed. Try another browser.";
      gl.deleteProgram(program);
      return;
    }
    gl.useProgram(program);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const p=gl.getAttribLocation(program,"p");
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
    render=()=>{
      gl.uniform1f(gl.getUniformLocation(program,"phase"),phase);
      gl.uniform1f(gl.getUniformLocation(program,"scale"),scale);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
    cleanup=()=>{ gl.deleteBuffer(buffer); gl.deleteProgram(program); };
    result.textContent="WebGL · Fragment shader";
  } else {
    const ctx=el.getContext("2d");
    render=()=>{
      for(let y=0;y<H;y+=4) for(let x=0;x<W;x+=4) {
        const u=x/W*scale,v=(1-y/H)*scale;
        const t=.5+.5*Math.sin(u+phase+Math.sin(v+phase)+Math.cos(.7*u-v));
        ctx.fillStyle=`rgb(${54+45*t},${33+199*t},${115+89*t})`;
        ctx.fillRect(x,y,4,4);
      }
    };
    result.textContent="WebGL unavailable · CPU preview";
  }
  slider("Frequency",2,26,8,v=>{scale=v;render();});
  slider("Phase (°)",0,360,0,v=>{phase=v*Math.PI/180;render();});
  return cleanup;
}

export function mount(enabled) {
  let cleanup;
  const tabs=$(".lab-tabs");
  for (const key of enabled) {
    const tab=document.createElement("button");
    tab.textContent=experiments[key];
    tab.onclick=()=>{
      cleanup?.();
      stage.replaceChildren();
      controls.replaceChildren();
      result.textContent="";
      $("#lab-name").textContent=experiments[key];
      for(const item of tabs.children) item.setAttribute("aria-pressed",String(item===tab));
      cleanup=({path,physics,net,terrain,shader})[key]();
    };
    tabs.append(tab);
  }
  tabs.firstChild.click();
}
