#version 450
// Photo Mode: the look of the photo. One pass over the finished picture: chromatic aberration, a diffusion filter,
// the film look and its strength, exposure, contrast, saturation, temperature, vignette,
// the aspect ratio's bars, the frame, and the shutter's flash. Everything here is in the saved photo.
//
// A high-resolution photo is taken in tiles (CameraLens.tile): `tile` says which one this picture is, so every
// position-dependent part (bars, frame, vignette, the lens's softness) is worked out across the whole photo and
// the tiles put side by side make one seamless picture.
layout(set = 0, binding = 0) uniform sampler2D scene;
layout(location = 0) out vec4 colour;
layout(push_constant) uniform Params {
    vec4 tile;         // tiles across (1: the whole screen), this tile's column, its row (0 top), unused
    float preset;      // the film look, 0 none
    float intensity;   // 0 to 1
    float exposure;    // EV
    float contrast;    // -1 to 1
    float saturation;  // -1 to 1
    float temperature; // -1 (cool) to 1 (warm)
    float vignette;    // 0 to 1
    float aberration;  // 0 to 1
    float aspect;      // width / height of the photo, 0 the screen's
    float border;      // the frame, 0 none
    float flash;       // the shutter's flash, 0 to 1
    float diffusion;   // the mist filter, 0 to 1
} pc;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float grid() { return max(pc.tile.x, 1.0); }
vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toDisplay(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float luma(vec3 c) { return dot(c, LUMA); }
vec3 sat(vec3 c, float s) { return mix(vec3(luma(c)), c, s); }
vec3 linearContrast(vec3 c, float k) { return clamp((c - 0.5) * k + 0.5, 0.0, 1.0); }
// A film's S curve: 0 none, 1 a strong one; the ends stay put.
vec3 sCurve(vec3 c, float k) { c = clamp(c, 0.0, 1.0); return mix(c, c * c * (3.0 - 2.0 * c), k); }
// Blacks lifted to `lo` and whites brought down to `hi` (a print's paper and its densest black).
vec3 range3(vec3 c, vec3 lo, vec3 hi) { return lo + c * (hi - lo); }
// Shadows pushed toward one tint and highlights toward another.
vec3 splitTone(vec3 c, vec3 shadows, vec3 highlights, float amount) {
    const float l = luma(c);
    const vec3 tint = mix(shadows, highlights, smoothstep(0.1, 0.9, l));
    return clamp(c + (tint - vec3(luma(tint))) * amount, 0.0, 1.0);
}

float hue(vec3 c) {
    const float mx = max(c.r, max(c.g, c.b));
    const float mn = min(c.r, min(c.g, c.b));
    const float d = mx - mn;
    if (d < 1e-5) return 0.0;
    float h = 0.0;
    if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    return h / 6.0;
}

// How much of a colour lies in a band of hue (0 to 1 round the circle), weighted by how saturated it is.
float hueBand(vec3 c, float centre, float width) {
    const float mx = max(c.r, max(c.g, c.b));
    const float s = mx > 1e-5 ? (mx - min(c.r, min(c.g, c.b))) / mx : 0.0;
    float dh = abs(hue(c) - centre);
    dh = min(dh, 1.0 - dh);
    return (1.0 - smoothstep(width * 0.5, width, dh)) * smoothstep(0.05, 0.3, s);
}

// A static hash: the print's paper, the same in every tile and every frame.
float hashStatic(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float valueNoise(vec2 p) {
    const vec2 i = floor(p);
    const vec2 f = fract(p);
    const vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashStatic(i), hashStatic(i + vec2(1.0, 0.0)), u.x),
               mix(hashStatic(i + vec2(0.0, 1.0)), hashStatic(i + vec2(1.0, 1.0)), u.x), u.y);
}

// ---- where this pixel is ----

vec2 tileUv;   // this picture's uv, what the scene is sampled at
vec2 fullPx;   // the pixel across the whole photo
vec2 fullSize; // the whole photo's size in pixels
vec2 fullUv;   // 0 to 1 across the whole photo (the screen with no tiles)

