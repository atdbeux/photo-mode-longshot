#version 450
// Photo Mode: the look of the photo. One pass over the finished picture: the lens (fisheye, zoom blur, diffusion,
// chromatic aberration), the film look and its strength, exposure, contrast, saturation, temperature, vignette,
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
    vec4 lens;         // 1 for a fisheye; tan of half the camera's vertical field of view (the fisheye's coverage);
                       // zoom blur 0 to 1; diffusion 0 to 1
    float seed;        // this visit's own wear for the aged print, 0 to 1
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
vec2 frameLo;  // the photo's rectangle inside the picture (inside the aspect ratio's bars), pixels of the whole
vec2 frameHi;

// ---- the lens: where each point of the photo comes from, and what it gathers ----

// A stereographic fisheye drawn over the camera's own (rectilinear) view: the photo's corners stay where they were,
// everything in between bows out from the middle. The shorter the focal length, the stronger it bends.
vec2 lensUv(vec2 u) {
    if (pc.lens.x < 0.5) return u;
    const vec2 centre = (frameLo + frameHi) * 0.5;
    const float halfH = max((frameHi.y - frameLo.y) * 0.5, 1.0);
    const vec2 q = (u * fullSize - centre) / halfH;
    const float r = length(q);
    if (r < 1e-5) return u;
    const vec2 halfFrame = (frameHi - frameLo) * 0.5 / halfH;
    const float rMax = length(halfFrame);
    const float t = max(pc.lens.y * (frameHi.y - frameLo.y) / fullSize.y, 0.02);
    const float thetaMax = atan(rMax * t);
    const float theta = 2.0 * atan(r / rMax * tan(thetaMax * 0.5));
    const vec2 p = q / r * (tan(theta) / t);
    return (centre + p * halfH) / fullSize;
}

// The scene at a point of the whole photo (0 to 1), through the lens, with its chromatic aberration.
vec3 sampleLens(vec2 u) {
    const float g = max(pc.tile.x, 1.0);
    const vec2 t = lensUv(u) * g - pc.tile.yz;
    if (pc.aberration < 0.001) return textureLod(scene, clamp(t, 0.0, 1.0), 0.0).rgb;
    const vec2 dir = (u - 0.5) * pc.aberration * 0.012 * g;
    return vec3(textureLod(scene, clamp(t + dir, 0.0, 1.0), 0.0).r, textureLod(scene, clamp(t, 0.0, 1.0), 0.0).g,
                textureLod(scene, clamp(t - dir, 0.0, 1.0), 0.0).b);
}

// The scene at a point of the whole photo, through the lens, plainly (what a glow or a blur gathers).
vec3 samplePlain(vec2 u) {
    const float g = max(pc.tile.x, 1.0);
    return textureLod(scene, clamp(lensUv(u) * g - pc.tile.yz, 0.0, 1.0), 0.0).rgb;
}

// A pixel's own fixed turn (interleaved gradient noise): gathers that step round it leave a fine even grain, never rings.
float pixelTurn() { return fract(52.9829189 * fract(dot(fullPx, vec2(0.06711056, 0.00583715)))); }

// What the lens gives this pixel: zoomed through (a zoom ring turned during the exposure: streaks from the middle,
// the middle itself sharp) and softened by a diffusion filter (a glow round the lights, a veil over the darks).
vec3 lensColour() {
    vec3 c;
    const vec2 centre = (frameLo + frameHi) * 0.5 / fullSize;
    if (pc.lens.z > 0.001) {
        c = vec3(0.0);
        const float j = pixelTurn();
        for (int i = 0; i < 20; i++) {
            const float s = (float(i) + j) / 20.0 * pc.lens.z * 0.14;
            c += sampleLens(centre + (fullUv - centre) * (1.0 - s));
        }
        c /= 20.0;
    } else {
        c = sampleLens(fullUv);
    }
    if (pc.lens.w > 0.001) {
        const float a = pc.lens.w;
        // one fixed spiral of 32 taps out to 4% of the picture's height (the same for every pixel: neighbours read
        // neighbouring texels, so it is cheap), nearer taps weighing more
        vec3 glow = vec3(0.0);
        vec3 veil = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 32; i++) {
            const float t = (float(i) + 0.5) / 32.0;
            const float r = 0.042 * t * t + 0.003;
            const float ang = float(i) * 2.39996323;
            const vec2 o = vec2(cos(ang) * fullSize.y / fullSize.x, sin(ang)) * r;
            const vec3 s = samplePlain(fullUv + o);
            const float w = 1.0 - t * 0.6;
            glow += s * smoothstep(0.5, 1.0, luma(s)) * w;
            veil += s * w;
            wsum += w;
        }
        glow /= wsum;
        veil /= wsum;
        // the near taps soften the detail a little, the veil lifts and greys the darks, the lights bloom over all
        c = mix(c, veil, 0.1 * a);
        c = c + (vec3(0.04) * (1.0 - c)) * a;
        c = 1.0 - (1.0 - c) * (1.0 - clamp(glow * 1.6 * a, 0.0, 1.0));
    }
    return c;
}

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

