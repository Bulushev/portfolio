async function e(e){let t=e.querySelector(`h2`),n=[...e.querySelectorAll(`.process-stage`)],r=document.createElement(`canvas`);r.className=`process-glass-surface`,r.setAttribute(`aria-hidden`,`true`);let i=r.getContext(`webgl2`,{alpha:!0,antialias:!1,premultipliedAlpha:!1});if(!i)return;let a=new FontFace(`Vetka Glass Heading`,`url("/portfolio/vetka/assets/roboto-flex-1.woff2")`,{weight:`900`,variationSettings:`"wdth" 130, "wght" 900, "GRAD" 0`});await a.load(),document.fonts.add(a),await document.fonts.ready;function o(e,t){let n=i.createShader(e);if(i.shaderSource(n,t),i.compileShader(n),!i.getShaderParameter(n,i.COMPILE_STATUS))throw Error(i.getShaderInfoLog(n));return n}let s=i.createProgram(),c=o(i.VERTEX_SHADER,`#version 300 es
void main() {
	int id = gl_VertexID;
	vec2 p = vec2(float((id << 1) & 2), float(id & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`),l=o(i.FRAGMENT_SHADER,`#version 300 es
precision highp float;

uniform sampler2D uBg;
uniform sampler2D uH;
uniform vec2 uRes;
uniform vec2 uBgMul;
uniform vec2 uBgAdd;
uniform vec2 uHTexel;
uniform vec4 uField;
uniform vec4 uCard;
uniform float uCardRadius;
uniform float uRefract;
uniform float uDisp;
uniform float uFrost;
uniform float uGain;
uniform float uDark;
uniform float uSpec;
uniform float uSplay;
uniform float uLight;
uniform float uChroma;
uniform float uFall;
uniform float uSpread;
uniform float uTintAmt;
uniform vec3 uTint;
uniform int uTaps;

out vec4 frag;

const int NS_MAX = 40;
const float TAU = 6.28318530718;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 sbg(vec2 p) {
	return texture(uBg, p * uBgMul + uBgAdd).rgb;
}

// Pre-filtered fetch. Frost needs an AREA average, not point samples; taking
// it from a coarser mip level means each tap already carries the average of
// the gap to its neighbours, so a sparse disc reads as a smooth blur.
vec3 sbgL(vec2 p, float lod) {
	return textureLod(uBg, p * uBgMul + uBgAdd, lod).rgb;
}

float hAt(vec2 g) {
	return texture(uH, g).b;
}

// RGB response for a normalised wavelength t (0 = red, 1 = blue). Narrow
// curves keep the three channels reading different offsets, which is what
// produces saturated hue separation instead of a grey average.
vec3 spectralWeight(float t) {
	vec3 c = vec3(0.0, 0.5, 1.0);
	vec3 x = (vec3(t) - c) / uSpread;
	return exp(-x * x) + 1e-4;
}

void main() {
	vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
	vec3 base = sbg(px);

	// uField is the PADDED field rect, so a path edge flush with its own
	// viewBox border is still interior to the texture and has a real gradient.
	vec2 g = (px - uField.xy) / uField.zw;
	if (any(lessThan(g, vec2(0.0))) || any(greaterThan(g, vec2(1.0)))) {
		frag = vec4(0.0);
		return;
	}

	vec4 hg4 = texture(uH, g);
	// Match the CSS circular corner rather than the optical field's Bézier.
	vec2 halfSize = uCard.zw * 0.5;
	vec2 corner = abs(px - uCard.xy - halfSize) - halfSize + uCardRadius;
	float outline = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - uCardRadius;
	float cov = hg4.a * clamp(-outline, 0.0, 1.0);
	if (cov <= 0.002) {
		frag = vec4(0.0);
		return;
	}

	// --- Gradient of the height field.
	// Sobel over a TWO-texel radius. The wider baseline averages out residual
	// quantisation and blur seams, which is what produced straight sharp lines
	// at high Smoothness. Cost is identical: still 8 taps.
	// The gradient arrives precomputed in RG. It used to be differenced from h
	// here, but h sits near 1.0 while neighbouring texels differ by ~1e-3, so on
	// the half-float fallback that subtraction kept only a few bits and banded
	// into iso-distance contours. Storing the derivative instead keeps full
	// relative precision, and costs 8 fewer texture fetches per fragment.
	float gx = hg4.r;
	float gy = hg4.g;

	// Soft-limit the slope. Where a feature is THINNER than Depth - the thin
	// tip, the inside of a tight corner - the whole rim ramp is squeezed into a
	// couple of texels, the raw gradient explodes and the displacement jumps
	// many pixels between neighbours. That is what reads as a hard sharp wedge.
	// tanh caps the slope smoothly; broad rims sit far below the limit and are
	// untouched, so this costs nothing where nothing is wrong.
	float gm = length(vec2(gx, gy)) * uGain;
	if (gm > 1e-5) {
		float lim = 1.35;
		float sc = lim * tanh(gm / lim) / gm;
		gx *= sc;
		gy *= sc;
	}

	vec3 n = normalize(vec3(-gx * uGain, -gy * uGain, 1.0));

	// Slope magnitude localises every rim feature: ~0 across the flat interior,
	// peaking in the narrow boundary band - exactly what "along the curved
	// edge" means in Figma's docs. Smoothstep, not a raw clamp, or the slope
	// discontinuity reads as a hard line where the rim meets the interior.
	float slope = clamp(length(vec2(gx, gy)) * uGain, 0.0, 1.0);
	slope = slope * slope * (3.0 - 2.0 * slope);

	vec2 d = n.xy * uRefract;

	// Chromatic split direction is the SURFACE GRADIENT; the width is gated by
	// the RIM PROFILE (edge), not by slope - slope peaks in a narrow ridge and
	// confined the dispersion to a thin line.
	vec2 dir = normalize(vec2(gx, gy) + vec2(1e-6));
	float edge = clamp(1.0 - hg4.b, 0.0, 1.0);
	edge = pow(edge, uFall);
	// Local thickness. A thin tip and a broad rim BOTH have h~0 at the very
	// edge, so per-pixel height cannot tell them apart - the neighbourhood
	// average can. Four wide taps: a low average means the feature is thinner
	// than Depth, so the dispersion must shrink with it, as Figma does. Without
	// this the red-shifted tap at the tip travels the full band width into
	// bright screen content and comes back as that hard orange streak.
	float sp = 40.0;
	float nbr = hAt(g + vec2(-uHTexel.x * sp, 0.0)) + hAt(g + vec2(uHTexel.x * sp, 0.0))
		+ hAt(g + vec2(0.0, -uHTexel.y * sp)) + hAt(g + vec2(0.0, uHTexel.y * sp));
	float thick = smoothstep(0.06, 0.42, nbr * 0.25);

	// The hard wedge at the tip is REFRACTION, not dispersion, so the same
	// thin-feature factor has to gate the displacement too. thick is ~1 across
	// the broad rim, so the calibrated body of the match is unaffected.
	d *= mix(0.45, 1.0, thick);
	float w = uDisp * edge * thick;


	float taps = float(uTaps);
	// Mip level that matches the spacing between frost taps.
	// Figma is visibly soft inside even at Frost 5, so the glass carries a
	// baseline blur. Physically the backdrop is gathered over a refracted cone,
	// never a single ray, so zero frost still averages a small area.
	float fr = uFrost + 2.2;
	float flod = log2(max(1.0, fr * 2.5 / sqrt(taps)));
	vec3 num = vec3(0.0);
	vec3 den = vec3(0.0);
	vec3 blur = vec3(0.0);
	float bden = 0.0;
	for (int i = 0; i < NS_MAX; i++) {
		if (i >= uTaps) break;
		float t = (float(i) + 0.5) / taps;
		// s in [-1, 1]: red bends least, blue bends most
		float s = t * 2.0 - 1.0;
		// Frost ring rotates with the spectral index so a single loop covers
		// both the blur and the dispersion.
		float a = t * TAU * 3.0;
		// Golden angle: consecutive taps never line up, so the disc fills evenly
		// instead of clustering into the spokes a fixed turn count produces.
		float ga = float(i) * 2.39996323;
		vec2 o = vec2(cos(ga), sin(ga)) * fr * sqrt(t);
		vec3 wt = spectralWeight(t);
		num += wt * sbgL(px + d + o + dir * (w * s), flod);
		blur += sbgL(px + d + o, flod);
		bden += 1.0;
		den += wt;
	}
	vec3 disp = num / den;
	blur /= max(bden, 1.0);
	float fringe = clamp(edge * 1.35, 0.0, 1.0);
	vec3 col = mix(blur, disp, fringe);

	// Integrating a spectrum is an AVERAGING operation, so it inherently pulls
	// the result toward grey. Figma's band is vividly saturated, so chroma is
	// restored explicitly: keep the integrated luminance, scale only the colour
	// difference from it.
	float lum = dot(col, LUMA);
	float boost = mix(1.0, uChroma, edge);
	col = clamp(vec3(lum) + (col - vec3(lum)) * boost, 0.0, 1.0);

	// Steep glass compresses the backdrop and loses light.
	col *= (1.0 - uDark * slope);

	// Fill #2A2E30
	col = mix(col, uTint, uTintAmt);

	// Projected light. Splay sets how widely it spreads, so it maps to the
	// specular lobe width. Figma reports Light intensity 0% here, so this is
	// off by default.
	if (uSpec > 0.001) {
		float la = radians(uLight);
		vec3 L = normalize(vec3(cos(la), sin(la), 0.75));
		float shine = 96.0 / (1.0 + uSplay * uSplay * 4.0);
		col += pow(max(dot(n, L), 0.0), shine) * uSpec * slope;
	}

	frag = vec4(mix(col, vec3(1.0), 0.5), cov);
}`);if(i.attachShader(s,c),i.attachShader(s,l),i.linkProgram(s),i.deleteShader(c),i.deleteShader(l),!i.getProgramParameter(s,i.LINK_STATUS))throw Error(i.getProgramInfoLog(s));i.useProgram(s),i.bindVertexArray(i.createVertexArray());let u=Object.fromEntries([`uBg`,`uH`,`uRes`,`uBgMul`,`uBgAdd`,`uHTexel`,`uField`,`uCard`,`uCardRadius`,`uRefract`,`uDisp`,`uFrost`,`uGain`,`uDark`,`uSpec`,`uSplay`,`uLight`,`uChroma`,`uSpread`,`uFall`,`uTintAmt`,`uTint`,`uTaps`].map(e=>[e,i.getUniformLocation(s,e)])),d=!!i.getExtension(`OES_texture_float_linear`),f=i.createTexture();function p(e,t){i.activeTexture(i.TEXTURE0+e),i.bindTexture(i.TEXTURE_2D,t),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,i.LINEAR)}i.uniform1i(u.uBg,0),i.uniform1i(u.uH,1),i.uniform1f(u.uDark,0),i.uniform1f(u.uSpec,.96),i.uniform1f(u.uSplay,1),i.uniform1f(u.uLight,-45),i.uniform1f(u.uChroma,1.55),i.uniform1f(u.uSpread,.26),i.uniform1f(u.uFall,1.25),i.uniform1f(u.uTintAmt,0),i.uniform3f(u.uTint,1,1,1),i.uniform1i(u.uTaps,40);let m=new Worker(new URL(new URL(`process-glass-worker-D4-Z02Ea.js`,import.meta.url).href,``+import.meta.url),{type:`module`}),h=new Map,g=0,_=!1,v=!1,y=!1,b=0,x=null,S=``;function C(t){v=!0,e.classList.remove(`webgl-glass`),r.remove(),m.terminate(),console.warn(`Process glass uses its CSS fallback:`,t)}m.onerror=e=>C(e.message),m.onmessage=({data:e})=>{if(e.error)return C(e.error);let t=h.get(e.key);t&&!v&&(t.texture=i.createTexture(),p(1,t.texture),i.texImage2D(i.TEXTURE_2D,0,e.float32?i.RGBA32F:i.RGBA16F,e.width,e.height,0,i.RGBA,e.float32?i.FLOAT:i.HALF_FLOAT,e.data),t.field={...e,data:void 0},D())},r.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),C(`WebGL context lost`)});function w(e,t){let n=Math.round(e.width),r=Math.round(e.height),i=`${n}:${r}:${t}`;if(!h.has(i)){h.set(i,{});let e=Math.min(n,r)/199.5,a=`M${t},0 H${n-t} Q${n},0 ${n},${t}
        V${r-t} Q${n},${r} ${n-t},${r}
        H${t} Q0,${r} 0,${r-t} V${t} Q0,0 ${t},0 Z`;m.postMessage({key:i,args:{pathD:a,viewW:n,viewH:r,scale:2,depth:42.5*e,profile:1,smooth:6*e,float32:d}})}return h.get(i)}function T(e){let n=getComputedStyle(t),r=t.getBoundingClientRect().height/t.offsetHeight,a=parseFloat(n.fontSize)*r,o=t.textContent.toUpperCase(),s=`${a}:${o}:${e}`;if(S===s)return;let c=document.createElement(`canvas`),l=c.getContext(`2d`),u=`900 ${a}px "Vetka Glass Heading"`;l.font=u;let d=l.measureText(o),m=64*r,h=Math.ceil(d.width+m*2),g=Math.ceil(a+m*2);c.width=Math.ceil(h*e),c.height=Math.ceil(g*e),l.scale(e,e),l.fillStyle=`#fff`,l.fillRect(0,0,h,g),l.font=u,l.fillStyle=n.color;let _=(a-d.fontBoundingBoxAscent-d.fontBoundingBoxDescent)/2+d.fontBoundingBoxAscent;l.fillText(o,m,m+_),x={width:h,height:g,image:c,padding:m,textWidth:d.width},S=s,p(0,f),i.texImage2D(i.TEXTURE_2D,0,i.RGBA,i.RGBA,i.UNSIGNED_BYTE,c),i.generateMipmap(i.TEXTURE_2D),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR_MIPMAP_LINEAR)}function E(){if(g=0,!_||v||y)return;let a=r.getBoundingClientRect(),o=t.getBoundingClientRect(),c=Math.min(devicePixelRatio||1,1.5),l=Math.round(a.width*c),d=Math.round(a.height*c);(r.width!==l||r.height!==d)&&(r.width=l,r.height=d),T(c),i.viewport(0,0,l,d),i.disable(i.SCISSOR_TEST),i.clearColor(0,0,0,0),i.clear(i.COLOR_BUFFER_BIT),i.useProgram(s),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,f),i.uniform2f(u.uRes,l,d);let p=(o.left-a.left+(o.width-x.textWidth)/2-x.padding)*c,m=(o.top-a.top-x.padding)*c;i.uniform2f(u.uBgMul,1/x.image.width,1/x.image.height),i.uniform2f(u.uBgAdd,-p/x.image.width,-m/x.image.height),i.enable(i.SCISSOR_TEST);let h=!0;for(let e of n){let t=e.getBoundingClientRect(),n=t.width/e.offsetWidth,r=parseFloat(getComputedStyle(e).borderTopLeftRadius)*n,o=w(t,r);if(!o.field){h=!1;continue}if(t.bottom<a.top||t.top>a.bottom)continue;let{field:s}=o;i.activeTexture(i.TEXTURE1),i.bindTexture(i.TEXTURE_2D,o.texture);let f=s.pad/s.scale,p=(t.left-a.left)*c,m=(t.top-a.top)*c,g=t.width*c,_=t.height*c;i.uniform4f(u.uCard,p,m,g,_),i.uniform1f(u.uCardRadius,r*c),i.uniform2f(u.uHTexel,1/s.width,1/s.height),i.uniform4f(u.uField,p-f*c,m-f*c,g+f*2*c,_+f*2*c);let v=Math.min(t.width,t.height)/199.5;i.uniform1f(u.uRefract,-36.96*v*c),i.uniform1f(u.uDisp,26*v*c),i.uniform1f(u.uFrost,Math.max(0,11*c-2.2)*n),i.uniform1f(u.uGain,123*s.scale/4);let y=Math.max(0,Math.floor(p)),b=Math.max(0,Math.floor(d-m-_)),x=Math.min(l,Math.ceil(p+g)),S=Math.min(d,Math.ceil(d-m));x>y&&S>b&&(i.scissor(y,b,x-y,S-b),i.drawArrays(i.TRIANGLES,0,3))}i.disable(i.SCISSOR_TEST),e.classList.toggle(`webgl-glass`,h),r.style.visibility=h?`visible`:`hidden`}function D(){!g&&_&&!v&&(g=requestAnimationFrame(E))}e.querySelector(`.process-heading-track`).after(r);let O=new IntersectionObserver(([e])=>{_=e.isIntersecting,D()},{rootMargin:`200px`});O.observe(e);function k(){y=!0,e.classList.remove(`webgl-glass`),r.style.visibility=`hidden`,clearTimeout(b),b=setTimeout(()=>{for(let e of h.values())e.texture&&i.deleteTexture(e.texture);h.clear(),y=!1,D()},120)}let A=new ResizeObserver(k);return A.observe(e),A.observe(r),n.forEach(e=>A.observe(e)),window.addEventListener(`scroll`,D,{passive:!0}),window.addEventListener(`resize`,k,{passive:!0}),()=>{v=!0,g&&cancelAnimationFrame(g),clearTimeout(b),O.disconnect(),A.disconnect(),window.removeEventListener(`scroll`,D),window.removeEventListener(`resize`,k),m.terminate();for(let e of h.values())e.texture&&i.deleteTexture(e.texture);i.deleteTexture(f),i.deleteProgram(s),document.fonts.delete(a),e.classList.remove(`webgl-glass`),r.remove()}}export{e as mountProcessGlass};