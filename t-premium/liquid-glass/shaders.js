// Extracted from LIQUID-GLASS renderer.js; see README.md for source and adaptation.
export const VS = `#version 300 es
void main() {
	int id = gl_VertexID;
	vec2 p = vec2(float((id << 1) & 2), float(id & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

export const FS_GLASS = `#version 300 es
precision highp float;

uniform sampler2D uBg;
uniform sampler2D uH;
uniform highp isampler2D uOptics;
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
uniform bool uClearCenter;
uniform float uPixelRatio;
uniform float uLight;
uniform float uChroma;
uniform float uFall;
uniform float uSpread;
uniform float uTintAmt;
uniform bool uMeasuredOptics;
uniform bool uOffsetMap;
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

vec3 measuredOptics(vec2 uv) {
	ivec2 bounds = textureSize(uOptics, 0) - 1;
	vec2 grid = clamp(uv * vec2(bounds + 1) - 0.5, vec2(0.0), vec2(bounds));
	ivec2 lo = ivec2(grid);
	ivec2 hi = min(lo + 1, bounds);
	vec2 f = fract(grid);
	vec3 a = mix(vec3(texelFetch(uOptics, lo, 0).rgb), vec3(texelFetch(uOptics, ivec2(hi.x, lo.y), 0).rgb), f.x);
	vec3 b = mix(vec3(texelFetch(uOptics, ivec2(lo.x, hi.y), 0).rgb), vec3(texelFetch(uOptics, hi, 0).rgb), f.x);
	return mix(a, b, f.y) / 64.0;
}

void main() {
	vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
	vec2 halfSize = uCard.zw * 0.5;
	vec2 corner = abs(px - uCard.xy - halfSize) - halfSize + uCardRadius;
	float outline = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - uCardRadius;

	if (uMeasuredOptics) {
		vec2 local = (px - uCard.xy) / uCard.zw;
		// Red and green hold the measured pixel displacement. Blue holds the light response.
		vec3 optics = measuredOptics(local);
		vec2 scale = uCard.zw / vec2(textureSize(uOptics, 0));
		float radius = (uFrost + 2.2);
		vec2 texels = vec2(textureSize(uBg, 0)) * uBgMul;
		float mip = log2(max(1.0, radius * max(texels.x, texels.y) * 0.52));
		vec3 transmitted = vec3(0.0);
		float light = 0.0;
		// Blend the refracted samples, so quantization in the optical field is
		// softened along with the photograph. Keep the thin rim sharply defined.
		float interior = smoothstep(2.0, radius * 1.4, -outline);
		for (int i = 0; i < 16; i++) {
			float f = float(i) + 0.5;
			float angle = f * 2.39996323;
			vec2 sampleOffset = vec2(cos(angle), sin(angle)) * radius * sqrt(f / 16.0);
			vec3 sampleOptics = measuredOptics(local + interior * sampleOffset / uCard.zw);
			transmitted += sbgL(px + sampleOptics.rg * scale + sampleOffset, mip);
			light += sampleOptics.b;
		}
		frag = vec4(transmitted / 16.0 + mix(optics.b, light / 16.0, interior) / 255.0,
			clamp(0.5 - outline, 0.0, 1.0));
		return;
	}

	// uField is the PADDED field rect, so a path edge flush with its own
	// viewBox border is still interior to the texture and has a real gradient.
	// Preserve both curved ends at native resolution, repeating the flat center.
	vec2 fieldPoint = px - uField.xy;
	float extra = max(0.0, uCard.z - 2.0 * uField.x - uField.z);
	fieldPoint.x -= clamp(fieldPoint.x - uField.z * 0.5, 0.0, extra);
	vec2 g = fieldPoint / uField.zw;
	if (any(lessThan(g, vec2(0.0))) || any(greaterThan(g, vec2(1.0)))) {
		frag = uOffsetMap ? vec4(0.5, 0.5, 0.0, 1.0) : vec4(0.0);
		return;
	}

	vec4 hg4 = texture(uH, g);
	// Match the CSS circular corner rather than the optical field's Bézier.
	float cov = hg4.a * clamp(-outline, 0.0, 1.0);
	if (cov <= 0.002) {
		frag = uOffsetMap ? vec4(0.5, 0.5, 0.0, 1.0) : vec4(0.0);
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
	if (uOffsetMap) {
		// Encode the same lens for the live page behind the fixed navigation.
		frag = vec4(0.5 + d / (2.0 * abs(uRefract)), 0.0, 1.0);
		return;
	}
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

	// The curved rim catches the incident light and its opposite reflection.
	vec3 cream = vec3(1.0, 0.976, 0.929);
	if (uSpec > 0.0) {
		float angle = radians(uLight);
		vec2 light = vec2(sin(angle), -cos(angle));
		vec2 normal = sign(px - uCard.xy - halfSize) * max(corner, 0.0);
		float facing = dot(normal / max(length(normal), 0.001), light);
		float distanceIn = max(-outline, 0.0) / uPixelRatio;
		float rim = 1.0 - smoothstep(0.35, 1.45, distanceIn);
		float glow = exp(-distanceIn / 6.0);
		col = mix(col, cream, 0.3);
		col *= 1.0 - 0.045 * uSpec * max(facing, 0.0) * glow;
		col = mix(col, vec3(1.0), uSpec * abs(facing) * (0.9 * rim + 0.1 * glow));
	} else {
		col = mix(col, cream, 0.2);
	}
	// The phone cards already have a translucent CSS fill. Only composite the curved edge.
	float alpha = clamp(0.5 - outline, 0.0, 1.0);
	if (uClearCenter) alpha *= 1.0 - smoothstep(1.0, uCardRadius, -outline);
	frag = vec4(col, alpha);
}`