// ---- the old machines: a picture made of a coarse grid of cells, each worked out once ----

float bayer4(vec2 id) {
    const ivec2 i = ivec2(mod(id, 4.0));
    const int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
    return (float(m[i.y * 4 + i.x]) + 0.5) / 16.0;
}

// The scene's light at a point of the whole photo, given in pixels.
float lumAt(vec2 px) { return luma(sampleLens(px / fullSize)); }
vec3 colourAt(vec2 px) { return sampleLens(px / fullSize); }

// The handheld camera of 1998: a 128 x 112 sensor that sharpened every edge, four shades by an ordered dither, seen
// on the console's own reflective screen: olive pixels with fine gaps, each casting a faint shadow on the backing.
float pocketShade(vec2 id, float cell) {
    const vec2 ctr = frameLo + (id + 0.5) * cell;
    const float q = cell * 0.25;
    float l = (lumAt(ctr + vec2(-q, -q)) + lumAt(ctr + vec2(q, -q)) + lumAt(ctr + vec2(-q, q)) + lumAt(ctr + vec2(q, q))) * 0.25;
    const float around = lumAt(ctr + vec2(cell, 0.0)) + lumAt(ctr - vec2(cell, 0.0)) + lumAt(ctr + vec2(0.0, cell)) + lumAt(ctr - vec2(0.0, cell));
    // the sensor's edge enhancement, then its exposure: the middle of the scene's light set to the middle grey
    l = l + (l - around * 0.25) * 1.1;
    l = clamp((pow(clamp(l, 0.0, 1.0), 0.8) - 0.5) * 1.65 + 0.5, 0.0, 1.0);
    return clamp(floor(l * 3.0 + bayer4(id)), 0.0, 3.0);
}

vec3 pocketCamera() {
    const float cell = (frameHi.y - frameLo.y) / 112.0;
    const vec2 rel = (fullPx - frameLo) / cell;
    const vec2 id = floor(rel);
    const vec2 f = fract(rel);
    const vec3 shades[4] = vec3[4](vec3(0.122, 0.122, 0.122) * vec3(1.0, 1.04, 0.92), vec3(0.302, 0.325, 0.235),
                                   vec3(0.545, 0.584, 0.427), vec3(0.769, 0.812, 0.631));
    const vec3 backing = vec3(0.71, 0.75, 0.57);
    const float level = pocketShade(id, cell);
    // the pixel inside its fine gap
    const float inside = smoothstep(0.0, 0.09, f.x) * smoothstep(1.0, 0.91, f.x) * smoothstep(0.0, 0.09, f.y) * smoothstep(1.0, 0.91, f.y);
    vec3 col = mix(backing, shades[int(level)], mix(0.55, 1.0, inside) * (level < 2.5 ? 1.0 : 0.0));
    if (level > 2.5) col = mix(backing, shades[3], 0.5);
    // the shadow a darker pixel up and to the left casts on the backing below the liquid crystal
    const vec2 sh = floor(rel - vec2(0.22, 0.22));
    if (sh != id) {
        const float other = pocketShade(sh, cell);
        if (other < level) col *= 1.0 - (level - other) * 0.035;
    }
    // the screen's light: brighter in the middle, a faint unevenness across the plastic
    const float spread = length((fullUv - 0.5) * vec2(1.0, 0.8));
    col *= (1.0 - spread * 0.12) * (0.985 + smoothNoise(fullPx / (cell * 9.0), 23u) * 0.03);
    return col;
}

