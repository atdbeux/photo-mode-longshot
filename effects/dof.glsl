#version 450
// Photo Mode: what the scene's depth gives, a screen effect at beforeUpscale (gfx.effect, inputs ["depth"]): fog, and
// depth of field. A thin-lens circle of confusion from the focal length, the f-number and the focus distance, gathered
// over a golden spiral (round bokeh), a squeezed one (anamorphic) or the Triforce. Auto focus reads the depth under
// the focus point, the middle of the picture, so it works with the world held still.
layout(set = 0, binding = 0) uniform sampler2D scene;
layout(set = 0, binding = 1) uniform sampler2D depth;
layout(location = 0) out vec4 colour;
layout(push_constant) uniform Params {
    vec4 depthModel;   // the renderer's: distance = y / (d - x); zw the share of the depth image the scene fills
    float focus;       // metres (manual)
    float autoFocus;   // 1: focus on what is in the middle
    float focalMM;     // focal length, mm (35 mm frame)
    float fstop;       // f-number
    float maxCoc;      // largest blur radius, a share of the picture's height
    float tileGrid;    // a high-resolution photo's tiles across (1: the whole screen)
    float tileCol;     // this tile's column
    float tileRow;     // this tile's row (0 top)
    float blur;        // 1: depth of field on
    float bokeh;       // the bokeh's shape: 0 round, 1 Triforce, 2 anamorphic
    float fog;         // 0 to 1
} pc;

// The distance along the view, metres. The far plane (the sky) and anything past it give a distance that is not
// positive: that is infinitely far, as the template's linearDepth has it, never near.
const float FAR = 100000.0;
float distanceAt(vec2 uv) {
    const float d = textureLod(depth, clamp(uv, vec2(0.0), vec2(1.0)) * pc.depthModel.zw, 0.0).r;
    const float den = d - pc.depthModel.x;
    if (abs(den) < 1e-9) return FAR;
    const float v = pc.depthModel.y / den;
    return (v > 0.0) ? clamp(v, 0.05, FAR) : FAR;
}

// Blur radius as a share of the picture's height, for a point at `dist` metres with focus at `s` metres.
float cocAt(float dist, float s) {
    const float f = pc.focalMM;
    const float sMM = max(s * 1000.0, f + 1.0);
    const float blurMM = (f * f) / (pc.fstop * (sMM - f)) * abs(dist - s) / dist;
    // a tile shows a share of the photo magnified: its blur is as many times larger
    const float g = max(pc.tileGrid, 1.0);
    // (four times a 35 mm frame's blur: what console photo modes show, a real lens's being a pixel or two at 1080p)
    return min(blurMM / 24.0 * 0.5 * 4.0, pc.maxCoc) * g;
}

// ---- fog ----

vec3 fogColour = vec3(0.0);
float fogDensity = 0.0;

// The fog takes the sky's colour where the sky shows (or the scene's own light, paled, where it does not), as mist
// lit by the same day does.
void prepareFog() {
    fogDensity = pc.fog * pc.fog * 0.09;
    if (pc.fog < 0.001) return;
    vec3 sky = vec3(0.0);
    vec3 all = vec3(0.0);
    float skies = 0.0;
    for (int y = 0; y < 3; y++) {
        for (int x = 0; x < 5; x++) {
            const vec2 p = vec2((float(x) + 0.5) / 5.0, (float(y) + 0.5) / 6.0);
            const vec3 c = textureLod(scene, p, 0.0).rgb;
            all += c;
            if (distanceAt(p) >= FAR) { sky += c; skies += 1.0; }
        }
    }
    const vec3 lit = all / 15.0;
    const vec3 base = skies > 0.5 ? sky / skies : lit;
    const float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
    // pale and soft: most of its colour is the light's, a little the sky's
    fogColour = clamp(mix(vec3(l), base, 0.45) * 1.1 + 0.08, 0.0, 1.0);
}

vec3 fogged(vec3 c, float dist) {
    if (fogDensity <= 0.0) return c;
    // (the sky is far, not infinitely so: it is veiled, never wiped out entirely)
    const float f = 1.0 - exp(-fogDensity * min(dist, 60.0));
    return mix(c, fogColour, f * (dist >= FAR ? 0.92 : 1.0));
}

// ---- bokeh shapes, as points of the unit shape (screen y down) ----

const vec2 TA = vec2(0.0, -1.0);
const vec2 TB = vec2(-0.8660254, 0.5);
const vec2 TC = vec2(0.8660254, 0.5);

// The Triforce (circumradius 1, screen y down): the great triangle with the middle one (upside down) taken out. Its
// distance by the triangles' edge lines: exact inside, near enough outside for a soft edge.
float sdTriforce(vec2 p) {
    const float big = max(p.y, max(0.8660254 * p.x - 0.5 * p.y, -0.8660254 * p.x - 0.5 * p.y)) - 0.5;
    const float hole = max(-p.y, max(0.8660254 * p.x + 0.5 * p.y, -0.8660254 * p.x + 0.5 * p.y)) - 0.25;
    return max(big, -hole);
}