// The scene at an offset from this pixel given in shares of the whole photo's height.
vec3 sceneAt(vec2 offsetH) {
    const vec2 o = vec2(offsetH.x * fullSize.y / fullSize.x, offsetH.y) * grid();
    return textureLod(scene, clamp(tileUv + o, vec2(0.0), vec2(1.0)), 0.0).rgb;
}

// ---- the film looks (display-referred, 0 to 1 in and out) ----

// CineStill-style halation: the red glow film's anti-halation-free base gives bright lights.
vec3 halation(vec3 c) {
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 12; i++) {
        const float a = float(i) * 0.5235988;
        const vec3 s = sceneAt(vec2(cos(a), sin(a)) * 0.006);
        glow += s * smoothstep(0.72, 0.98, luma(s));
    }
    glow /= 12.0;
    return clamp(c + glow * vec3(1.0, 0.32, 0.12) * 0.9, 0.0, 1.0);
}

// An integer hash (no sin: exact on every GPU, no blocks or patterns) and smooth noise from it.
float hashU(vec2 p, uint salt) {
    uvec2 q = uvec2(ivec2(p) + 65536);
    uint h = q.x * 1973u + q.y * 9277u + salt * 26699u;
    h = (h ^ 61u) ^ (h >> 16u);
    h *= 9u;
    h ^= h >> 4u;
    h *= 0x27d4eb2du;
    h ^= h >> 15u;
    return float(h & 0xffffffu) / 16777216.0;
}
float smoothNoise(vec2 p, uint salt) {
    const vec2 i = floor(p);
    const vec2 f = fract(p);
    const vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashU(i, salt), hashU(i + vec2(1.0, 0.0), salt), u.x),
               mix(hashU(i + vec2(0.0, 1.0), salt), hashU(i + vec2(1.0, 1.0), salt), u.x), u.y);
}

// The plate's response: an orthochromatic glass plate saw blue and green but was blind to red, so reds and warm
// light went dark and skies white; the photographer's longer exposure brought the middle tones back up.
float plate(vec3 c) {
    const float ortho = dot(c, vec3(0.18, 0.55, 0.27));
    return pow(clamp(mix(ortho, luma(c), 0.4), 0.0, 1.0), 0.82);
}

float plateRing(float radius) {
    float sum = 0.0;
    for (int i = 0; i < 12; i++) {
        const float a = float(i) * 0.5235988;
        sum += plate(sceneAt(vec2(cos(a), sin(a)) * radius));
    }
    return sum / 12.0;
}

float glowRing(float radius) {
    float sum = 0.0;
    for (int i = 0; i < 12; i++) {
        const float a = float(i) * 0.5235988 + 0.26;
        const float m = plate(sceneAt(vec2(cos(a), sin(a)) * radius));
        const float hi = clamp((m - 0.55) / 0.4, 0.0, 1.0);
        sum += hi * hi;
    }
    return sum / 12.0;
}