// The cartridge console of 1996 on a living-room television: a 320 x 240 picture of 16-bit colour (an ordered
// dither between its 32 steps), smoothed by the console's video filter and the composite cable (colour smeared
// further than light), drawn as a cathode-ray tube's scanlines.
vec3 consoleCell(vec2 id, float cell) {
    const vec2 ctr = frameLo + (id + 0.5) * cell;
    const float q = cell * 0.25;
    vec3 s = (colourAt(ctr + vec2(-q, -q)) + colourAt(ctr + vec2(q, q))) * 0.5;
    const int magic[16] = int[16](0, 6, 1, 7, 4, 2, 5, 3, 3, 5, 2, 4, 7, 1, 6, 0);
    const ivec2 m = ivec2(mod(id, 4.0));
    const float d = (float(magic[m.y * 4 + m.x]) + 0.5) / 8.0;
    return floor(clamp(s, 0.0, 1.0) * 31.0 + d) / 31.0;
}

vec3 toYiq(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312))); }
vec3 fromYiq(vec3 y) { return vec3(y.x + 0.956 * y.y + 0.621 * y.z, y.x - 0.272 * y.y - 0.647 * y.z, y.x - 1.106 * y.y + 1.703 * y.z); }

vec3 console64() {
    const float cell = (frameHi.y - frameLo.y) / 240.0;
    const vec2 rel = (fullPx - frameLo) / cell;
    const vec2 id = floor(rel);
    const float fy = fract(rel.y);
    // five cells along the line: light from the nearest three, colour from all five
    vec3 sum = vec3(0.0);
    vec2 wsum = vec2(0.0);
    for (int i = -2; i <= 2; i++) {
        const vec2 cid = id + vec2(float(i), 0.0);
        const vec3 yiq = toYiq(consoleCell(cid, cell));
        const float dx = abs(rel.x - (cid.x + 0.5));
        const float wl = max(0.0, 1.0 - dx / 1.25);
        const float wc = max(0.0, 1.0 - dx / 2.6);
        sum += vec3(yiq.x * wl, yiq.yz * wc);
        wsum += vec2(wl, wc);
    }
    const vec3 yiq = vec3(sum.x / max(wsum.x, 1e-4), sum.yz / max(wsum.y, 1e-4));
    vec3 col = clamp(fromYiq(yiq * vec3(1.0, 1.06, 1.06)), 0.0, 1.0);
    // the beam: bright lines are wider than dark ones, and the gaps between lines show
    const float y = clamp(yiq.x, 0.0, 1.0);
    const float width = mix(0.3, 0.55, y);
    const float d = abs(fy - 0.5);
    const float beam = exp(-(d * d) / (2.0 * width * width));
    col *= beam * mix(1.5, 1.2, y);
    // the tube's gamma and its gentle roll-off of the lights
    col = 1.0 - exp(-col * 1.15);
    return clamp(pow(col, vec3(1.08)) * 1.06, 0.0, 1.0);
}

// ---- the aged print ----

float seedHash(vec2 p, float k) { return hashU(p + vec2(floor(pc.seed * 9973.0), k * 131.0), 41u); }

float fbm(vec2 p, uint salt) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) {
        v += smoothNoise(p, salt + uint(i)) * a;
        p = p * 2.03 + vec2(17.3, 9.1);
        a *= 0.5;
    }
    return v;
}

// The distance from p to the segment ab.
float segment(vec2 p, vec2 a, vec2 b) {
    const vec2 ab = b - a;
    const float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    return length(p - a - ab * t);
}

