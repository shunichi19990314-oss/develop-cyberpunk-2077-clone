// The city is shaded in display space, with extra headroom for small overbright light sources.
const atmosphere = `
  varying vec3 world;
  varying float haze;
  uniform float radius;
  uniform float elevation;
  uniform float clockTime;
  uniform sampler2D lightMap;
  uniform float lightSize;
  vec3 lighting(vec2 pos) {
    return texture2D(lightMap, pos / lightSize + 0.5).rgb;
  }
  vec3 mist(vec3 col) {
    float cool = .48 + .38 * sin(world.x*.0033+world.z*.0011);
    vec3 tint = mix(vec3(.074,.142,.333),vec3(.033,.259,.365),cool);
    tint += vec3(.038,.067,.085) * exp(-abs(world.y)*.006);
    vec3 color = mix(col, tint+min(.19*col,vec3(.094)), haze);
    float horizon = smoothstep(2440.,4920.,length(world.xz));
    return mix(color,vec3(.043,.093,.17),horizon) * .59;
  }
`

export const vertex = `
  ${atmosphere}
  attribute vec3 tint;
  attribute float kind;
  uniform float lampScale;
  varying vec3 hue;
  varying vec2 coord;
  varying float surface;
  void main(){
    world = position;
    hue = tint;
    coord = uv;
    surface = kind;
    vec4 view = viewMatrix * vec4(position,1.);
    float dist = max(0., -view.z - radius * .721);
    haze = (1. - exp(-dist*dist*.00000043)) * (1.-.87*elevation);
    gl_Position = projectionMatrix * view;
    #ifdef LIGHTS
      gl_PointSize = clamp(kind * lampScale / gl_Position.w, 1.5, 640.);
    #endif
  }
`

const varyings = `
  ${atmosphere}
  varying vec3 hue;
  varying vec2 coord;
  varying float surface;
`

export const masonry = `
  ${varyings}
  uniform sampler2D atlas;
  uniform sampler2D signs;
  void main(){
    vec3 col;
    if (surface < -.5) {
      if (surface < -1.5) {
        col = texture2D(signs,coord).rgb * hue;
        col *= .595 + .029 * sin(coord.y*918. + clockTime*2.);
      } else {
        col = hue * .74;
      }
    } else {
      float tile = floor(surface+.5);
      vec2 origin = vec2(mod(tile,4.),3.-floor(tile*.25));
      vec2 st = tile > 14.5 ? world.xz*.011 : coord;
      vec2 tc = (origin + .005 + fract(st)*.99) * .25;
      vec3 tex = textureGrad(atlas,tc,dFdx(st)*.247,dFdy(st)*.247).rgb;
      vec3 light = lighting(world.xz);
      float level = .14 + .86*exp(-abs(world.y)*.012);
      vec3 c = tex*hue;
      if (tile>=13.5) {
        col = c*vec3(.84,.96,1.23) + light*level*(.049+tex*.78);
      } else {
        col = c*vec3(1.04,1.29,1.44) + c*c*1.14;
        col += light*level*(.085 + tex*1.18);
      }
    }
    gl_FragColor = vec4(mist(col),1.);
  }
`

export const lights = `
  ${varyings}
  void main(){
    float r = length(gl_PointCoord*2.-1.);
    float s = max(0.,1.-r);
    float core = pow(s,5.);
    float alpha = .35 * s*s + .16 * core;
    if (coord.y > 0.) {
      float blink = .31+.69*smoothstep(.38,.95,sin(clockTime*3.+coord.y));
      alpha = (alpha + pow(core,5.) * 2.5)*blink;
    }
    gl_FragColor = vec4(hue*(1.-haze)*.59,alpha);
  }
`

const motion = `
  uniform sampler2D trails;
  uniform float roadsVisible;
  vec3 flow(vec2 p){
    float side = sign(p.y-.5);
    return texture2D(trails,vec2(p.x*.00255+clockTime*.049*side,p.y)).rgb;
  }
`

export const roads = `
  ${varyings}
  ${motion}
  void main() {
    float dist = abs(coord.y-.5)*2.;
    float lights = pow(dist,9.);
    float strip = 1. - smoothstep(.025,.049,dist);
    float dash = smoothstep(.93,.98,cos(dist*12.56))*step(.7,fract(coord.x*.13));
    vec3 base = vec3(.054,.056,.11) + .135*dash;
    vec3 c = base + hue*(.064 + .43*lights + .23*strip);
    c += flow(coord) * 1.22;
    c = mix(c,vec3(.04,.64,1.23)+c*.36,roadsVisible*.91);
    gl_FragColor = vec4(mist(c),1.);
  }
`