// "Satie": a portrait from Paris around 1900, as Erik Satie's were made: a red-blind glass plate, an uncoated
// portrait lens (soft, softer toward the edges, glowing round the lights, its glare lifting the shadows, dark in the
// corners) and a neutral gelatin silver print with its grain.
vec3 satie(vec3 c) {
    float m = plate(c);
    // the lens: a little soft everywhere, much softer toward the edges (its curved field)
    const vec2 fromCentre = (fullUv - 0.5) * vec2(fullSize.x / fullSize.y, 1.0);
    const float r2 = dot(fromCentre, fromCentre);
    const float edge = clamp(r2 / 0.45, 0.0, 1.0) * 0.8;
    m = mix(m, plateRing(0.0011), 0.55);
    m = mix(m, plateRing(0.0045), edge);
    // halation and the uncoated glass's glare
    const float glow = (glowRing(0.006) + glowRing(0.014)) * 0.5;
    m = m + glow * 0.28 * (1.0 - m) + 0.025;
    // the print: a gentle S, rich blacks, bright paper
    m = clamp((m - 0.04) / 0.9, 0.0, 1.0);
    m = mix(m, m * m * (3.0 - 2.0 * m), 0.55);
    m = 0.05 + m * 0.88;
    // the lens's dark corners and the print's uneven density
    m *= 1.0 - pow(clamp((sqrt(r2) - 0.35) / 0.55, 0.0, 1.0), 1.6) * 0.38;
    m *= 0.97 + smoothNoise(fullUv * vec2(16.0, 9.0), 7u) * 0.05;
    // silver grain, strongest in the middle tones, a pixel and a half across
    const float g = (hashU(floor(fullPx), 11u) + hashU(floor(fullPx) + vec2(1.0, 0.0), 11u) - 1.0) * 0.7;
    m += g * 0.05 * (1.0 - abs(m - 0.5) * 1.4);
    // the paper's tone: neutral, the faintest warmth
    return mix(vec3(0.032, 0.03, 0.028), vec3(0.955, 0.94, 0.905), clamp(m, 0.0, 1.0));
}

// "Infrared": a false-colour infrared slide behind a yellow filter. The film's three layers saw infrared, red and
// green, printed as red, green and blue: leaves (bright in infrared) turn red and magenta, skies deep blue, skin and
// stone pale gold.
vec3 infrared(vec3 c) {
    const float leaf = clamp((c.g - max(c.r, c.b)) * 4.0, 0.0, 1.0) * smoothstep(0.03, 0.2, c.g);
    const float blue = clamp((c.b - max(c.r, c.g)) * 2.5, 0.0, 1.0);
    // infrared: leaves glow, warm surfaces a little, water and sky stay dark
    // (neutral greys stay grey; skin and wood, warm, are brighter in infrared than in red light, so they print pale gold)
    float ir = c.r + max(c.r - c.b, 0.0) * 0.6 + leaf * 0.75 * (0.4 + c.g) - blue * 0.45;
    ir = clamp(ir, 0.0, 1.0);
    vec3 o = vec3(ir, c.r * 0.95 + c.g * 0.05, c.g * 0.7 + c.b * 0.3);
    // the slide: dense, saturated, a little magenta in the shadows
    o = sat(o, 1.2);
    o = sCurve(pow(o, vec3(1.08)), 0.35);
    return splitTone(o, vec3(0.6, 0.3, 0.6), vec3(1.0, 0.95, 0.85), 0.06);
}