// A century-old albumen print: warm brown silver gone pale and soft, faded unevenly; brown foxing spots, dust,
// scratches through the emulsion to the paper, a fold that cracked it, corners worn to the paper's fibres.
vec3 agedPrint(vec3 c) {
    const float minSide = min(frameHi.x - frameLo.x, frameHi.y - frameLo.y);
    const vec2 local = (fullPx - frameLo) / minSide; // the photo's own place, in shares of its shorter side
    const vec2 extent = (frameHi - frameLo) / minSide;
    const uint salt = uint(pc.seed * 977.0) + 3u;
    // the image: the plate's response, faded (pale blacks, cream whites, soft middle)
    float m = plate(c);
    m = mix(m, plateRing(0.0012), 0.4);
    const float fade = fbm(local * 2.2, salt) - 0.5;
    const vec2 fromCentre = (local - extent * 0.5) / extent;
    const float edge = length(fromCentre * 2.0);
    m = mix(m, m * m * (3.0 - 2.0 * m), 0.3);
    const float black = 0.2 + fade * 0.08 + smoothstep(0.7, 1.4, edge) * 0.12;
    const float white = 0.9 - fade * 0.04;
    m = black + m * (white - black);
    // the silver's warm brown, yellowing toward the edges
    vec3 col = mix(vec3(0.24, 0.15, 0.09), vec3(0.95, 0.88, 0.74), m);
    col *= mix(vec3(1.0), vec3(1.02, 0.97, 0.85), smoothstep(0.5, 1.3, edge) * 0.6);
    // the paper's own grain and fibre
    col *= 0.97 + smoothNoise(fullPx * 0.6, salt + 5u) * 0.035 + (hashU(floor(fullPx), salt + 9u) - 0.5) * 0.025;
    // foxing: rust-brown spots, a dark core in a pale halo, here and there
    const vec2 fcell = floor(local * 9.0);
    const float ragged = 0.8 + fbm(local * 60.0, salt + 7u) * 0.5;
    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            const vec2 cc = fcell + vec2(float(dx), float(dy));
            if (seedHash(cc, 1.0) > 0.12) continue;
            const vec2 centre = (cc + vec2(seedHash(cc, 2.0), seedHash(cc, 3.0))) / 9.0;
            const float radius = (0.004 + seedHash(cc, 4.0) * 0.012) * ragged;
            const float d = length(local - centre) / radius;
            col = mix(col, col * vec3(1.0, 0.95, 0.85) + vec3(0.03, 0.01, -0.01), (1.0 - smoothstep(1.5, 3.0, d)) * 0.35);
            col = mix(col, vec3(0.55, 0.36, 0.2) * (0.7 + m * 0.3), (1.0 - smoothstep(0.4, 1.0, d)) * 0.6);
        }
    }
    // dust on the negative: tiny pale specks; a few dark hairs of dust on the print
    const vec2 speck = floor(fullPx / (minSide * 0.004));
    if (seedHash(speck, 5.0) < 0.004) {
        const vec2 sc = (speck + vec2(seedHash(speck, 6.0), seedHash(speck, 7.0))) * minSide * 0.004;
        const float d = length(fullPx - sc) / (minSide * (0.0008 + seedHash(speck, 8.0) * 0.0014));
        col = mix(col, vec3(0.97, 0.94, 0.86), (1.0 - smoothstep(0.6, 1.0, d)) * 0.85);
    }
    // scratches: fine bright lines through the emulsion, some long, some short, a little wavering
    const float px = 1.0 / minSide;
    for (int i = 0; i < 7; i++) {
        const float fi = float(i);
        const vec2 a = vec2(seedHash(vec2(fi, 1.0), 9.0), seedHash(vec2(fi, 2.0), 9.0)) * extent;
        const float ang = seedHash(vec2(fi, 3.0), 9.0) * 3.14159 + (i < 4 ? 1.4 : 0.0);
        const float len = 0.08 + seedHash(vec2(fi, 4.0), 9.0) * 0.6;
        const vec2 b = a + vec2(cos(ang), sin(ang)) * len;
        const vec2 wobble = vec2(smoothNoise(local * 14.0 + fi * 7.0, salt + 11u) - 0.5) * 0.004;
        const float d = segment(local + wobble, a, b) / px;
        const float strength = 0.35 + seedHash(vec2(fi, 5.0), 9.0) * 0.5;
        const float along = smoothNoise(local * 40.0 + fi, salt + 13u);
        col = mix(col, vec3(0.93, 0.9, 0.82), (1.0 - smoothstep(0.35, 1.2, d)) * strength * smoothstep(0.25, 0.6, along));
    }
    // a fold across the print: a pale crack with fine crazing, one side a touch darker where the paper bent
    if (pc.seed > 0.3) {
        const float fa = 0.35 + seedHash(vec2(3.0, 3.0), 12.0) * 0.3;
        const vec2 fn = normalize(vec2(1.0, (seedHash(vec2(4.0, 4.0), 12.0) - 0.5) * 0.5));
        const float side = dot(local - extent * vec2(fa, 0.5), fn) / px;
        const float crack = abs(side + (fbm(local * vec2(3.0, 40.0), salt + 17u) - 0.5) * 3.0);
        col *= 1.0 - smoothstep(0.0, 18.0, side) * smoothstep(40.0, 18.0, side) * 0.05;
        const float broken = smoothstep(0.45, 0.65, fbm(local * 50.0, salt + 19u));
        col = mix(col, vec3(0.94, 0.9, 0.8), (1.0 - smoothstep(0.4, 1.6, crack)) * (0.4 + broken * 0.5));
    }
    // worn corners: the emulsion rubbed off down to the paper's fibres in small nicks, only at the very corners and
    // here and there along the edge (a print, not a frame)
    const vec2 toEdge = min(local, extent - local);
    const float corner = max(0.0, 1.0 - length(toEdge) / 0.06);
    const float along = 1.0 - smoothstep(0.0, 0.012, min(toEdge.x, toEdge.y));
    const float rub = fbm(local * 30.0, salt + 21u) * 0.8 + corner * 0.55 + along * 0.3 * smoothNoise(local * 8.0, salt + 25u);
    const float worn = smoothstep(0.86, 0.94, rub);
    col = mix(col, vec3(0.92, 0.88, 0.78) * (0.95 + hashU(floor(fullPx * 0.5), salt + 23u) * 0.06), worn);
    return clamp(col, 0.0, 1.0);
}

