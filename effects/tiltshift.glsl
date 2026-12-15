#version 450
// Photo Mode: tilt-shift. A screen effect at beforeUpscale. A tilted lens keeps sharp only a band across the picture
// and blurs more and more above and below it, so a real place looks like a model of itself (the miniature look).
// The blur is gathered over a golden spiral, as the depth of field's.
layout(set = 0, binding = 0) uniform sampler2D scene;
layout(location = 0) out vec4 colour;
layout(push_constant) uniform Params {
    float centre;      // where the sharp band is, 0 the photo's top to 1 its bottom
    float band;        // the sharp band's height, a share of the photo's
    float strength;    // 0 to 1: the most blur, at the photo's top and bottom edges
    float tileGrid;    // a high-resolution photo's tiles across (1: the whole screen)
    float tileCol;     // this tile's column
    float tileRow;     // this tile's row (0 top)
} pc;

const float MAX_BLUR = 0.018; // the largest blur radius, a share of the photo's height

// How blurred a point of the whole photo is (its y, 0 top), a share of the photo's height.
float blurAt(float y) {
    const float half_ = pc.band * 0.5;
    const float off = abs(y - pc.centre) - half_;
    if (off <= 0.0) return 0.0;
    // the blur grows from the band's edge to the farther of the photo's edges
    const float reach = max(pc.centre, 1.0 - pc.centre) - half_;
    const float t = clamp(off / max(reach, 0.05), 0.0, 1.0);
    return MAX_BLUR * pc.strength * t * t * (3.0 - 2.0 * t) * 1.2;
}

void main() {
    const vec2 size = vec2(textureSize(scene, 0));
    const vec2 uv = gl_FragCoord.xy / size;
    const float g = max(pc.tileGrid, 1.0);
    // where this pixel is in the whole photo (a tile shows a share of it magnified)
    const float fullY = (uv.y + pc.tileRow) / g;
    // a tile's picture is magnified: its blur is as many times larger in its own pixels
    const float coc = blurAt(fullY) * g;
    const vec4 here = textureLod(scene, uv, 0.0);
    if (coc * size.y < 0.5) {
        colour = here;
        return;
    }
    const float aspect = size.y / size.x;
    vec3 sum = here.rgb;
    float weight = 1.0;
    const float golden = 2.39996323;
    for (int i = 1; i < 48; i++) {
        const float r = sqrt(float(i) / 47.0);
        const float a = float(i) * golden;
        const vec2 suv = clamp(uv + vec2(cos(a) * aspect, sin(a)) * r * coc, vec2(0.0), vec2(1.0));
        // a sample from inside the sharp band does not bleed into the blur (no halo round what is in focus)
        const float sy = (suv.y + pc.tileRow) / g;
        const float w = smoothstep(0.0, 0.25, blurAt(sy) / max(blurAt(fullY), 1e-5));
        sum += textureLod(scene, suv, 0.0).rgb * w;
        weight += w;
    }
    colour = vec4(sum / weight, here.a);
}