// The i-th of 63 points spread evenly over the Triforce, 21 in each of its three triangles, shifted by this pixel's
// own `n` a little (so the shape fills in as a fine grain, not a pattern of dots, and neighbouring pixels still read
// neighbouring texels).
vec2 triforcePoint(int i, float n) {
    const vec2 ab = (TA + TB) * 0.5, ac = (TA + TC) * 0.5, bc = (TB + TC) * 0.5;
    const int part = i % 3;
    const float j = float(i / 3);
    const float u = fract(j * 0.618034 + float(part) * 0.31 + (n - 0.5) * 0.06);
    const float v = sqrt((j + 0.25 + fract(n * 7.31) * 0.5) / 21.0);
    vec2 a = TA, b = ab, c = ac;
    if (part == 1) { a = TB; b = bc; c = ab; }
    else if (part == 2) { a = TC; b = ac; c = bc; }
    return (1.0 - v) * a + v * ((1.0 - u) * b + u * c);
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
    const vec2 size = vec2(textureSize(scene, 0));
    const vec2 uv = gl_FragCoord.xy / size;
    prepareFog();
    const float centre = distanceAt(uv);
    const vec4 here = textureLod(scene, uv, 0.0);
    const vec3 hereFogged = fogged(here.rgb, centre);
    if (pc.blur < 0.5) {
        colour = vec4(hereFogged, here.a);
        return;
    }
    float s = pc.focus;
    // the focus point, the middle of the whole photo, as this picture sees it (a tile of a high-resolution photo sees
    // it magnified, and maybe off its own edge: one focus for all the tiles)
    const float g = max(pc.tileGrid, 1.0);
    const vec2 point = vec2(0.5 * g - pc.tileCol, 0.5 * g - pc.tileRow);
    if (pc.autoFocus > 0.5 && pc.tileGrid > 1.5) {
        s = distanceAt(clamp(point, vec2(0.5) / size, vec2(1.0) - vec2(0.5) / size));
    } else if (pc.autoFocus > 0.5) {
        // the focus point's ring on screen: the nearest thing under it is what is sharp (the subject, not the sky
        // showing past its edge)
        s = FAR;
        for (int i = 0; i < 5; i++) {
            const vec2 o = vec2(i == 1 ? 0.004 : (i == 2 ? -0.004 : 0.0), i == 3 ? 0.006 : (i == 4 ? -0.006 : 0.0));
            s = min(s, distanceAt(point + o));
        }
    }
    const float coc = cocAt(centre, s);
    if (coc * size.y < 0.5) {
        colour = vec4(hereFogged, here.a);
        return;
    }
    const float aspect = size.y / size.x;
    const int shape = int(pc.bokeh + 0.5);
    // a shaped bokeh shows in the lights: they are given more weight, as a real lens's bright points outshine the rest
    // (the Triforce's middle is its hole: a point of light leaves its own place dark)
    float weight = shape == 0 ? 1.0 : (shape == 1 ? 0.02 : 1.0 + 6.0 * smoothstep(0.65, 1.0, luma(here.rgb)));
    vec3 sum = hereFogged * weight;
    const float golden = 2.39996323;
    // (a shaped bokeh's samples are each pixel's own, shifted a little)
    const float n = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
    for (int i = 1; i < 64; i++) {
        vec2 unit; // the sample's place in the unit shape
        float r;   // how far out in the shape it is (round and anamorphic)
        if (shape == 1) {
            // gathering, the shape is turned over: a point light above spreads its Triforce down over us
            unit = -triforcePoint(i - 1, n);
        } else if (shape == 2) {
            r = sqrt((float(i) - 1.0 + n) / 63.0);
            const float a = float(i) * golden + (n - 0.5) * 0.25;
            unit = vec2(cos(a), sin(a)) * r * vec2(0.55, 1.0);
        } else {
            r = sqrt(float(i) / 63.0);
            const float a = float(i) * golden;
            unit = vec2(cos(a), sin(a)) * r;
        }
        const vec2 offs = vec2(unit.x * aspect, unit.y) * coc;
        const vec2 suv = uv + offs;
        const float sd = distanceAt(suv);
        const float scoc = cocAt(sd, s);
        // a sample in front spreads over this pixel by its own blur; one behind only by ours
        const float reach = sd < centre ? scoc : min(scoc, coc);
        float w;
        if (shape == 1) {
            w = 1.0 - smoothstep(-0.06, 0.06, sdTriforce(-unit * coc / max(reach, 1e-5)));
        } else {
            w = smoothstep(r * coc - 0.002, r * coc + 0.002, reach + 0.0015);
        }
        const vec3 sc = textureLod(scene, suv, 0.0).rgb;
        if (shape != 0) w *= 1.0 + 6.0 * smoothstep(0.65, 1.0, luma(sc));
        sum += fogged(sc, sd) * w;
        weight += w;
    }
    colour = vec4(sum / weight, here.a);
}