// ---- the watercolour ----

// A watercolour of the scene: flat transparent washes (each area's colour kept, its texture painted out, its edges
// loose), pigment pooled dark where a wash dried, settled in the paper's grain, uneven where it was wet, backruns where
// water crept into a drying wash, paper left white in the brightest lights, the pencil drawing showing underneath.
vec3 kuwahara(vec2 at, float radius, float turn, int taps) {
    vec3 sum = vec3(0.0);
    float wsum = 0.0;
    const vec3 middle = colourAt(at);
    for (int s = 0; s < 8; s++) {
        vec3 mean = middle;
        vec3 sq = middle * middle;
        for (int k = 0; k < 6; k++) {
            if (k >= taps) break;
            const float ang = (float(s) + (float(k % 2) * 0.5 + 0.25) + turn) * 0.7853982;
            const float r = radius * (0.25 + float(k / 2) * (taps > 4 ? 0.25 : 0.5));
            const vec3 v = colourAt(at + vec2(cos(ang), sin(ang)) * r);
            mean += v;
            sq += v * v;
        }
        mean /= float(taps + 1);
        const vec3 variance = max(sq / float(taps + 1) - mean * mean, vec3(0.0));
        const float w = 1.0 / (1.0 + pow((variance.r + variance.g + variance.b) * 250.0, 2.0));
        sum += mean * w;
        wsum += w;
    }
    return sum / max(wsum, 1e-5);
}