export const ground = `
  ${varyings}
  ${motion}
  uniform sampler2D atlas;
  void main(){
    vec2 p = world.xz;
    float angle = p.x > 431. || p.y > 456. ? -.48 : (p.x < -333. && p.y > -390.) ? -.19 : .37;
    float c = cos(angle), s = sin(angle);
    vec2 grid = mat2(c,-s,s,c)*p + 4.;
    vec2 street = (fract(grid/vec2(112.,94.)+.5)-.5)*vec2(112.,94.);
    vec2 uv = p * .0085;
    vec3 under = textureGrad(atlas,vec2(.75,0.) + fract(uv)*.25, dFdx(uv)*.25,dFdy(uv)*.25).rgb;
    vec3 light = lighting(world.xz);
    vec3 color = under*vec3(.41,.55,.72)+light*(.18+1.09*under);
    vec2 lane = abs(street.x)<abs(street.y) ? vec2(grid.y,street.x) : vec2(grid.x,street.y);
    float q = abs(lane.y);
    float edge = exp(-abs(q-6.5)*1.4);
    if(q<9.) {
      color += (vec3(.96,.56,.27)+light*.4)*(.032 + edge*.34);
      color += flow(vec2(lane.x*1.26,lane.y/18.+.5))*.53;
      color += vec3(0.,.27,.32)*roadsVisible;
    }
    gl_FragColor = vec4(mist(color),1.);
  }
`

export const water = `
  ${varyings}
  uniform sampler2D reflection;
  uniform sampler2D ripple;
  uniform vec2 screen;
  void main(){
    vec2 uv = gl_FragCoord.xy / screen;
    uv.y = 1.-uv.y;
    vec2 p = world.xz*.007;
    vec2 r = texture2D(ripple, p * vec2(.06,.62) + clockTime*.003).rg-.5;
    vec2 s = texture2D(ripple, p * vec2(.16,1.39) - clockTime*.007).rg-.5;
    vec2 shift = (r+.68*s)*vec2(.008,.057);
    vec3 image = texture2D(reflection,uv+shift).rgb*.72;
    image += texture2D(reflection,uv+shift*.32).rgb*.49;
    image += texture2D(reflection,uv-shift*.48).rgb*.36;
    vec3 light = lighting(world.xz);
    vec3 col = vec3(.017,.057,.105) + image * vec3(.74,.82,.94) + light*.19;
    col *= .92 + s.x*.21 + r.y*.16;
    gl_FragColor = vec4(mist(col),1.);
  }
`

export const sky = `
  varying vec2 uvSky;
  uniform sampler2D panorama;
  void main(){
    gl_FragColor = vec4(texture2D(panorama,uvSky).rgb*.69,1.);
  }
`

export const quad = `
  varying vec2 vUv;
  void main(){
    gl_Position = vec4(position.xy,0.,1.);
    vUv = uv;
  }
`

export const bloom = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 delta;
  uniform bool first;
  vec3 sampleLight(vec2 uv) {
    vec3 c = texture2D(source,uv).rgb;
    if (first) {
      float peak = max(max(c.r,c.g),c.b);
      c *= smoothstep(.20,.57,peak);
    }
    return c;
  }
  void main() {
    vec3 c = sampleLight(vUv+delta);
    c += sampleLight(vUv-delta);
    c += sampleLight(vUv+vec2(delta.x,-delta.y));
    c += sampleLight(vUv+vec2(-delta.x,delta.y));
    gl_FragColor = vec4(c*.25,1.);
  }
`

export const composite = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform sampler2D b0;
  uniform sampler2D b1;
  uniform sampler2D b2;
  uniform sampler2D b3;
  uniform sampler2D b4;
  uniform float grid;
  void main(){
    vec3 original = texture2D(source,vUv).rgb;
    vec3 glow = texture2D(b0,vUv).rgb*.23 + texture2D(b1,vUv).rgb*.31;
    glow += texture2D(b2,vUv).rgb*.44 + texture2D(b3,vUv).rgb*.69 + texture2D(b4,vUv).rgb*.87;
    glow /= 1. + 3.7*max(max(glow.r,glow.g),glow.b);
    vec3 c = (original+glow)*1.67;
    float lo = min(c.r,min(c.g,c.b));
    c += (c-lo)*.112;
    c = max(vec3(0.),c-vec3(.021,.021,.016));
    float spill = max(0.,max(max(c.r,c.g),c.b)-1.);
    c = min(c,vec3(.77))+.23*(1.-exp(-4.7*max(vec3(0.),c-.77)))+spill*.145;
    if (grid>.0) {
      float v = dot(c,vec3(.35,.45,.2));
      float scan = step(.6,fract(gl_FragCoord.y/3.));
      vec2 line = abs(fract(gl_FragCoord.xy/52.)-.5);
      float fine = step(.485,max(line.x,line.y));
      c = vec3(.018,.055,.115)+vec3(.04,.76,1.32)*(v*1.19+fine*.054)*(1.-scan*.12);
      c += vec3(.25,.73,1.)*(abs(dFdx(v))+abs(dFdy(v)));
    }
    float radial = length((vUv-.5)*vec2(1.18,1.34));
    c *= 1.05 - .52*radial*radial;
    float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))))-.5;
    gl_FragColor = vec4(c + grain*.018,1.);
  }
`