vec3 filmLook(vec3 c, int p) {
    if (p == 1) { // Portrait 400: soft contrast, creamy warm skin, gentle pastel greens
        const float greens = hueBand(c, 0.3, 0.18);
        c = mix(c, sat(c, 0.7) * vec3(1.02, 1.0, 0.9), greens * 0.6);
        c = sat(c, 0.92) * vec3(1.04, 1.0, 0.95);
        c = range3(sCurve(c, 0.15), vec3(0.035, 0.03, 0.03), vec3(0.98, 0.97, 0.94));
        return splitTone(c, vec3(0.45, 0.5, 0.55), vec3(1.0, 0.85, 0.7), 0.06);
    } else if (p == 2) { // Chrome 64: dense shadows, deep warm reds and saturated blues, the classic slide
        const float reds = hueBand(c, 0.0, 0.14);
        c = mix(c, c * vec3(1.06, 0.9, 0.88), reds * 0.6);
        c = sat(c, 1.2) * vec3(1.03, 1.0, 0.96);
        c = sCurve(pow(c, vec3(1.12)), 0.45);
        return splitTone(c, vec3(0.5, 0.42, 0.38), vec3(1.0, 0.92, 0.78), 0.08);
    } else if (p == 3) { // Velvet 50: the landscape slide: vivid greens and skies, rich contrast
        const float foliage = hueBand(c, 0.28, 0.2);
        c = mix(c, sat(c, 1.35), foliage * 0.5);
        c = sCurve(sat(c, 1.4), 0.35);
        return splitTone(c, vec3(0.55, 0.4, 0.6), vec3(0.95, 0.95, 1.0), 0.05);
    } else if (p == 4) { // Reportage: muted documentary colour, hard shadows, soft highlights, cyan-leaning blues
        const float blues = hueBand(c, 0.6, 0.2);
        c = mix(c, sat(c, 0.6) * vec3(0.92, 1.0, 1.0), blues * 0.6);
        c = sat(c, 0.72);
        c = pow(c, vec3(1.1));
        c = mix(c, sCurve(c, 1.0), 0.25);
        return range3(c, vec3(0.02), vec3(0.95, 0.95, 0.93));
    } else if (p == 5) { // Tungsten 800: the night cinema stock: cool light, teal shadows, red halation round lights
        c = halation(c);
        c = c * vec3(0.9, 0.98, 1.1);
        c = splitTone(c, vec3(0.2, 0.55, 0.6), vec3(1.0, 0.82, 0.7), 0.18);
        return range3(sCurve(c, 0.25), vec3(0.03, 0.04, 0.05), vec3(1.0));
    } else if (p == 6) { // Gold 200: the warm consumer film of summer snapshots
        c = sat(c, 1.12) * vec3(1.06, 1.02, 0.86);
        c = range3(sCurve(c, 0.2), vec3(0.04, 0.03, 0.02), vec3(1.0, 0.98, 0.9));
        return splitTone(c, vec3(0.6, 0.45, 0.3), vec3(1.0, 0.9, 0.6), 0.08);
    } else if (p == 7) { // Superia 400: punchy, green-leaning shadows, cool clean highlights
        c = sat(c, 1.12);
        c = splitTone(c, vec3(0.35, 0.6, 0.45), vec3(0.9, 0.95, 1.0), 0.12);
        return range3(sCurve(c, 0.3), vec3(0.02, 0.03, 0.025), vec3(0.99));
    } else if (p == 8) { // Ektar 100: the most saturated negative: crisp, vibrant, fine
        return sCurve(sat(c, 1.38), 0.3);
    } else if (p == 9) { // Bleach Bypass: silver kept in the print: low colour, harsh contrast, metallic
        const float l = luma(c);
        const vec3 overlay = mix(2.0 * c * l, 1.0 - 2.0 * (1.0 - c) * (1.0 - l), step(0.5, l));
        c = mix(c, overlay, 0.8);
        return sCurve(sat(c, 0.42), 0.3);
    } else if (p == 10) { // Teal & Orange: the blockbuster grade
        const float skin = hueBand(c, 0.07, 0.12);
        vec3 g = splitTone(c, vec3(0.0, 0.5, 0.6), vec3(1.0, 0.6, 0.3), 0.35);
        g = mix(g, c * vec3(1.04, 1.0, 0.95), skin * 0.5);
        return sCurve(sat(g, 1.1), 0.25);
    } else if (p == 11) { // Three-Strip: the dye-transfer colour of 1930s and 1950s cinema
        const vec3 mattes = vec3(c.r - (c.g + c.b) * 0.5, c.g - (c.r + c.b) * 0.5, c.b - (c.r + c.g) * 0.5);
        c = clamp(c + mattes * 0.5, 0.0, 1.0);
        c = sCurve(c * vec3(1.03, 1.0, 0.97), 0.35);
        return range3(c, vec3(0.02, 0.015, 0.02), vec3(0.98, 0.96, 0.9));
    } else if (p == 12) { // Pan 50: smooth fine-grain black and white with a gentle red filter: dark skies, glowing skin
        float m = dot(c, vec3(0.42, 0.5, 0.08));
        m = mix(m, m * m * (3.0 - 2.0 * m), 0.25);
        return vec3(clamp(m * 1.02, 0.0, 1.0)) * vec3(1.0, 0.995, 0.985);
    } else if (p == 13) { // Instant: the instant print: soft, faded blacks, warm highlights, cyan shadows
        c = sat(c, 0.85);
        c = splitTone(c, vec3(0.25, 0.55, 0.6), vec3(1.0, 0.88, 0.7), 0.16);
        c = range3(sCurve(c, 0.1), vec3(0.1, 0.09, 0.12), vec3(0.97, 0.94, 0.86));
        const float edge = length((fullUv - 0.5) * vec2(1.0, 1.0));
        return c * (1.0 - smoothstep(0.45, 0.8, edge) * 0.25);
    } else if (p == 14) { // Satie
        return satie(c);
    } else if (p == 15) { // Infrared
        return infrared(c);
    }
    return c;
}