vec3 watercolour() {
    const float minSide = min(frameHi.x - frameLo.x, frameHi.y - frameLo.y);
    const vec2 local = (fullPx - frameLo) / minSide;
    // the brush does not quite follow the drawing: the washes wander off the shapes' edges
    const vec2 wob = (vec2(fbm(local * 5.0, 51u), fbm(local * 5.0 + 9.0, 52u)) - 0.5) * minSide * 0.014;
    const vec2 here = fullPx + wob;
    // the washes: broad and calm, a second smaller pass keeping the shapes that matter (faces, hands)
    const float turn = smoothNoise(local * 40.0, 58u);
    vec3 wash = kuwahara(here, minSide * 0.016, turn, 6);
    const vec3 fine = kuwahara(here, minSide * 0.006, turn, 4);
    wash = mix(wash, fine, 0.35);
    // colour runs further than light: the hue of the wash is mixed over a wider area, as wet paint mingles
    vec3 wide = vec3(0.0);
    for (int i = 0; i < 6; i++) {
        const float ang = float(i) * 1.0471976 + turn * 3.0;
        wide += colourAt(here + vec2(cos(ang), sin(ang)) * minSide * 0.03);
    }
    wide /= 6.0;
    const float l = luma(wash);
    wash = clamp(vec3(l) + mix(wash - vec3(l), wide - vec3(luma(wide)), 0.35), 0.0, 1.0);
    // the edges of shapes, for the pencil and for the pigment pooling where a wash dried
    const float e = minSide * 0.002;
    const float gx = lumAt(here + vec2(e, 0.0)) - lumAt(here - vec2(e, 0.0));
    const float gy = lumAt(here + vec2(0.0, e)) - lumAt(here - vec2(0.0, e));
    const float edge = clamp(length(vec2(gx, gy)) * 3.0, 0.0, 1.0);
    // paint is transparent over white paper: the colour as pigment, laid lighter than the scene
    vec3 density = -log(clamp(wash, 0.03, 1.0));
    density *= 0.56;
    // the wash: uneven where it pooled, paler where it was lifted, with soft backruns (a pale bloom with a darker,
    // ragged rim) in the larger washes
    const float uneven = fbm(local * 3.0, 53u);
    density *= 0.75 + uneven * 0.5;
    const float runs = fbm(local * 4.0 + 3.0, 54u) + (fbm(local * 30.0, 59u) - 0.5) * 0.08;
    const float bloom = smoothstep(0.6, 0.64, runs);
    const float rim = smoothstep(0.585, 0.6, runs) * (1.0 - smoothstep(0.6, 0.625, runs));
    const float calm = 1.0 - smoothstep(0.05, 0.25, edge);
    density *= 1.0 - bloom * 0.3 * calm + rim * 0.45 * calm;
    density *= 1.0 + smoothstep(0.08, 0.5, edge) * 0.55;
    // pigment settled in the grain of cold-pressed paper, most in the deeper washes
    const float grain = fbm(fullPx / (minSide * 0.004), 55u);
    const float deep = clamp(dot(density, vec3(0.333)), 0.0, 1.0);
    density *= 0.84 + grain * (0.16 + deep * 0.4);
    // the brightest lights left as bare paper, their edges broken by the paper's tooth
    const float bare = smoothstep(0.76, 0.86, l + (grain - 0.5) * 0.15 + (uneven - 0.5) * 0.08);
    density *= 1.0 - bare;
    const vec3 paint = exp(-density);
    // the paper: warm white, its tooth lit from the upper left
    const float s = minSide * 0.0025;
    const float tooth = fbm(fullPx / s, 56u);
    const float toothLit = fbm((fullPx + vec2(-1.2, -1.2)) / s, 56u);
    const vec3 paper = vec3(0.975, 0.962, 0.93) * (0.985 + (tooth - toothLit) * 0.32 + tooth * 0.015);
    vec3 col = paper * paint;
    // the pencil: thin grey graphite along the strongest shapes, where the drawing was, broken where it skipped
    const vec2 drawn = fullPx - wob * 0.6;
    const float pgx = lumAt(drawn + vec2(e * 0.6, 0.0)) - lumAt(drawn - vec2(e * 0.6, 0.0));
    const float pgy = lumAt(drawn + vec2(0.0, e * 0.6)) - lumAt(drawn - vec2(0.0, e * 0.6));
    const float line = smoothstep(0.18, 0.4, length(vec2(pgx, pgy)) * 2.0) * smoothstep(0.3, 0.6, fbm(local * 50.0, 57u));
    col = mix(col, vec3(0.42, 0.42, 0.45), line * 0.28 * (0.6 + tooth * 0.6));
    return clamp(col, 0.0, 1.0);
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
    } else if (p == 12) { // Tri-X 400: the photojournalist's black and white: deep blacks, bright whites, grit
        float m = dot(c, vec3(0.3, 0.59, 0.11));
        m = clamp((m - 0.06) / 0.88, 0.0, 1.0);
        m = mix(m, m * m * (3.0 - 2.0 * m), 0.7);
        m += (hashStatic(floor(fullPx / max(grid() * 0.75, 1.0))) - 0.5) * 0.06 * (1.0 - abs(m - 0.5) * 1.6);
        return vec3(clamp(m, 0.0, 1.0));
    } else if (p == 13) { // Pan 50: smooth fine-grain black and white with a gentle red filter: dark skies, glowing skin
        float m = dot(c, vec3(0.42, 0.5, 0.08));
        m = mix(m, m * m * (3.0 - 2.0 * m), 0.25);
        return vec3(clamp(m * 1.02, 0.0, 1.0)) * vec3(1.0, 0.995, 0.985);
    } else if (p == 14) { // Instant: the instant print: soft, faded blacks, warm highlights, cyan shadows
        c = sat(c, 0.85);
        c = splitTone(c, vec3(0.25, 0.55, 0.6), vec3(1.0, 0.88, 0.7), 0.16);
        c = range3(sCurve(c, 0.1), vec3(0.1, 0.09, 0.12), vec3(0.97, 0.94, 0.86));
        const float edge = length((fullUv - 0.5) * vec2(1.0, 1.0));
        return c * (1.0 - smoothstep(0.45, 0.8, edge) * 0.25);
    } else if (p == 15) { // Satie
        return satie(c);
    } else if (p == 16) { // Infrared
        return infrared(c);
    } else if (p == 17) { // Pocket Camera
        return pocketCamera();
    } else if (p == 18) { // Console 64
        return console64();
    } else if (p == 19) { // Aged Print
        return agedPrint(c);
    } else if (p == 20) { // Watercolour
        return watercolour();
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

    // the lens: fisheye, zoom blur, diffusion and chromatic aberration (the film looks' own gathers see through the
    // fisheye too)
    frameLo = lo;
    frameHi = hi;
    tileUv = clamp(lensUv(fullUv) * g - vec2(pc.tile.y, pc.tile.z), 0.0, 1.0);
    vec3 c = lensColour();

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
