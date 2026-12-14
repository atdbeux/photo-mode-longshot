#version 450
// Photo Mode: depth of field. A screen effect at beforeUpscale with the scene's depth (gfx.effect, inputs ["depth"]).
// A thin-lens circle of confusion from the focal length, the f-number and the focus distance, gathered over a golden
// spiral. Auto focus reads the depth under the focus point, so it works with the world held still: the middle of the
// picture, or wherever the subject's eyes are (Focus on Eyes).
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

void main() {
    const vec2 size = vec2(textureSize(scene, 0));
    const vec2 uv = gl_FragCoord.xy / size;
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
    const float centre = distanceAt(uv);
    const float coc = cocAt(centre, s);
    const vec4 here = textureLod(scene, uv, 0.0);
    if (coc * size.y < 0.5) {
        colour = here;
        return;
    }
    const float aspect = size.y / size.x;
    vec3 sum = here.rgb;
    float weight = 1.0;
    const float golden = 2.39996323;
    for (int i = 1; i < 64; i++) {
        const float r = sqrt(float(i) / 63.0);
        const float a = float(i) * golden;
        const vec2 offs = vec2(cos(a) * aspect, sin(a)) * r * coc;
        const vec2 suv = uv + offs;
        const float sd = distanceAt(suv);
        const float scoc = cocAt(sd, s);
        // a sample in front spreads over this pixel by its own blur; one behind only by ours
        const float reach = sd < centre ? scoc : min(scoc, coc);
        const float w = smoothstep(r * coc - 0.002, r * coc + 0.002, reach + 0.0015);
        sum += textureLod(scene, suv, 0.0).rgb * w;
        weight += w;
    }
    colour = vec4(sum / weight, here.a);
}
