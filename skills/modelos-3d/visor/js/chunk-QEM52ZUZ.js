import{W as i,b as s,k as c}from"./chunk-LHJL2F56.js";import{c as a}from"./chunk-OOJM4CTU.js";var u=a(s(),1);var E=c.bezier(.2,.7,.2,1),x=(n,o)=>{let e=Math.sin(n*127.1+o*311.7)*43758.5453;return e-Math.floor(e)},R=n=>{let o={value:0},e={value:0},t={value:new i("#0f0f0f")};return n.onBeforeCompile=r=>{r.uniforms.gris=o,r.uniforms.apaga=e,r.uniforms.fondo=t,r.fragmentShader=`uniform float gris;
uniform float apaga;
uniform vec3 fondo;
`+r.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))) * 0.8, gris);`).replace("#include <dithering_fragment>",`gl_FragColor.rgb = mix(gl_FragColor.rgb, fondo, apaga);
#include <dithering_fragment>`)},{m:n,gris:o,apaga:e,fondo:t}};export{x as a,R as b};