float inRect(vec2 p, vec2 lo, vec2 hi) {
    return step(lo.x, p.x) * step(lo.y, p.y) * step(p.x, hi.x) * step(p.y, hi.y);
}

void main() {
    const vec2 size = vec2(textureSize(scene, 0));
    const vec2 px = gl_FragCoord.xy;
    const float g = grid();
    tileUv = px / size;
    fullSize = size * g;
    fullPx = px + vec2(pc.tile.y, pc.tile.z) * size;
    fullUv = fullPx / fullSize;

    // the photo's rectangle inside the whole picture (the aspect ratio's bars)
    const float screenAspect = fullSize.x / fullSize.y;
    vec2 lo = vec2(0.0);
    vec2 hi = fullSize;
    if (pc.aspect > 0.01) {
        if (pc.aspect > screenAspect) {
            const float h = fullSize.x / pc.aspect;
            lo.y = (fullSize.y - h) * 0.5;
            hi.y = lo.y + h;
        } else {
            const float w = fullSize.y * pc.aspect;
            lo.x = (fullSize.x - w) * 0.5;
            hi.x = lo.x + w;
        }
    }
    if (inRect(fullPx, lo, hi) < 0.5) {
        colour = vec4(vec3(0.0), 1.0);
        return;
    }
    const float minSide = min(hi.x - lo.x, hi.y - lo.y);
    // the picture inside the frame's border (src/options.ts BORDER_INSETS has the same: the guides are drawn in it)
    const int b = int(pc.border + 0.5);
    vec4 inset = vec4(0.0); // left, top, right, bottom, in shares of the photo's shorter side
    if (b == 1) inset = vec4(0.026);
    else if (b == 2) inset = vec4(0.053);
    else if (b == 3) inset = vec4(0.045, 0.045, 0.045, 0.19);
    else if (b == 4) inset = vec4(0.04);
    else if (b == 5) inset = vec4(0.0, 0.075, 0.0, 0.075);
    const vec2 plo = lo + inset.xy * minSide;
    const vec2 phi = hi - inset.zw * minSide;
    const vec2 local = (fullPx - plo) / max(phi - plo, vec2(1.0)); // 0 to 1 across the picture

    // chromatic aberration: red and blue pulled apart toward the edges
    vec3 c = textureLod(scene, tileUv, 0.0).rgb;
    if (pc.aberration > 0.001) {
        const vec2 dir = (fullUv - 0.5) * pc.aberration * 0.012 * g;
        c = vec3(textureLod(scene, clamp(tileUv + dir, 0.0, 1.0), 0.0).r, c.g,
                 textureLod(scene, clamp(tileUv - dir, 0.0, 1.0), 0.0).b);
    }

    // diffusion: a mist filter on the lens. One fixed spiral of 32 taps out to 4% of the picture's height (the same
    // for every pixel, so neighbours read neighbouring texels and it stays cheap), nearer taps weighing more: the near
    // taps soften the detail a little, the veil lifts and greys the darks, the lights bloom over all
    if (pc.diffusion > 0.001) {
        const float a = pc.diffusion;
        vec3 glow = vec3(0.0);
        vec3 veil = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 32; i++) {
            const float t = (float(i) + 0.5) / 32.0;
            const float r = 0.042 * t * t + 0.003;
            const float ang = float(i) * 2.39996323;
            const vec3 s = sceneAt(vec2(cos(ang), sin(ang)) * r);
            const float w = 1.0 - t * 0.6;
            glow += s * smoothstep(0.5, 1.0, luma(s)) * w;
            veil += s * w;
            wsum += w;
        }
        glow /= wsum;
        veil /= wsum;
        c = mix(c, veil, 0.1 * a);
        c = c + (vec3(0.04) * (1.0 - c)) * a;
        c = 1.0 - (1.0 - c) * (1.0 - clamp(glow * 1.6 * a, 0.0, 1.0));
    }

    // the film look
    const int p = int(pc.preset + 0.5);
    if (p > 0) c = mix(c, filmLook(c, p), clamp(pc.intensity, 0.0, 1.0));

    // exposure and temperature in light
    vec3 lin = toLinear(c) * exp2(pc.exposure);
    lin *= vec3(1.0 + 0.18 * pc.temperature, 1.0, 1.0 - 0.22 * pc.temperature);
    c = toDisplay(lin);
    // contrast
    c = linearContrast(c, 1.0 + pc.contrast * 0.6);
    // saturation
    c = clamp(sat(c, 1.0 + pc.saturation), 0.0, 1.0);

    // vignette
    if (pc.vignette > 0.001) {
        // fitted to the photo's own frame, whatever its shape (as a post-crop vignette is): an oval that reaches its
        // corners, a little rounder than the frame so a tall or wide photo still darkens on all four sides
        const float frameAspect = (phi.x - plo.x) / max(phi.y - plo.y, 1.0);
        const vec2 shape = mix(vec2(1.0), vec2(sqrt(frameAspect), 1.0 / sqrt(frameAspect)), 0.35);
        const vec2 q = (local - 0.5) * 2.0 * shape / length(shape);
        const float v = smoothstep(0.25, 1.0, length(q));
        c *= 1.0 - v * v * pc.vignette * 0.9;
    }

    // the frame
    const vec2 fromEdge = min(fullPx - lo, hi - fullPx);
    const float edge = min(fromEdge.x, fromEdge.y);
    if (b == 1) { // Fine White
        if (edge < minSide * 0.022) c = vec3(0.97);
        else if (edge < minSide * 0.026) c = vec3(0.1);
    } else if (b == 2) { // Gallery Black
        if (edge < minSide * 0.05) c = vec3(0.02);
        else if (edge < minSide * 0.053) c = vec3(0.85);
    } else if (b == 3) { // Instant Film
        const float side = minSide * 0.045;
        const float bottom = minSide * 0.19;
        if (fullPx.x - lo.x < side || hi.x - fullPx.x < side || fullPx.y - lo.y < side || hi.y - fullPx.y < bottom)
            c = vec3(0.96, 0.95, 0.92);
    } else if (b == 4) { // Gold Line
        const vec3 gold = vec3(0.83, 0.68, 0.36);
        const float m = minSide;
        if (edge < m * 0.035) c = mix(c * 0.25, vec3(0.05, 0.04, 0.03), 0.6);
        if (abs(edge - m * 0.026) < m * 0.0022 || abs(edge - m * 0.036) < m * 0.0012) c = gold;
        const float diamond = abs(fromEdge.x - m * 0.036) + abs(fromEdge.y - m * 0.036);
        if (diamond < m * 0.012) c = gold;
    } else if (b == 5) { // Cinema Film (sprockets)
        const float band = minSide * 0.075;
        const float yTop = hi.y - fullPx.y;
        const float yBot = fullPx.y - lo.y;
        if (yTop < band || yBot < band) {
            c = vec3(0.03);
            const float pitch = band * 0.9;
            const float hx = mod(fullPx.x - lo.x, pitch) - pitch * 0.5;
            const float hy = (yTop < band ? yTop : yBot) - band * 0.5;
            if (abs(hx) < pitch * 0.22 && abs(hy) < band * 0.22) c = vec3(0.92);
        }
    }

    // the shutter's flash (after the photo is taken: never in it)
    c = mix(c, vec3(1.0), clamp(pc.flash, 0.0, 1.0));
    colour = vec4(c, 1.0);
}
