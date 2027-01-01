/* TINTA: o shader de anime em tempo real. Dois tons com sombra colorida, sombra projetada dura, luz de recorte e contorno.
   Todo material da cena sai de Tinta.faz({...}): pele, cabelo, pano, bike, folha. */
const lin = h => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };
const Tinta = {
  u: { uLuz: { value: V3(.62, -.55, .62).normalize() }, uRec: { value: V3(-.55, .62, .50).normalize() }, uLinha: { value: 1 } },
  tons: { pele: [[1.42, 1.42, 1.40], [1.02, .72, .74], .17, [1, .72, .42], .5], cabelo: [[1.55, 1.35, 1.45], [.62, .50, .82], .12, [1, .62, .55], .5], pano: [[1.30, 1.20, 1.14], [.70, .60, .92], .12, [1, .85, .62], .45], objeto: [[1.15, 1.05, .98], [.50, .45, .72], .22, [1, .8, .55], .4], cena: [[1.15, 1.05, .98], [.56, .50, .76], .10, [1, .8, .55], 0] },
  VERT: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
varying vec3 vN; varying vec3 vW; varying vec2 vU;
//PARS
void main(){
 vU=uv;
 #include <beginnormal_vertex>
 #include <morphnormal_vertex>
 #include <begin_vertex>
 #include <morphtarget_vertex>
 //ANTES
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <skinning_vertex>
 #include <defaultnormal_vertex>
 //DEPOIS
 #include <project_vertex>
 #include <worldpos_vertex>
 #include <shadowmap_vertex>
 vW=(modelMatrix*vec4(transformed,1.)).xyz; vN=normalize(mat3(modelMatrix)*objectNormal);
 //FIM
}`,
  FRAG: `#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform vec3 uLuz,uRec,uTL,uTS,uRC; uniform float uCorte,uRK;
varying vec3 vN; varying vec3 vW; varying vec2 vU;
//PARS
void main(){
 vec3 N=normalize(vN), Vv=normalize(cameraPosition-vW); vec3 base=vec3(1.); float corte=uCorte, somb=1., semLuz=0., rk=uRK, avesso=0.; vec3 TL=uTL,TS=uTS;
 #ifdef DOIS_LADOS
 if(dot(N,Vv)<0.){ N=-N; avesso=1.; }
 #endif
 //BASE
 vec3 cor;
 if(semLuz>.5) cor=base; else {
  float s=getShadowMask(); s=mix(1.,smoothstep(.32,.62,s),somb);
  float l=smoothstep(corte-.03,corte+.03,dot(N,uLuz))*s; cor=mix(base*TS,base*TL,l);
  float r=smoothstep(.60,.68,1.-max(0.,dot(N,Vv)))*smoothstep(.22,.30,dot(N,uRec)); cor=mix(cor,uRC,r*rk);
 }
 //FIM
 gl_FragColor=vec4(cor,1.);
 #include <colorspace_fragment>
}`,
  todos: [],
  faz(o) {
    const [tl, ts, corte, rc, rk] = this.tons[o.tom || 'objeto'], U = THREE.UniformsUtils.clone(THREE.UniformsLib.lights); Object.assign(U, this.u, { uTL: { value: V3(...tl) }, uTS: { value: V3(...ts) }, uCorte: { value: corte }, uRC: { value: V3(...rc) }, uRK: { value: rk } }, o.u || {});
    const v = this.VERT.replace('//PARS', o.vp || '').replace('//ANTES', o.va || '').replace('//DEPOIS', o.vd || '').replace('//FIM', o.vf || ''), f = this.FRAG.replace('//PARS', o.fp || '').replace('//BASE', o.fb || '').replace('//FIM', o.ff || '');
    const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: v, fragmentShader: f, lights: true, side: o.dois ? THREE.DoubleSide : THREE.FrontSide, defines: o.dois ? { DOIS_LADOS: 1 } : {} }); m.shadowSide = o.dois ? THREE.DoubleSide : THREE.BackSide; return m;
  },
  /* sombra projetada de materiais que se deformam na placa de video */
  sombra(o) { return new THREE.ShaderMaterial({ uniforms: o.u, side: THREE.DoubleSide, vertexShader: `#include <common>\n${o.vp}\nvoid main(){ vec3 transformed=position, objectNormal=normal;\n${o.va || ''}\n gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.); }`, fragmentShader: `#include <packing>\nvoid main(){ gl_FragColor=packDepthToRGBA(gl_FragCoord.z); }` }); },
  /* contorno: a mesma malha, um tico maior e virada do avesso */
  contorno(o = {}) { return new THREE.ShaderMaterial({ side: o.dois ? THREE.DoubleSide : THREE.BackSide, uniforms: { ...this.u, uEsp: { value: o.esp || .016 }, uCorL: { value: lin(o.cor || '#38243a') }, ...(o.u || {}) }, vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform float uEsp,uLinha; ${o.vp || ''}
void main(){
 #include <beginnormal_vertex>
 #include <morphnormal_vertex>
 #include <begin_vertex>
 #include <morphtarget_vertex>
 ${o.va || ''}
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <skinning_vertex>
 vec4 q=modelMatrix*vec4(transformed,1.); vec3 n=normalize(mat3(modelMatrix)*objectNormal); float d=distance(cameraPosition,q.xyz); q.xyz+=n*uEsp*uLinha*clamp(d/13.,.35,2.2)*(${o.peso || '1.'}); gl_Position=projectionMatrix*viewMatrix*q; ${o.vf || ''}
}`, fragmentShader: `uniform vec3 uCorL; ${o.fp || ''} void main(){ ${o.fb || ''} gl_FragColor=vec4(uCorL,1.);\n#include <colorspace_fragment>\n}` }); }
};
