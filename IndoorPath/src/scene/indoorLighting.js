// One material for the textured interior. Surface codes are shared with
// indoorMesh.finish. All calculations stay in the plan's local coordinates.
const vertexShader = `
  attribute vec4 tone;
  varying vec3 p;
  varying vec4 tint;
  varying vec3 n;
  varying vec2 island;
  void main(){
    p=position;
    n=normal;
    tint=tone;
    island=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const fragmentShader = `
  uniform sampler2D photos;
  uniform sampler2D signs;
  uniform sampler2D reflection;
  uniform vec2 pixel;
  uniform float level;
  uniform float deckOffset;
  uniform vec2 throat;
  uniform float liftView;
  uniform float hasPhotos;
  uniform float hasSigns;
  uniform float hasMirror;
  varying vec3 p;
  varying vec4 tint;
  varying vec3 n;
  varying vec2 island;
  float grid(float t,float width){
    return 1.-smoothstep(0.,width,abs(fract(t+.5)-.5));
  }
  float grain(vec2 v) {
    return fract(sin(dot(v,vec2(12.9898,78.233)))*4375.5453)-.5;
  }
  float bell(float x){return 1./(1.+x*x);}
  void main(){
    vec3 eye=cameraPosition-vec3(0.,deckOffset,0.)-p;
    float dist=length(eye);
    vec3 view=normalize(eye);
    vec3 ray=reflect(-view,n);
    float fresnel=pow(1.-abs(dot(view,n)),3.);
    float kind=tint.a;
    vec3 col=tint.rgb;
    if(island.x>1.5){
      if(hasSigns>.5) col=texture2D(signs,island-vec2(2.,0.)).rgb;
    }else if(island.x>=0. && hasPhotos>.5){
      col=texture2D(photos,island).rgb;
    }
    if(kind>10.5){
      // Warm stone treads, with the short shadow of the next riser.
      float top=abs(n.y);
      float sun=bell((p.x+18.+.21*(p.z-14.))*.46);
      vec3 stone=vec3(.865,.758,.585)+.19*(col-vec3(.53,.43,.31));
      float edge=smoothstep(.188,.222,island.y);
      float shade=.69+.23*top+.17*sun-.19*edge*top;
      shade+=.035*grain(floor(p.xz*245.));
      gl_FragColor=vec4(stone*shade+.065*fresnel,1.);
      return;
    }
    bool upper=level>1.5;
    // The staircase is an enclosed well. Bounce light comes through the entrance
    // to each floor, plus borrowed light along the side of the 2F atrium.
    vec2 stair = p.xz-(liftView>.5 ? throat : p.x< -50.?vec2(-60.5,-13.):vec2(-8.,0.));
    bool westStair=liftView<.5&&p.x< -50.;
    bool inWell=upper&&(stair.x<0. || (kind>6.5&&stair.x<.13))&&stair.x> -6.63&&abs(stair.y)<2.59;
    if(inWell){
      float y=p.y-.32;
      float storey=y/3.68+(liftView>.5?liftView:level);
      float fromDoor=bell(stair.x*.39);
      float bounce=bell((stair.y-2.45)*.48);
      float atrium=westStair?.0:(1.-smoothstep(2.,3.3,storey))*bounce;
      float edge=min(2.5-abs(stair.y),stair.x+6.53);
      float platform=mod(y,3.68)-1.84;
      float above=mod(platform+1.84,3.68)-1.84;
      float corner=1.-smoothstep(.0,.54,edge);
      float shade=.51+.217*fromDoor+.196*atrium;
      shade+=westStair?.18:.12*smoothstep(5.,8.,storey);
      shade+=.21*bell((storey-2.5)*1.86)*(1.-smoothstep(-4.,-1.,stair.x));
      shade+=.072*bell((stair.y+1.88)*.84)*bell((stair.x+4.66)*.53);
      shade-=.095*bell((stair.y+1.21)*1.14)*bell((storey-2.15)*3.7);
      float landingLight=1.-smoothstep(6.68,7.28,storey);
      if(westStair)landingLight*=1.-smoothstep(4.56,5.03,storey);
      shade*=.97+.06*n.y+.06*n.x-.055*n.z;
      if(abs(n.y)>.7)shade*=1.-.23*corner;
      if(abs(n.y)<.5)shade*=1.-.22*smoothstep(4.,4.55,-stair.x)*(1.-smoothstep(0.,.6,abs(above)))*(1.-smoothstep(westStair?4.7:7.7,westStair?5.0:8.0,storey));
      shade*=1.-.14*smoothstep(2.11,2.5,abs(stair.y))*smoothstep(5.94,6.54,-stair.x);
      vec3 lightTint=mix(vec3(.96,.985,1.03),vec3(1.06,.995,.927),min(1.,atrium+.27+fromDoor*.38));
      if(!westStair){
        // At the 3F landing, daylight from the atrium reaches the descending
        // side of the rail. The next flight is shaded by the slab above it.
        float right=1.-smoothstep(-.48,.48,stair.y);
        float along=smoothstep(-6.4,-4.4,stair.x);
        float warm=mix(.5,right,along)*smoothstep(2.24,2.79,storey)*(1.-smoothstep(3.05,3.67,storey));
        float closed=smoothstep(2.87,3.13,storey)*(1.-smoothstep(6.44,7.14,storey));
        float shadow=closed*(1.-warm)*(.24+.26*bell((storey-3.42)*1.8));
        shadow*=mix(smoothstep(2.99,3.62,storey),1.,along);
        shade*=1.-shadow;
        shade+=.118*warm;
        lightTint=mix(lightTint,vec3(.885,.962,1.09),shadow*1.7);
        lightTint=mix(lightTint,vec3(1.115,.993,.842),warm);
        // The lower half of the 6F shaft sits below the screened railing.
        shade*=1.-.42*right*bell((storey-6.02)*2.8)*smoothstep(0.,3.4,-stair.x);
        shade+=.09*bell((storey-6.54)*6.)*bell((stair.y-2.35)*1.9);
        // Light falls off underneath the return slab and behind the shelving.
        if(storey<2.93 && stair.y<0.){
          float under=(1.-smoothstep(2.48,2.93,storey))*smoothstep(.0,1.,-stair.y);
          shade*=1.-under*(.13+.31*bell((stair.x+5.2)*1.35));
          if(kind>4.5&&kind<5.5){
            float weave=sin(273.*y+1.2*sin(158.*(stair.x+stair.y)));
            col+=.075*fresnel+.02*weave+.016*grain(floor(p.xy*169.));
          }
        }
      }
      if(kind>6.5){
        vec2 plane=abs(n.x)>.5?p.zy:abs(n.z)>.5?p.xy:p.xz;
        float speck=grain(floor(plane*217.));
        vec3 fleck=texture2D(photos,vec2(.574,.166)+fract(plane*.46)*vec2(.16,.071)).rgb;
        vec3 wall=texture2D(photos,vec2(.39,.1)+fract(plane*.356)*vec2(.165,.136)).rgb;
        if(kind<7.5){
          float lines=fract((-stair.x+.001)/.36);
          float occlusion=1.-smoothstep(0.,.38,stair.y<0.?lines:1.-lines);
          if(n.y>.5&&stair.x> -4.32) shade*=1.-.21*occlusion;
          
          col*=1.+.24*(fleck.r-.5)+.103*speck;
          if(!westStair&&island.x<0.&&abs(n.y)>.7){
            float wear=smoothstep(.25,.68,fleck.r+.18*speck);
            col=mix(col,vec3(.66,.6,.538),.44*wear*step(.19,col.r-col.g));
          }
          if(island.x>=0.&&abs(n.y)<.4&& !westStair)col=col*1.21+vec3(.057,.044,.033);
          if(abs(n.y)<.1)shade*=.87+.12*smoothstep(.0,.11,mod(y,.153333));
        }else if(kind<8.5){
          col*=.924+.129*wall+.034*speck;
          float border=stair.y<0.?3.68+stair.x*.426:-stair.x*.426;
          float contact=mod(y-border+.02,3.68);
          float join=min(contact,3.68-contact);
          float highest=westStair?5.:8.;
          if(abs(n.z)>.5&&stair.x> -4.32 && storey<highest)shade*=1.-.2*(1.-smoothstep(.08,.47,join))*(1.-smoothstep(highest-.5,highest,storey));
          if(n.y<-.5)shade*=.9;
          if(abs(y)<.003&&storey<2.1&&stair.y<0.){
             shade*=.93-.32*bell((stair.x+1.46)*1.58)*bell((stair.y+1.34)*1.48);
             shade*=1.-.15*bell((stair.x+4.33)*2.);
          }
        }else if(kind<9.5){
          vec2 joint=(stair+vec2(6.53,2.5))/vec2(1.105,1.25);
          col*=.92+.16*fleck+.08*speck;
          col*=1.-.22*max(grid(joint.x,.007),grid(joint.y,.007));
          col+=vec3(.01,.30,.095)*landingLight*bell((stair.y-.18)*7.)*bell((stair.x+5.86)*2.);
        }else{
          col+=.064*grain(floor(vec2(dot(plane,vec2(.34,.51)),plane.y)*vec2(30.,195.)))+.055+.13*fresnel;
        }
      }
      if(kind<2.5||kind>3.5){
        col*=lightTint*shade;
        if(kind>.5&&kind<2.5)col+=.098*bell(ray.y*8.-2.)+.087*fresnel;
        if(kind<.5&&island.x>=0.)col+=.051*bell((stair.y+1.4+view.z*4.)*2.);
        if(stair.x< -6.32&&kind<8.9)col+=vec3(.0,.14,.047)*landingLight*bell((stair.y-.18)*5.)*bell((above-.58)*8.);
        if(kind<.5&&abs(n.z)>.8&&atrium>.56) col+=vec3(.02,.03,.029)*bell((ray.y-.24)*2.);
      }
      gl_FragColor=vec4(col,1.);
      return;
    }
    bool west=upper ? p.x< -8.01 && p.z< -5.9 : p.x< -18.02 && p.z<1.05;
    bool east=upper ? p.x>.01 && p.z>5.6 : p.x> -7.99 && p.z<9.25;
    bool lobby=!east&&!west;
    bool entrance=!upper && lobby && p.z>9.3;
    float h=upper?mod(p.y-.315,3.68):p.y-(entrance?0.:.32);
    float side=abs(p.z-(west?-8.:7.5));
    float across=abs(p.x+(upper?4.:13.));
    float light=1.;
    vec3 white=vec3(1.);
    float path=p.x-(west?-53.: -5.);
    float spacing=4.5;
    float lamp=bell((mod(path+spacing*.5,spacing)-spacing*.5)*.75);
    if(!lobby){
      // The ends of both corridors are dimmer in the evening footage.
      float pool=west ? smoothstep(-60.,-45.,p.x)*(1.-smoothstep(-34.,-22.,p.x))
        : 1.-smoothstep(8.,27.,p.x)+.54*smoothstep(39.,56.,p.x);
      if(upper){
        float daylight=west ? 1.-smoothstep(-61.,-35.,p.x) : smoothstep(41.,62.,p.x);
        pool=(west?.54:.25)+.28*bell((p.x-(west?-11.:1.))*.15)+daylight*.68;
        if(!west&&level<5.)pool-=.14*bell((p.x-23.)*.085);
        if(level>=6.)pool+=.3;
        if(level==4.&&!west)pool-=.15;
        if(west&&level==6.)pool=.70+.16*daylight;
        if(level==2.&&west)pool-=.26;
        if(!west&&level>=6.)pool+=.18;
        pool=min(1.12,pool);
      }
      float lit=mix(.49,1.,pool);
      light=(.845+.14*lamp+.045*lamp*max(0.,h-1.6))*lit;
      white=mix(vec3(.90,.945,1.04),west?vec3(1.02,1.,.97):vec3(1.,.99,1.03),pool);
      if(upper){
        white=mix(vec3(.95,.965,.968),vec3(1.042,1.,.952),clamp(pool+.12,0.,1.));
        float ceilingPool=bell((mod(path+2.75,4.5)-2.25)*1.57);
        float hot=ceilingPool*smoothstep(1.34,3.65,h);
        light+=.104*hot;
        if(!west&&level<6.){
           float patches=smoothstep(35.,59.,p.x)*bell((mod(p.x-.39,4.5)-2.25)*1.23);
           light+=patches*.17*(.9+.1*cos(42.*p.x));
        }
      }
    }else if(entrance){
      float down=bell((mod(p.z-13.6+2.,4.)-2.)*.92)*bell((mod(p.x+14.+1.8,3.6)-1.8)*.95);
      light=.805+.135*down+.106*bell((p.z-13.6)*.35);
      light-=.34*smoothstep(15.,21.,-p.x)*(1.-smoothstep(11.,21.,p.z));
      light-=.12*smoothstep(4.,6.75,p.y);
      white=vec3(1.03,1.,.985);
    }else{
      light=.895+.09*bell((across-4.45)*1.8);
      white=vec3(.99,1.01,.985);
    }
    if(upper&&lobby){
      float lev=level+floor((p.y-.315)/3.68);
      float daylight=smoothstep(1.,7.,-p.z)*.19;
      if(lev>=7.)daylight=.175*smoothstep(0.,4.,-p.z);
      if(lev==2.)daylight=.105*bell((p.z-5.)*.21)+.14*bell((p.x+19.4)*.19);
      float diffuse=bell((p.x+4.)*.36)*bell((mod(p.z+1.7,4.2)-2.1)*.72);
      light=(lev>=6.?.82:lev==2.?.70:.66)+.125*diffuse+daylight;
      if(liftView>.5)light=.87+.12*diffuse;
      white=vec3(1.02,1.,.972);
      if(lev==2.&&p.z>2.55&&p.x< -6.){
        float beam=bell((p.z-6.7+.24*(p.x+11.))*.51);
        float baluster=grid((p.x+.41*p.z)*3.1,.115);
        light+=beam*(.48-.36*baluster)*smoothstep(7.,11.,-p.x)*max(n.y,.0);
      }
    }
    if(kind<.5||kind>4.5){
      // Contact darkening at the floor, coves and vertical corners.
      light*=.80+.20*smoothstep(0.,.84,h);
      if(kind<5.5){
        light*=1.-.11*smoothstep(3.06,3.68,h);
        light*=.94+.06*abs(dot(n,normalize(vec3(.59,.8,.28))));
      }else{
        float edge=lobby ? (entrance ? min(27.-p.z,min(21.+p.x,-8.-p.x)) : 5.-across) : 1.7-side;
        light*=.78+.22*smoothstep(0.,.76,edge);
        if(!upper&&lobby&&!entrance) light+=.26*bell((across-4.4)*5.);
      }
      // Keep the catalog lettering legible in the dim middle of the east wing.
      if(island.x>1.5) light=max(.87,light);
      if(upper&&kind<.5&&island.x<0.&&hasPhotos>.5){
        vec2 uv=abs(n.x)>.5?p.zy:p.xy;
        vec3 wall=texture2D(photos,vec2(.39,.1)+fract(uv*.31)*vec2(.165,.136)).rgb;
        col*=.898+.155*wall;
      }
      col*=light*white;
      col+=.014*grain(floor((p.xz+vec2(p.y*.43,p.y))*270.));
      if(kind>4.5&&kind<5.5){
        col+=light*(.13*fresnel+.09*bell(ray.y*9.-3.7)*(.18+.82*lamp));
      }
    }else if(kind<2.5){
      float glint=.12*bell((ray.y-.28)*14.)+.15*bell((ray.y-.62)*30.)+.22*fresnel;
      if(kind<1.5) glint+=.16*bell((ray.x+ray.z)*4.);
      col=col*light*white+glint;
    }else if(kind>3.5){
      vec2 tile=p.xz/(west?.86:1.24);
      float width=clamp(.004+.00075*dist,.004,.035);
      float joint=max(grid(tile.x,width),grid(tile.y,width));
      col*=1.+.028*grain(floor(tile));
      col*=1.-joint*min(.23,2.3/max(1.,dist));
      float edge=1.7-side;
      if(!upper&&west&&p.x> -56.&&edge<.29&&edge>-.01){
        col=vec3(.51,.275,.223)*(1.-joint*.18);
      }
      if(lobby){
        edge=entrance ? min(27.-p.z,min(21.+p.x,-8.-p.x)) : min(9.7+p.z,5.-across);
        if(p.z>5.8&&p.z<9.2&&p.x> -13.||p.z< -6.3&&p.x< -13.) edge=1.;
        vec2 q=abs(p.xz-vec2(-13.95,13.6))-vec2(2.2,.41);
        edge=min(edge,length(max(q,vec2(0.))));
        light-=.28*bell((p.x+19.35)*.7)*bell((p.z-16.)*.3);
        light-=.12*bell((p.z-14.)*3.)*(1.-smoothstep(2.1,2.9,abs(p.x+13.95)));
        light-=.14*bell((p.z-10.25)*4.);
        if(upper){
          edge=min(1.,-p.x);
          if(p.x< -8.||p.z>5.8)edge=1.;
          if(abs(p.z)<3.3)edge-=.19;
          if(abs(p.z)<2.5)edge=min(edge,8.+p.x+.46);
          light-=.21*bell((p.x+.45)*3.8)*bell((p.z-4.25)*3.6);
          light-=.11*bell((p.x+.5)*4.)*bell((p.z-2.63)*6.);
          if(level>=7.)light-=.22*bell((p.x+(level==8.?4.24:2.6))*1.3)*bell((p.z+3.12)*1.7);
          if(level==2.&&p.z>3.&&p.x< -4.2){
            edge=min(1.,min(16.75-p.z,p.x+23.65));
            if(p.z>9.2)edge=min(edge,-4.2-p.x);
            if(p.x< -12.85)edge=min(edge,p.z-4.8);
            float shadow=bell((p.z-5.84)*1.04);
            float chair=bell((p.x+19.88)*.94)+bell((p.x+17.1)*.94)+bell((p.x+14.34)*.94);
            light-=.23*shadow*chair;
          }
          if(liftView>.5)edge=1.;
        }
      }else if(p.x< -56.||p.x>52.) edge=1.;
      col*=light*white*(.7+.30*smoothstep(0.,.68,edge));
      col+=.017*grain(floor(p.xz*215.));
      if(upper&&hasPhotos>.5){
        vec2 noise=fract(p.xz*.77);
        vec3 dust=texture2D(photos,vec2(.575,.166)+noise*vec2(.16,.07)).rgb;
        col*=.945+.125*dust;
      }
      if(hasMirror>.5){
        // A reduced-resolution mirrored pass supplies actual moving reflections.
        // The fine distortion and spread simulate satin-finished stone.
        vec2 uv=gl_FragCoord.xy*pixel;
        uv.x=1.-uv.x;
        uv+=vec2(grain(p.xz*5.),grain(p.zx*6.))*.005;
        vec2 d=vec2(.004,.011);
        vec3 shine=texture2D(reflection,uv).rgb*.32;
        shine+=.17*(texture2D(reflection,uv+d).rgb+texture2D(reflection,uv-d).rgb+
          texture2D(reflection,uv+vec2(d.x,-d.y)).rgb+texture2D(reflection,uv+vec2(-d.x,d.y)).rgb);
        col=mix(col,shine,.13+.22*fresnel)+.085*pow(shine,vec3(5.));
      }
    }
    gl_FragColor=vec4(mix(col,vec3(.53,.57,.62),smoothstep(8.,82.,dist)*.26),1.);
  }`;

export function indoorLighting(
  THREE,
  canvas,
  plates,
  redraw,
  level = 1,
  finishUrl,
  trip,
) {
  const uniforms = {
    level: { value: level },
    deckOffset: { value: 0 },
    liftView: { value: trip?.id === "lift" ? trip.to : 0 },
    throat: { value: new THREE.Vector2(-8, -(trip?.arrival?.z || 0)) },
    photos: { value: null },
    signs: { value: plates },
    reflection: { value: null },
    pixel: { value: new THREE.Vector2() },
    hasPhotos: { value: 0 },
    hasSigns: { value: plates ? 1 : 0 },
    hasMirror: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    side: THREE.DoubleSide,
  });
  const image =
    canvas.createImage?.() || (typeof Image === "function" ? new Image() : null);
  if (image) {
    image.onload = () => {
      const tex = new THREE.Texture(image);
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      uniforms.photos.value = tex;
      uniforms.hasPhotos.value = 1;
      redraw();
    };
    image.src =
      finishUrl || (level > 1 ? "/static/walk/upper.jpg" : "/static/walk/college-1f.jpg");
  }
  const mirror = new THREE.PerspectiveCamera();
  let target;
  const direction = new THREE.Vector3();
  function reflect(renderer, scene, camera, height) {
    if (!renderer.setRenderTarget) return;
    if (!target) target = new THREE.WebGLRenderTarget(256, 256, { stencilBuffer: false });
    mirror.copy(camera);
    mirror.up.set(0, -1, 0);
    camera.getWorldDirection(direction);
    direction.y *= -1;
    mirror.position.y = 2 * height - camera.position.y;
    mirror.lookAt(direction.add(mirror.position));
    uniforms.reflection.value = null;
    uniforms.hasMirror.value = 0;
    renderer.setRenderTarget(target);
    renderer.render(scene, mirror);
    renderer.setRenderTarget(null);
    uniforms.pixel.value.set(1 / canvas.width, 1 / canvas.height);
    uniforms.reflection.value = target.texture;
    uniforms.hasMirror.value = 1;
  }
  function dispose() {
    if (image) image.onload = null;
    target?.dispose();
    plates?.dispose();
    uniforms.photos.value?.dispose();
    material.dispose();
  }
  return { material, reflect, dispose };
}
