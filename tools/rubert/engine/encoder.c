// Frozen RuBERT-tiny2, batch size 1. No padding, token type 0, CLS pooling.
#include <wasm_simd128.h>

enum { D = 312, F = 600, HEAD = 26, N = 128, V = 83828, L = 3 };
typedef struct { float gain[D], bias[D]; } Norm;
#define LINEAR(in, out) struct { float scale[out]; signed char q[(out)*(in)]; float bias[out]; }
typedef struct {
    LINEAR(D, D) query, key, value, attention;
    LINEAR(D, F) up;
    LINEAR(F, D) down;
    Norm att_norm, out_norm;
} Layer;
typedef struct {
    unsigned magic;
    float scale[V];
    signed char words[V][D];
    float pos[N][D], segment[D];
    Norm norm;
    Layer layer[L];
} Packed;
typedef struct {
    float query[D*D], key[D*D], value[D*D], attention[D*D], up[D*F], down[F*D];
} Dense;

static struct {
    // All inference state is before 'model'. The linker also places the
    // stack here, so one contiguous fill in JS clears both, even on traps.
    unsigned ids[N];
    float x[N*D], q[N*D], k[N*D], v[N*D], ctx[N*D], tmp[N*D], hidden[N*F];
    Packed model;
    Dense dense[L];
} state;

unsigned input(void) { return (unsigned)state.ids; }
unsigned output(void) { return (unsigned)state.x; }
unsigned weights(void) { return (unsigned)&state.model; }
unsigned size(void) { return sizeof(Packed); }

// Prepack 12 output channels together so each SIMD dot-product step
// reads just three consecutive vectors and reuses them for four tokens.
static void unpack(float *w, const signed char *q, const float *scale, int in, int out) {
    for (int j = 0; j < out; j += 12)
        for (int k = 0; k < in; ++k)
            for (int b = j; b < j + 12; ++b)
                *w++ = scale[b] * q[b*in+k];
}
int init(void) {
    if (state.model.magic != 0x32544252) return 0;
    for (int i = 0; i < L; ++i) {
        Layer *p = &state.model.layer[i];
        Dense *w = &state.dense[i];
#define UNPACK(field, in, out) unpack(w->field, p->field.q, p->field.scale, in, out)
        UNPACK(query, D, D);
        UNPACK(key, D, D);
        UNPACK(value, D, D);
        UNPACK(attention, D, D);
        UNPACK(up, D, F);
        UNPACK(down, F, D);
#undef UNPACK
    }
    return 1;
}

typedef float Vec __attribute__((vector_size(16)));
static inline Vec load(const float *p) { return (Vec)wasm_v128_load(p); }
static inline void store(float *p, Vec v) { wasm_v128_store(p, (v128_t)v); }

static void linear(int n, int in, int out, const float *x, const float *w,
                   const float *bias, float *y) {
    for (int j = 0; j < out; j += 12, w += in*12) {
        Vec b0 = load(bias+j), b1 = load(bias+j+4), b2 = load(bias+j+8);
        // Input/output arrays hold N tokens, including up to three
        // unused rows here. Only valid rows enter attention and norms.
        for (int r = 0; r < n; r += 4) {
            Vec a[4][3] = {{b0,b1,b2},{b0,b1,b2},{b0,b1,b2},{b0,b1,b2}};
            for (int k = 0; k < in; ++k) {
                Vec u = load(w+12*k), v = load(w+12*k+4), z = load(w+12*k+8);
#pragma clang loop unroll(full)
                for (int h = 0; h < 4; ++h) {
                    float t = x[(r+h)*in+k];
                    a[h][0] += t*u;
                    a[h][1] += t*v;
                    a[h][2] += t*z;
                }
            }
#pragma clang loop unroll(full)
            for (int h = 0; h < 4; ++h) {
                float *dst = y+(r+h)*out+j;
                store(dst, a[h][0]);
                store(dst+4, a[h][1]);
                store(dst+8, a[h][2]);
            }
        }
    }
}

static void normalize(float *x, const Norm *norm) {
    float mean = 0, var = 0;
    for (int j = 0; j < D; ++j) mean += x[j];
    mean /= D;
    for (int j = 0; j < D; ++j) {
        x[j] -= mean;
        var += x[j] * x[j];
    }
    float inv = 1.f / __builtin_sqrtf(var/D + 1e-12f);
    for (int j = 0; j < D; ++j)
        x[j] = x[j] * inv * norm->gain[j] + norm->bias[j];
}

__attribute__((import_module("math"), import_name("exp")))
extern float exponential(float x);

// Normal CDF via Abramowitz & Stegun 26.2.17.
static float gelu(float x) {
    float t = 1.f/(1.f + 0.2316419f * __builtin_fabsf(x));
    float tail = t * (0.31938153f + t * (-0.356563782f + t * (1.781477937f
        + t * (-1.821255978f + t * 1.330274429f))))
        * 0.39894228f * exponential(-0.5f*x*x);
    return x * (x < 0 ? tail : 1.f - tail);
}

static void attention(int n, int rows) {
    for (int r = 0; r < rows; ++r) {
        for (int h = 0; h < D; h += HEAD) {
            float scores[N], max = -__builtin_inff(), sum = 0;
            const float *q = state.q + r*D+h;
            for (int i = 0; i < n; ++i) {
                const float *k = state.k + i*D+h;
                float dot = 0;
                for (int j = 0; j < HEAD; ++j) dot += q[j] * k[j];
                scores[i] = dot / __builtin_sqrtf(HEAD);
                if (scores[i] > max) max = scores[i];
            }
            for (int i = 0; i < n; ++i) {
                scores[i] = exponential(scores[i]-max);
                sum += scores[i];
            }
            float *dst = state.ctx + r*D+h;
            for (int j = 0; j < HEAD; ++j) dst[j] = 0;
            for (int i = 0; i < n; ++i) {
                const float *v = state.v + i*D+h;
                float a = scores[i] / sum;
                for (int j = 0; j < HEAD; ++j) dst[j] += a * v[j];
            }
        }
    }
}

static void residual(int rows, const Norm *norm) {
    for (int i = 0; i < rows*D; ++i) state.x[i] += state.tmp[i];
    for (int i = 0; i < rows; ++i) normalize(state.x + i*D, norm);
}

void run(int n) {
    const Packed *p = &state.model;
    float *x = state.x;
    for (int i = 0; i < n; ++i) {
        unsigned id = state.ids[i];
        for (int j = 0; j < D; ++j)
            x[i*D+j] = p->words[id][j] * p->scale[id] + p->segment[j] + p->pos[i][j];
        normalize(x + i*D, &p->norm);
    }
    for (int i = 0; i < L; ++i) {
        const Layer *l = &p->layer[i];
        const Dense *w = &state.dense[i];
        // Last layer needs a single query (CLS) and all keys and values.
        int rows = i == L-1 ? 1 : n;
        linear(rows, D, D, x, w->query, l->query.bias, state.q);
        linear(n, D, D, x, w->key, l->key.bias, state.k);
        linear(n, D, D, x, w->value, l->value.bias, state.v);
        attention(n, rows);
        linear(rows, D, D, state.ctx, w->attention, l->attention.bias, state.tmp);
        residual(rows, &l->att_norm);
        linear(rows, D, F, x, w->up, l->up.bias, state.hidden);
        for (int j = 0; j < rows*F; ++j) state.hidden[j] = gelu(state.hidden[j]);
        linear(rows, F, D, state.hidden, w->down, l->down.bias, state.tmp);
        residual(rows, &l->out_norm);
    }
    float ss = 0;
    for (int j = 0; j < D; ++j) ss += x[j]*x[j];
    float inv = 1.f / __builtin_sqrtf(ss);
    for (int j = 0; j < D; ++j) x[j] *= inv;
}
