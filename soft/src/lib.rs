//! The software renderer: shaders.js on the CPU. Same equations and constants, one function per
//! shader. What differs is the bookkeeping: rows remember which span of cells was ever wet, dry
//! cells are skipped, and only changed pixels are drawn again.
mod v;
use v::*;

const WET: f32 = 0.004;
/// How hard water pulls away from alcohol: the film, and what swims at its surface.
/// ... and the most that soap may pull, or its pattern turns into a checkerboard.
const SOAP: f32 = 0.04;
const PART: f32 = 0.05;
const PULL: f32 = 0.25;

/// What a liquid does, names as in KNOBS of sim.js.
#[repr(C)]
#[derive(Clone, Copy)]
struct Liquid {
    g: f32, relief: f32, sigma: f32, mu: f32, visc: f32, mar_b: f32, pin: f32, ragged: f32, damp: f32, finger: f32,
    mar: f32, diff: f32, cap_d: f32, absorb: f32, evap: f32, evap_edge: f32, evap_s: f32, settle: f32, lift: f32,
    b_decay: f32, tilt: f32, shy: f32, crest: f32, dissolve: f32, scrub: f32, wick: f32, grit: f32, spare: f32,
}
/// Filled in by cpu.js before a call.
#[repr(C)]
#[derive(Clone, Copy)]
struct Params {
    wet: Liquid, spirit: Liquid,
    slope_x: f32, slope_y: f32, k: f32, seed: f32, dry: f32,
    medium: f32, tool: f32, water: f32, load: f32, surf: f32, count: f32, ground: f32,
    ink_k: [f32; 4], ink_s: [f32; 4], seg: [[f32; 4]; 16], sr: [[f32; 4]; 16],
}

struct Sim {
    w: usize, h: usize, vw: usize, vh: usize, view: f32,
    a: Vec<F4>, p0: Vec<F4>, p1: Vec<F4>, v: Vec<F4>,
    a2: Vec<F4>, p02: Vec<F4>, p12: Vec<F4>, v2: Vec<F4>,
    d0: Vec<F4>, d1: Vec<F4>, c0: Vec<F4>, c1: Vec<F4>, base: Vec<F4>, sheet: Vec<F4>, inv: Vec<f32>,
    /// reflectance and film height, transmittance and wetness, height of everything: what draw() looks at
    r: Vec<F4>, t: Vec<F4>, top: Vec<f32>,
    edge: Vec<f32>, edge2: Vec<f32>, ew: usize, eh: usize,
    fine: Vec<f32>, img: Vec<u32>, lut: Vec<f32>, paper: i32,
    /// wet span per row, and what changed since the last draw
    span: Vec<(i32, i32)>, dirty: Vec<(i32, i32)>,
    /// what the last interlaced draw left for the other rows
    left: Vec<(i32, i32)>, odd: usize,
    /// what the fluid lies on, as water and as alcohol feel it: paper, and wax with its grooves
    bed: Vec<[f32; 2]>,
    f0: Vec<[F4; 3]>,
}

static mut SIM: Option<Sim> = None;
static mut PARAMS: Params = unsafe { core::mem::zeroed() };
#[allow(static_mut_refs)]
fn sim() -> &'static mut Sim { unsafe { SIM.as_mut().unwrap_unchecked() } }
#[allow(static_mut_refs)]
fn par() -> &'static Params { unsafe { &PARAMS } }

/// Water and alcohol in one film: `al` is the share of alcohol.
#[inline(always)]
fn blend(p: &Params, al: f32) -> Liquid {
    let mut o = p.wet;
    let (a, b, c) = ((&raw const p.wet).cast::<f32>(), (&raw const p.spirit).cast::<f32>(), (&raw mut o).cast::<f32>());
    unsafe {
        for i in 0..7 { c.add(i * 4).cast::<F4>().write_unaligned(a.add(i * 4).cast::<F4>().read_unaligned() * (1. - al) + b.add(i * 4).cast::<F4>().read_unaligned() * al); }
    }
    o
}
macro_rules! liquid { ($p:expr, $al:expr, $own:ident) => { { let al = $al; if al < 0.001 { &$p.wet } else if al > 0.999 { &$p.spirit } else { $own = blend($p, al); &$own } } } }

#[no_mangle]
pub extern "C" fn params() -> *mut f32 { (&raw mut PARAMS).cast() }

fn rot(x: f32, y: f32) -> (f32, f32) { (0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y) }
/// Height of the sheet at a place in css pixels.
fn height(px: f32, py: f32, kind: i32) -> f32 {
    if kind != 0 { return 0.5 + 0.06 * (noise(px / 2., py / 2.) - 0.5); }
    let (bx, by) = (px + 3. * noise(px / 9., py / 9.), py + 3. * noise(px / 9. + 40., py / 9. + 40.));
    let (rx, ry) = rot(bx, by);
    let (sx, sy) = rot(rx, ry);
    smooth(0.24, 0.76, 0.42 * noise(rx / 5.6, ry / 5.6) + 0.28 * noise(sx / 3.1 + 7., sy / 3.1 + 7.)
        + 0.18 * noise(bx / 13., by / 13.) + 0.12 * noise(px / 1.5, py / 1.5))
}
fn sheet_at(px: f32, py: f32, kind: i32) -> F4 {
    let (rx, ry) = rot(px, py);
    let (tx, ty) = rot(rx, ry);
    let (tx, ty) = rot(tx, ty);
    let line = 0.45 * noise(px / 31., py / 31.) + 0.4 * noise(rx / 12. + 3., ry / 12. + 3.) + 0.15 * noise(px / 5. + 9., py / 5. + 9.);
    let fib = 0.5 * noise(rx * 0.35, ry * 0.06) + 0.5 * noise(tx * 0.05 + 5., ty * 0.3 + 5.);
    F4::new(height(px, py, kind), smooth(0.25, 0.75, line), smooth(0.2, 0.8, fib), noise(px / 60., py / 60.))
}

/// A grid of w by h cells drawn into vw by vh pixels, `view` cells per pixel.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn alloc(w: usize, h: usize, vw: usize, vh: usize, view: f32) {
    let n = w * h;
    let z = || vec![F4::ZERO; n];
    let (ew, eh) = (w.div_ceil(4), h.div_ceil(4));
    let lut = (0..4096).map(|i| { let c = (i as f32 / 4095.).powi(2); 255. * if c < 0.0031308 { 12.92 * c } else { 1.055 * c.powf(1. / 2.4) - 0.055 } }).collect();
    unsafe {
        SIM = None;
        SIM = Some(Sim {
            w, h, vw, vh, view, a: z(), p0: z(), p1: z(), v: z(), a2: z(), p02: z(), p12: z(), v2: z(), d0: z(), d1: z(), c0: z(), c1: z(), base: z(), sheet: z(),
            inv: vec![0.; n], r: z(), t: z(), top: vec![0.; n], edge: vec![0.; ew * eh], edge2: vec![0.; ew * eh], ew, eh,
            fine: vec![0.; vw * vh], img: vec![0; vw * vh], lut, paper: 0, span: vec![(i32::MAX, 0); h], dirty: vec![(0, w as i32); h], left: vec![(i32::MAX, 0); h], odd: 0, f0: vec![[F4::ZERO; 3]; w], bed: vec![[0.; 2]; n],
        });
    }
}
#[no_mangle]
pub extern "C" fn set_view(vw: usize, vh: usize, view: f32) {
    let s = sim();
    (s.vw, s.vh, s.view) = (vw, vh, view);
    (s.fine, s.img) = (vec![], vec![]); // first, so that their room is used again
    s.fine = vec![0.; vw * vh];
    s.img = vec![0; vw * vh];
    touch();
}
#[no_mangle]
pub extern "C" fn paper(kind: i32, scale: f32, dpr: f32) {
    let s = sim();
    s.paper = kind;
    for y in 0..s.h { for x in 0..s.w { s.sheet[y * s.w + x] = sheet_at((x as f32 + 0.5) / scale, (y as f32 + 0.5) / scale, kind); } }
    for y in 0..s.vh { for x in 0..s.vw { s.fine[y * s.vw + x] = height((x as f32 + 0.5) / dpr, (y as f32 + 0.5) / dpr, kind); } }
    touch();
}
/// Masked with tape: a wall, and nothing under it changes.
#[inline(always)]
fn taped(sheet: F4) -> bool { sheet.w() < -0.5 }
/// Address of a layer, for snapshots and the mask: A, P0, P1, D0, D1, C0, C1, base, sheet
#[no_mangle]
pub extern "C" fn layer(i: i32) -> *mut F4 { let s = sim(); [&mut s.a, &mut s.p0, &mut s.p1, &mut s.d0, &mut s.d1, &mut s.c0, &mut s.c1, &mut s.base, &mut s.sheet][i as usize].as_mut_ptr() }
#[no_mangle]
pub extern "C" fn image() -> *const u32 { sim().img.as_ptr() }
/// Everything may have changed from outside: find the wet spans again, draw it all.
#[no_mangle]
pub extern "C" fn touch() {
    let s = sim();
    let w = s.w;
    for x in [&mut s.a2, &mut s.p02, &mut s.p12, &mut s.v, &mut s.v2] { x.fill(F4::ZERO); }
    for y in 0..s.h {
        let row = y * w..(y + 1) * w;
        let used = |x: &usize| !(s.a[y * w + x].is_zero() && s.p0[y * w + x].is_zero());
        s.span[y] = match (0..w).find(used) { Some(l) => (l as i32, (0..w).rfind(used).unwrap() as i32 + 1), None => (i32::MAX, 0) };
        s.dirty[y] = (0, w as i32);
        for i in row { optics_at(s, i); }
    }
}
#[no_mangle]
pub extern "C" fn clear(r: f32, g: f32, b: f32) {
    let s = sim();
    for x in [&mut s.a, &mut s.p0, &mut s.p1, &mut s.d0, &mut s.d1, &mut s.c0, &mut s.c1] { x.fill(F4::ZERO); }
    s.base.fill(F4::new(r, g, b, 0.));
    touch();
}

/// How waxy the ground is: dried wax is stored as negative relief.
#[inline(always)]
fn wax(base: F4) -> f32 { let r = -base.w(); if r <= 0.02 { 0. } else { smooth(0.02, 0.15, r) } }
/// exp(-3w), near enough: deep paint levels what it covers.
#[inline(always)]
fn level(w: f32) -> f32 { let q = 1. / (1. + w * (0.75 + 0.35 * w)); let q = q * q; q * q }
fn join(a: (i32, i32), b: (i32, i32)) -> (i32, i32) { (a.0.min(b.0), a.1.max(b.1)) }
/// The cells of row y that the fluid can reach within a substep.
fn reach(span: &[(i32, i32)], y: usize, w: usize) -> (usize, usize) {
    let mut s = span[y];
    if y > 0 { s = join(s, span[y - 1]); }
    if y + 1 < span.len() { s = join(s, span[y + 1]); }
    if s.0 >= s.1 { return (0, 0); }
    ((s.0 - 2).max(0) as usize, ((s.1 + 2) as usize).min(w))
}

/// A pull of `k` for every unit of soap, but never more than `most` in all.
#[inline(always)]
fn tame(k: f32, most: f32, soap: f32) -> f32 { if k * soap > most { most / soap } else { k } }
/// MIXED: water and alcohol are both about. Otherwise all of it is `one`, which is much quicker.
fn velocity<const MIXED: bool>(s: &mut Sim, p: &Params, one: &Liquid) {
    let (w, h) = (s.w, s.h);
    let gate = |m: &Liquid, v: f32, force: f32, a: F4, b: F4, ha: F4, hb: F4, ga: F4, gb: F4| {
        if !(v.abs() < 1e6) { return 0.; } // whatever went wrong here ends here
        if fmin(a.x(), b.x()) < WET * 8. {
            let (d, r, hr, gd, gr) = if v > 0. { (a.x(), b, hb, ga, gb) } else { (b.x(), a, ha, gb, ga) };
            let (wx, mut n) = (wax(gr), hr.y());
            if d < WET { return 0.; }
            if r.x() < WET {
                let climb = m.crest * (gr.w().abs() - gd.w().abs()); // up onto a ridge of wax, or down into a groove
                if d + force * 6. - climb < (1. + m.shy * wx) * m.pin * (1. + m.ragged * (n - 0.45)) * (1. - m.damp * r.y()) { return 0.; }
            }
            // pores of the wax and grooves in it suck alcohol in
            let mut wick = 0.;
            if wx > 0. && m.wick > 0. { wick = wx * m.wick * smooth(0.45, 0.8, 1. - hr.x() + 6. * (gd.w().abs() - gr.w().abs())) * smooth(0.01, 0.05, d); n += (1. - n) * fmin(1., wick * 20.); }
            if r.x() < WET * 8. { return (if v > 0. { v + wick } else { v - wick } * (1. - m.finger * (1. - n * n))).clamp(-0.24, 0.24); }
        }
        fmax(-0.24, fmin(0.24, v))
    };
    let kind = core::ptr::eq(one, &p.spirit) as usize;
    let slope = F4::new(p.slope_x, p.slope_y, 0., 0.);
    for y in 0..h {
        let (lo, hi) = reach(&s.span, y, w);
        for x in lo..hi {
            let i = y * w + x;
            // offsets that stay on the sheet
            let (xr, xl, yd, yu) = (if x + 1 < w { 1 } else { 0 }, if x > 0 { 1 } else { 0 }, if y + 1 < h { w } else { 0 }, if y > 0 { w } else { 0 });
            let (c, r, u) = (s.a[i], s.a[i + xr], s.a[i + yd]);
            let (cx, rx, ux) = (c.x(), r.x(), u.x());
            if cx < WET && rx < WET && ux < WET { s.v2[i] = F4::ZERO; continue; }
            let own;
            let al = if MIXED { fmin(1., (c.w() + r.w() + u.w()) / (cx + rx + ux)) } else { 0. };
            let m = if MIXED { liquid!(p, al, own) } else { one };
            let q = |j: usize| s.a[j].x();
            let (l, d) = (q(i - xl), q(i - yu));
            let (rr, uu) = (q(i + if x + 2 < w { 2 } else { xr }), q(i + if y + 2 < h { 2 * w } else { yd }));
            let (ru, rd, ul) = (q(i + xr + yd), q(i + xr - yu), q(i + yd - xl));
            let (hc, hr, hu) = (s.sheet[i], s.sheet[i + xr], s.sheet[i + yd]);
            let (bc, br, bu) = (s.base[i], s.base[i + xr], s.base[i + yd]);
            let bed = |j: usize| { let b = s.bed[j]; if MIXED { b[0] * (1. - al) + b[1] * al } else { b[kind] } };
            let pc = m.g * (cx + bed(i)) - m.sigma * (rx + l + ux + d - 4. * cx);
            let pr = m.g * (rx + bed(i + xr)) - m.sigma * (rr + cx + ru + rd - 4. * rx);
            let pu = m.g * (ux + bed(i + yd)) - m.sigma * (uu + cx + ru + ul - 4. * ux);
            let v = s.v[i];
            let lap = s.v[i + xr] + s.v[i - xl] + s.v[i + yd] + s.v[i - yu] - v * 4.;
            let (mut fx, mut fy) = (v.z(), v.w());
            let mut force = 0.;
            if fx != 0. || fy != 0. { force = (fx * fx + fy * fy).sqrt(); if !(force > 1e-9 && force < 1.) { (fx, fy, force) = (0., 0., 0.); } }
            // alcohol lowers the tension of water: the film is drawn away from where it is strong, in fingers
            let part = if MIXED && c.w() + r.w() + u.w() > 0. && ((cx - c.w()).abs() + (rx - r.w()).abs() + (ux - u.w()).abs() > 1e-4) {
                let share = |a: F4, or: f32| if a.x() > WET { fmin(1., a.w() / a.x()) } else { or };
                let sc = share(c, 0.);
                F4::new((sc - share(r, sc)) * (0.3 + 1.4 * hr.y()), (sc - share(u, sc)) * (0.3 + 1.4 * hu.y()), 0., 0.) * PART
            } else { F4::ZERO };
            // x and y at once, in the first two lanes
            let hf = F4::new(cx + rx, cx + ux, 0., 0.) * 0.5;
            let f = v + lap * m.visc + F4::new(pc - pr, pc - pu, 0., 0.) + slope * m.tilt
                + F4::new((c.z() - r.z()) * tame(m.mar_b, SOAP, c.z() + r.z()), (c.z() - u.z()) * tame(m.mar_b, SOAP, c.z() + u.z()), 0., 0.) / (hf + 0.15) + F4::new(fx, fy, 0., 0.) / (hf + 0.2) + part / (hf + 0.15);
            let n = f / (F4::all(3. * m.mu) / (hf * hf + 0.002) + 1. + (hf * (6.5 * m.g + 52. * m.sigma) - F4::all(1.)).max(F4::ZERO));
            let (tc, tr, td) = (taped(hc), taped(hr), taped(hu));
            let (nx, ny) = (if xr == 0 || tc || tr { 0. } else { n.x() }, if yd == 0 || tc || td { 0. } else { n.y() });
            s.v2[i] = F4::new(gate(m, nx, force, c, r, hc, hr, bc, br), gate(m, ny, force, c, u, hc, hu, bc, bu), fx * 0.93, fy * 0.93);
        }
    }
    core::mem::swap(&mut s.v, &mut s.v2);
}

/// See shaders.js: one limiter for all channels.
#[inline(always)]
fn lean(e: F4, back: F4, sum: F4) -> F4 {
    let r = back.signed(e) / (e.abs() + 1e-7);
    (r * 2.).max(F4::ZERO).max(e.abs().below(sum * 0.02 + 1e-6))
}
/// Flux across the face between cells l and r; ll and rr lie behind them.
#[inline(always)]
fn flux<const MIXED: bool>(s: &Sim, p: &Params, one: &Liquid, ll: usize, l: usize, r: usize, rr: usize, v: f32) -> [F4; 3] {
    let (al, ar) = (s.a[l], s.a[r]);
    let low = fmin(al.x(), ar.x());
    let share = if MIXED && al.w() + ar.w() > 0. { fmin(1., fmax(al.w() * s.inv[l], ar.w() * s.inv[r])) } else { 0. };
    let knob = |a: f32, b: f32| a * (1. - share) + b * share;
    let (mar, diff, cap_d) = if !MIXED { (one.mar, one.diff, one.cap_d) } else { (knob(p.wet.mar, p.spirit.mar), knob(p.wet.diff, p.spirit.diff), knob(p.wet.cap_d, p.spirit.cap_d)) };
    if v == 0. && low < WET && (cap_d == 0. || al.y() == ar.y()) { return [F4::ZERO; 3]; }
    let mv = if low > WET { fmax(-0.2, fmin(0.2, (al.z() - ar.z()) * tame(mar, 0.2, al.z() + ar.z()) + if share > 0. { PULL * (al.w() * s.inv[l] - ar.w() * s.inv[r]) * (0.3 + 1.4 * s.sheet[r].y()) } else { 0. })) } else { 0. };
    let t = fmax(-0.24, fmin(0.24, v + mv));
    let to = t > 0.;
    let (d, e, u) = (if to { l } else { r }, if to { r } else { l }, if to { ll } else { rr });
    let cond = 0.15 + 0.85 * (s.sheet[l].z() + s.sheet[r].z());
    let k = if low > WET { diff * low * cond * (to as i32 * 2 - 1) as f32 } else { 0. };
    let ad = s.a[d];
    let (id, ie, iu, wt) = (s.inv[d], s.inv[e], s.inv[u], fmax(ad.x(), 1e-4) * t);
    let (c0, c1, r0, r1) = (s.p0[d] * id, s.p1[d] * id, s.p0[e] * ie, s.p1[e] * ie);
    let (e0, e1) = (r0 - c0, r1 - c1);
    let h = 0.5 * (1. - t.abs()) * lean(e0, c0 - s.p0[u] * iu, c0 + r0).min(lean(e1, c1 - s.p1[u] * iu, c1 + r1)).min(F4::all(1.)).least() * wt - k;
    let (ahead, back) = (fmax(v, 0.), fmin(v, 0.));
    // alcohol goes with the liquid it is in, and mixes with the water next to it
    let blur = if share > 0. && low > WET { 0.02 * low * (al.w() * s.inv[l] - ar.w() * s.inv[r]) } else { 0. };
    [F4::new(al.x() * ahead + ar.x() * back, cap_d * (al.y() - ar.y()) * cond, ad.z() * t, al.w() * ahead + ar.w() * back + blur), c0 * wt + e0 * h, c1 * wt + e1 * h]
}

fn transport<const MIXED: bool>(s: &mut Sim, p: &Params, one: &Liquid) {
    let (w, h) = (s.w, s.h);
    for y in 0..h {
        let (lo, hi) = reach(&s.span, y, w);
        for i in y * w + lo.saturating_sub(2)..y * w + (hi + 2).min(w) { s.inv[i] = 1. / fmax(s.a[i].x(), 1e-4); }
    }
    let mut above = core::mem::take(&mut s.f0);
    above.fill([F4::ZERO; 3]);
    for y in 0..h {
        let (lo, hi) = reach(&s.span, y, w);
        let (yd, yu) = (if y + 1 < h { w } else { 0 }, if y > 0 { w } else { 0 });
        let mut left = [F4::ZERO; 3];
        let mut wet = (i32::MAX, 0);
        for x in lo..hi {
            let i = y * w + x;
            let v = s.v[i];
            let xr = if x + 1 < w { 1 } else { 0 };
            let (right, down);
            let a = s.a[i];
            if a.is_zero() && s.a[i + xr].is_zero() && s.a[i + yd].is_zero() { right = [F4::ZERO; 3]; down = [F4::ZERO; 3]; } else {
                let tape = taped(s.sheet[i]);
                right = if xr == 0 || tape || taped(s.sheet[i + 1]) { [F4::ZERO; 3] } else { flux::<MIXED>(s, p, one, i - (x > 0) as usize, i, i + 1, i + if x + 2 < w { 2 } else { 1 }, v.x()) };
                down = if yd == 0 || tape || taped(s.sheet[i + w]) { [F4::ZERO; 3] } else { flux::<MIXED>(s, p, one, i - yu, i, i + w, i + if y + 2 < h { 2 * w } else { w }, v.y()) };
            }
            let up = above[x];
            let na = (a + left[0] - right[0] + up[0] - down[0]).some();
            s.a2[i] = na;
            s.p02[i] = (s.p0[i] + left[1] - right[1] + up[1] - down[1]).some();
            s.p12[i] = (s.p1[i] + left[2] - right[2] + up[2] - down[2]).some();
            left = right;
            above[x] = down;
            if !na.is_zero() { wet = (wet.0.min(x as i32), x as i32 + 1); }
        }
        s.dirty[y] = join(s.dirty[y], wet);
        s.span[y] = join(s.span[y], wet);
    }
    s.f0 = above;
    core::mem::swap(&mut s.a, &mut s.a2);
    core::mem::swap(&mut s.p0, &mut s.p02);
    core::mem::swap(&mut s.p1, &mut s.p12);
}
fn edges(s: &mut Sim) {
    let (w, h, ew, eh) = (s.w, s.h, s.ew, s.eh);
    let g: [f32; 9] = core::array::from_fn(|i| { let d = i as f32 - 4.; (-d * d / 7.).exp() });
    let sum: f32 = g.iter().sum();
    let (sx, sy) = (w as f32 / ew as f32, h as f32 / eh as f32);
    for y in 0..eh {
        let gy = ((y as f32 + 0.5) * sy) as usize * w;
        let mut row = [0f32; 4096];
        for x in 0..ew { row[x + 4] = (s.a[gy + ((x as f32 + 0.5) * sx) as usize].x() >= WET) as u32 as f32; }
        for i in 0..4 { row[i] = row[4]; row[ew + 4 + i] = row[ew + 3]; }
        for x in 0..ew { s.edge2[y * ew + x] = (0..9).map(|k| row[x + k] * g[k]).sum::<f32>() / sum; }
    }
    for y in 0..eh { for x in 0..ew {
        s.edge[y * ew + x] = (0..9).map(|k| s.edge2[(y + k).saturating_sub(4).min(eh - 1) * ew + x] * g[k]).sum::<f32>() / sum;
    } }
}

fn react(s: &mut Sim, p: &Params) {
    let (w, h, k) = (s.w, s.h, p.k);
    let (sx, sy) = (s.ew as f32 / w as f32, s.eh as f32 / h as f32);
    for y in 0..h {
        let (lo, hi) = reach(&s.span, y, w);
        let ey = ((y as f32 + 0.5) * sy - 0.5).clamp(0., s.eh as f32 - 1.);
        let (e0, ty) = (ey as usize * s.ew, ey.fract());
        let e1 = if ey as usize + 1 < s.eh { e0 + s.ew } else { e0 };
        for x in lo..hi {
            let i = y * w + x;
            let (mut p0, mut p1) = (s.p0[i], s.p1[i]);
            if s.a[i].is_zero() && p0.is_zero() { continue; }
            if (s.a[i] + p0 + p1 + s.d0[i] + s.d1[i]).bad() { // start this cell again
                for q in [&mut s.a, &mut s.p0, &mut s.p1, &mut s.d0, &mut s.d1, &mut s.v] { q[i] = F4::ZERO; }
                continue;
            }
            let (mut ax, mut ay, mut az) = (s.a[i].x(), s.a[i].y(), s.a[i].z());
            let hs = s.sheet[i];
            if taped(hs) { continue; }
            let edge = if ax > 0. {
                let ex = ((x as f32 + 0.5) * sx - 0.5).clamp(0., s.ew as f32 - 1.);
                let (j, tx) = (ex as usize, ex.fract());
                let j1 = (j + 1).min(s.ew - 1);
                let m = |r: usize| s.edge[r + j] * (1. - tx) + s.edge[r + j1] * tx;
                1. - (m(e0) * (1. - ty) + m(e1) * ty)
            } else { 0. };
            let own;
            let share = fmin(1., s.a[i].w() / fmax(ax, 1e-4));
            let (m, was) = (liquid!(p, share, own), ax);
            let b = s.base[i];
            let soak = ax.min(m.absorb * k * ax / (ax + 0.05) * (1. - ay).max(0.) * (0.6 + 0.8 * hs.z()) * (1. - wax(b)));
            ax -= soak;
            ay = (ay + soak * 1.6).min(1.);
            ax = (ax - m.evap * k * (1. + m.evap_edge * edge * edge * edge) * ax / (ax + 0.05) - p.dry * (0.004 + 0.03 * ax)).max(0.);
            ay = (ay * (1. - m.evap_s * k - p.dry * 0.06) - 0.00005 * k).max(0.);
            if ax < 0.0015 { ax = 0.; }
            az *= 1. - m.b_decay * k;
            if ax < WET { az *= 0.9; if az < 1e-6 { az = 0.; } }
            let mut aw = fmin(ax, fmax(0., share * was - (was - ax) * fmin(1., share * 1.5))); // alcohol leaves first
            let (mut d0, mut d1) = (s.d0[i], s.d1[i]);
            let gran = p1.w() / p0.w().max(1e-5);
            let valley = 1. - hs.x();
            // in a pit between crumbs of wax, or on one
            let pit = if p.ground > 0. && b.w() != 0. { let q = |j: usize| s.base[j].w().abs(); fmax(0., fmin(4., 1. + 14. * (0.25 * (q(if x > 0 { i - 1 } else { i }) + q(if x + 1 < w { i + 1 } else { i }) + q(if y > 0 { i - w } else { i }) + q(if y + 1 < h { i + w } else { i })) - b.w().abs()))) } else { 1. };
            let v = s.v[i];
            let rub = fmin(1., (v.z() * v.z() + v.w() * v.w()).sqrt() * 150.);
            let mix = |b: f32| 1. + (b - 1.) * gran;
            let dry_now = 1. - smooth(0., 0.045, ax);
            let dn = (m.settle * k * pit * mix(0.35 + 1.3 * valley) + dry_now * 0.22 * k).clamp(0., 1.);
            let up = ((m.lift + m.scrub * rub) * k * ax / (ax + 0.08) * mix(0.5 + hs.x()) * (1. + (share * 0.6 - 1.) * wax(b))).clamp(0., 1.) * (1. - dry_now);
            let (m0, m1) = (p0 * dn - d0 * up, p1 * dn - d1 * up);
            p0 -= m0; p1 -= m1; d0 += m0; d1 += m1;
            if ax == 0. && p0.w() < 1e-5 { d0 += p0; d1 += p1; p0 = F4::ZERO; p1 = F4::ZERO; }
            if x.min(y).min(w - 1 - x).min(h - 1 - y) < 2 { ax *= 0.7; az *= 0.7; aw *= 0.7; p0 = p0 * 0.7; p1 = p1 * 0.7; }
            s.a[i] = F4::new(ax, ay, az, aw);
            (s.p0[i], s.p1[i], s.d0[i], s.d1[i]) = (p0.some(), p1.some(), d0.some(), d1.some());
        }
    }
    // let go of what dried; the spare buffers must be empty there too
    for y in 0..h {
        let (lo, hi) = s.span[y];
        if lo >= hi { continue; }
        let used = |x: &i32| { let i = y * w + *x as usize; !(s.a[i].is_zero() && s.p0[i].is_zero()) };
        let now = match (lo..hi).find(used) { Some(l) => (l, (lo..hi).rfind(used).unwrap() + 1), None => (hi, hi) };
        for x in (lo..now.0).chain(now.1..hi) {
            let i = y * w + x as usize;
            for q in [&mut s.a2, &mut s.p02, &mut s.p12, &mut s.v, &mut s.v2] { q[i] = F4::ZERO; }
        }
        s.span[y] = if now.0 < now.1 { now } else { (i32::MAX, 0) };
    }
}

/// Water and alcohol under way dissolve the dried paint below them: it becomes pigment in the film again. See MELT in shaders.js.
#[no_mangle]
pub extern "C" fn melt(dt: f32, r: f32, g: f32, b: f32) {
    let (s, p) = (sim(), par());
    let (w, bare) = (s.w, F4::new(r, g, b, 1.));
    for y in 0..s.h {
        let (lo, hi) = s.span[y];
        for x in lo.min(hi) as usize..hi as usize {
            let i = y * w + x;
            let (a, b) = (s.a[i], s.base[i]);
            if a.x() < WET || taped(s.sheet[i]) { continue; }
            let own;
            let al = fmin(1., a.w() / a.x());
            let m = liquid!(p, al, own);
            let v = s.v[i];
            let rub = fmin(1., (v.z() * v.z() + v.w() * v.w()).sqrt() * 150.);
            let wx = wax(b);
            let mut f = m.dissolve + m.scrub * rub;
            if wx > 0. { // only alcohol gets into wax: first where it is thin, in a lace of windows
                let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
                let n = 0.45 * noise(px / 2.3, py / 2.3) + 0.55 * noise(px / 7. + 5., py / 7. + 5.);
                f *= 1. + (al * (0.1 + 2.6 * smooth(0.45, 0.7, n)) / (1. + 3. * b.w().abs()) - 1.) * wx;
            }
            f = fmin(0.5, f * dt * a.x() / (a.x() + 0.1));
            // the pigment that looks like this ground, darker or lighter than the sheet
            let c = with_w(b, 1.).max(F4::all(0.002)).min(F4::all(0.97));
            let c = with_w(c, 1.);
            let k = ((c / bare).ln() * -0.5).max(F4::ZERO);
            let sc = ((c - bare) / (F4::all(1.) - c + with_w(F4::ZERO, 1.))).max(F4::ZERO);
            let most = |q: F4| fmax(q.x(), fmax(q.y(), q.z()));
            let load = fmax(most(k), most(sc));
            f = fmin(f, fmax(0., 2.5 * (a.x() + 0.05) - fmax(most(s.p0[i]), most(s.p1[i]))) / fmax(load, 1e-3));
            if f < 1e-5 { continue; }
            s.p0[i] += with_w(k, load) * f;
            s.p1[i] += with_w(sc, load * 0.4) * f;
            let (k, sc) = (k * (1. - f), sc * (1. - f));
            let thin = (k * -2.).exp() * bare;
            let pale = (sc + bare) / (sc + 1.);
            s.base[i] = with_w(thin.where_zero(sc, pale), b.w() * (1. - f));
            bed_at(s, i);
        }
    }
}

/// One tick: n substeps of flow, then the slow exchange with the sheet.
#[no_mangle]
pub extern "C" fn step(n: i32) {
    let (s, p) = (sim(), par());
    edges(s);
    let (mut water, mut spirit) = (false, false);
    for y in 0..s.h { let (lo, hi) = s.span[y]; for x in lo.min(hi)..hi { let a = s.a[y * s.w + x as usize]; water |= a.w() < 0.999 * a.x(); spirit |= a.w() > 0.001 * a.x(); } }
    let (mixed, one) = (water && spirit, if spirit { &p.spirit } else { &p.wet });
    for _ in 0..n { if mixed { velocity::<true>(s, p, one); transport::<true>(s, p, one); } else { velocity::<false>(s, p, one); transport::<false>(s, p, one); } }
    react(s, p);
}

#[no_mangle]
pub extern "C" fn stamp() {
    let (s, p) = (sim(), par());
    let (w, h, n) = (s.w, s.h, p.count as usize);
    let (water, air) = (p.medium == 0., p.tool == 1.);
    let paste = p.medium == 3. && !air;
    let (kk, ss) = (F4::new(p.ink_k[0], p.ink_k[1], p.ink_k[2], p.ink_k[3]) * p.load, F4::new(p.ink_s[0], p.ink_s[1], p.ink_s[2], p.ink_s[3]) * p.load);
    let (mut x0, mut y0, mut x1, mut y1) = (f32::MAX, f32::MAX, 0f32, 0f32);
    for i in 0..n { let (g, r) = (p.seg[i], p.sr[i][0] * if p.medium == 2. && p.ground > 0. { 2. } else { 1.2 } + 2.);
        x0 = x0.min(g[0].min(g[2]) - r); y0 = y0.min(g[1].min(g[3]) - r); x1 = x1.max(g[0].max(g[2]) + r); y1 = y1.max(g[1].max(g[3]) + r); }
    let (x0, y0, x1, y1) = (x0.max(0.) as usize, y0.max(0.) as usize, (x1.max(0.) as usize).min(w), (y1.max(0.) as usize).min(h));
    for y in y0..y1 {
        let mut hit_span = (i32::MAX, 0);
        for x in x0..x1 {
            let i = y * w + x;
            let hs = s.sheet[i];
            if taped(hs) { continue; }
            let (mut e, mut cov, mut px, mut py) = (0f32, 0f32, 0f32, 0f32);
            let ax = s.a[i].x();
            let mut blade = 0f32;
            // on wax a drop of ink has no edge: it scatters into the pores around it
            let stray = if p.medium == 2. && !air { let g = wax(s.base[i]); if g > 0. { 1. + g * (2. * (0.6 * noise((x as f32 + 0.5) / 1.4, (y as f32 + 0.5) / 1.4) + 0.4 * (1. - hs.x())) - 0.9) } else { 1. } } else { 1. };
            for j in 0..n {
                let (g, q) = (p.seg[j], p.sr[j]);
                let (dx, dy) = (g[2] - g[0], g[3] - g[1]);
                let len = (dx * dx + dy * dy).sqrt();
                let (ux, uy) = if len > 1e-3 { (dx / len, dy / len) } else { (1., 0.) };
                let (qx, qy) = (x as f32 + 0.5 - g[0], y as f32 + 0.5 - g[1]);
                let r = q[0] * stray * (1. + 0.16 * (hs.y() - 0.5) + 0.1 * (hs.x() - 0.5));
                let (t, side) = (qx * ux + qy * uy, qy * ux - qx * uy);
                let c = t.max(0.).min(len);
                let dist = ((qx - ux * c).powi(2) + (qy - uy * c).powi(2)).sqrt();
                if dist > r { continue; }
                let soft = 1. - smooth(if air { 0. } else { r - 1.6 }, r, dist);
                if paste {
                    let run = q[1] + t;
                    let (g1, g2, g3) = (noise(side * (7. / r).min(0.3) + p.seed, run * 0.008), noise(side * 0.55 - p.seed, run * 0.02 + 7.), 0.5 * noise(side * 1.5 + p.seed, run * 0.16) + 0.5 * noise((x as f32 + 0.5) / 1.9 + p.seed, (y as f32 + 0.5) / 1.9 + p.seed));
                    let (grip, need) = (0.48 * hs.x() + 0.34 * g3 + 0.18 * g2, 0.24 + 0.2 * g1 + 0.1 * smooth(8., 60., r) + 0.5 * q[3]);
                    let ridge = 0.5 * smooth(0.8, 0.96, side.abs() / r) * noise(run * 0.09, p.seed + side.signum() * 5.);
                    let b = q[2] * (0.16 + 0.3 * g1 + 0.34 * g2 + 0.3 * g3 + ridge) * (0.07 * smooth(need - 0.2, need - 0.05, grip) + 0.93 * smooth(need - 0.05, need + 0.06, grip));
                    if soft > cov { blade = b; }
                    cov = cov.max(soft);
                    continue;
                }
                let ch = (r * r - side * side).max(0.01).sqrt();
                let ends = (q[2] + 0.5) as i32;
                let a = if ends & 1 == 1 { t - ch } else { (t - ch).max(0.) };
                let b = if ends & 2 == 2 { t + ch } else { (t + ch).min(len) };
                let tip = ((x as f32 + 0.5 - g[2]).powi(2) + (y as f32 + 0.5 - g[3]).powi(2)).sqrt();
                let mut hit = (b - a).max(0.) / (2. * ch) + q[1] * (1. - smooth(r * 0.55, r, tip));
                if water && !air {
                    let g = wax(s.base[i]);
                    if g > 0. { hit *= 1. + (1.6 * smooth(0.5, 0.8, 0.75 * noise((x as f32 + 0.5) / 7., (y as f32 + 0.5) / 7.) + 0.25 * noise((x as f32 + 0.5) / 3. + 9., (y as f32 + 0.5) / 3. + 9.)) - 1.) * g; }
                }
                if water && !air && q[3] > 0.06 {
                    let br = 0.65 * hs.x() + 0.35 * noise(side * 0.9 + p.seed, t * 0.03 + p.seed);
                    hit *= smooth(q[3] - 0.38, q[3] - 0.14, br + ax * 2.);
                }
                e += hit * soft; cov = cov.max(soft);
                if len > 0.01 { px += dx * soft; py += dy * soft; }
            }
            if cov == 0. { continue; }
            if paste {
                if blade <= 0.008 { continue; }
                let w1 = ax + (blade.max(ax * 0.45) - ax) * cov * 0.8;
                let (m, keep) = ((0.45 * cov).max(1. - smooth(0., 0.05, ax)), w1 / ax.max(1e-4));
                s.p0[i] = (s.p0[i] * keep).mix(kk * w1, m); s.p1[i] = (s.p1[i] * keep).mix(ss * w1, m);
                s.a[i] = F4::new(w1, 0., 0., 0.);
                hit_span = (hit_span.0.min(x as i32), x as i32 + 1);
                continue;
            }
            if air || water {
                let (lim, k) = if air { (0.075, 0.009) } else { (0.018, 0.0016) };
                let cap = |x: f32, y: f32, l: f32| { let m = (x * x + y * y).sqrt(); if m > l { (x * l / m, y * l / m) } else { (x, y) } };
                let (fx, fy) = cap(px * k, py * k, lim);
                let g = if air { 0.7 + 0.6 * hs.w() } else { 1. };
                let v = s.v[i];
                let (fx, fy) = cap(v.z() + fx * g, v.w() + fy * g, lim * 1.6);
                if ax > 0. || !air { s.v[i] = F4::new(v.x(), v.y(), fx, fy); }
            }
            if air { continue; }
            let a = s.a[i];
            let dw = p.water * e * (1. - ax / if water { 1.5 } else { 2.2 }).max(0.);
            let ay = if water { (a.y() + dw * 0.5).min(1.) } else { a.y() };
            let c = if water { p.water * e } else { dw };
            s.p0[i] += kk * c; s.p1[i] += ss * c;
            s.a[i] = F4::new(ax + dw, ay, a.z() + (a.z().max(p.surf) - a.z()) * (e * 2.).min(1.), a.w() + if water { 0. } else { dw });
            hit_span = (hit_span.0.min(x as i32), x as i32 + 1);
        }
        s.span[y] = join(s.span[y], hit_span);
        s.dirty[y] = join(s.dirty[y], hit_span);
    }
}

/// A piece of tape came off; see SEAM in shaders.js. Reads cells at least 1.2 from the line, writes those within .75 of it.
#[no_mangle]
pub extern "C" fn seam(x0: f32, y0: f32, x1: f32, y1: f32, width: f32) {
    let s = sim();
    let (w, h) = (s.w, s.h);
    let (dx, dy) = (x1 - x0, y1 - y0);
    let l = (dx * dx + dy * dy).sqrt();
    if !(l > 1e-3 && l < 1e6 && width > 0. && width < 1e6) { return; }
    let (ux, uy) = (dx / l, dy / l);
    for y in 0..h {
        let mut hit_span = (i32::MAX, 0);
        for x in 0..w {
            let (qx, qy) = (x as f32 + 0.5 - 0.5 * (x0 + x1), y as f32 + 0.5 - 0.5 * (y0 + y1));
            let (px, py) = (qx * ux + qy * uy, qy * ux - qx * uy);
            let (ex, ey) = (px.abs() - 0.5 * l, py.abs() - 0.5 * width);
            let d = if ex > 0. && ey > 0. { (ex * ex + ey * ey).sqrt() } else { ex.max(ey) };
            let c = 0.5 - d / 1.5;
            let i = y * w + x;
            if c <= 0. || c >= 1. || taped(s.sheet[i]) { continue; }
            let (nx, ny) = if ex > ey { (ux * px.signum(), uy * px.signum()) } else { (-uy * py.signum(), ux * py.signum()) };
            let at = |o: f32| (y as f32 + 0.5 + ny * o).clamp(0., h as f32 - 1.) as usize * w + (x as f32 + 0.5 + nx * o).clamp(0., w as f32 - 1.) as usize;
            let (a, b) = (at(-d - 1.7f32.min(0.5 * width)), at(1.7 - d));
            if taped(s.sheet[b]) { continue; }
            for q in [&mut s.a, &mut s.p0, &mut s.p1, &mut s.d0, &mut s.d1, &mut s.c0, &mut s.c1, &mut s.base] { q[i] = q[b].mix(q[a], c); }
            hit_span = (hit_span.0.min(x as i32), x as i32 + 1);
        }
        if hit_span.0 < hit_span.1 { s.span[y] = join(s.span[y], hit_span); s.dirty[y] = join(s.dirty[y], hit_span); }
    }
}

/// The hard edge of a palette knife, one straight move; see SCRAPE in shaders.js.
#[no_mangle]
pub extern "C" fn scrape(br: f32, bg: f32, bb: f32) {
    let (s, p) = (sim(), par());
    let (w, h, waxen) = (s.w, s.h, p.medium == 3.);
    let (g, q) = (p.seg[0], p.sr[0]);
    let (dx, dy, r, press) = (g[2] - g[0], g[3] - g[1], q[0], q[3]);
    let len = (dx * dx + dy * dy).sqrt();
    if !(len > 1e-3 && len < 1e5 && r > 0. && r < 1e5) { return; }
    let (ux, uy, most) = (dx / len, dy / len, (r * 0.4).clamp(3., 16.));
    let m = r + most * 1.6 + 8.;
    let lim = |v: f32, n: usize| (v.max(0.) as usize).min(n);
    let (x0, y0, x1, y1) = (lim(g[0].min(g[2]) - m, w), lim(g[1].min(g[3]) - m, h), lim(g[0].max(g[2]) + m, w), lim(g[1].max(g[3]) + m, h));
    // height of dried wax
    let coats = |s: &Sim, i: usize| { let k = wax(s.base[i]) / 1.5; [s.d0[i].w() * k, s.c0[i].w() * k] };
    // how much of film, last coat and the one below lies here; each shields what is under it, here and nearby
    let mass = |s: &Sim, i: usize| [s.p0[i].w().min(4. * s.a[i].x()), s.d0[i].w(), s.c0[i].w()].map(|m| smooth(0.03, 0.3, m));
    // what stays of film, last coat, the one below and the ground
    let stay = |s: &Sim, i: usize, side: f32, run: f32| -> [f32; 4] {
        let hs = s.sheet[i];
        if taped(hs) { return [1.; 4]; }
        let (x, y) = ((i % w) as f32 + 0.5, (i / w) as f32 + 0.5);
        let (f, old, low, sd) = (s.a[i].x(), coats(s, i), 1. - hs.x(), p.seed);
        let nick = smooth(0.66, 0.8, noise(side * (11. / r).min(0.5) + sd, run * 0.008));
        let skip = smooth(0.54, 0.74, 0.65 * noise(x / 5.5 + sd, y / 5.5 + sd) + 0.35 * noise(x / 2.1 - sd, y / 2.1 - sd));
        let crumb = smooth(0.78, 0.85, noise(x / 2.4 + sd * 3., y / 2.4 + sd * 3.));
        let rough = (0.8 * nick + skip * (1.3 - press)).clamp(0., 1.);
        let gap = (if waxen { 0.05 + 0.3 * low } else { 0.025 + 0.07 * low }) * (1.5 - press) + rough * if waxen { 0.6 } else { 0.2 } + crumb * 0.3;
        let give = (0.05 + 0.2 * press) * (1. - 0.6 * low) * (1. - 0.7 * rough);
        let film = if f > gap { gap / f } else { let dust = 0.08 + 0.5 * rough; dust + (1. - give - dust) * smooth(0.004, 0.02, f) }; // loose dust goes along
        let edge = gap * 1.3 + 0.08;
        let (cx, cy) = (i % w, i / w);
        let (own, near) = (mass(s, i), [mass(s, cy * w + (cx + 6).min(w - 1)), mass(s, cy * w + cx.saturating_sub(6)), mass(s, (cy + 6).min(h - 1) * w + cx), mass(s, cy.saturating_sub(6) * w + cx)]);
        let open: [f32; 3] = core::array::from_fn(|k| (1. - own[k]) * (1. - 0.86 * 0.25 * near.iter().map(|n| n[k]).sum::<f32>()));
        let cut = old.map(|o| if o > edge { (1. - edge / o) * (0.2 + 0.5 * press) } else { give * 1.2 });
        [film, 1. - open[0] * cut[0], 1. - open[0] * open[1] * cut[1], 1. - open[0] * open[1] * open[2] * 0.25 * give]
    };
    let place = |x: usize, y: usize| { let (qx, qy) = (x as f32 + 0.5 - g[0], y as f32 + 0.5 - g[1]); (qx * ux + qy * uy, qy * ux - qx * uy) };
    // the ridge first: it takes from cells behind the edge, which change only afterwards
    for y in y0..y1 { for x in x0..x1 {
        let (t, side) = place(x, y);
        let i = y * w + x;
        if side.abs() >= r || t <= len || t >= len + most * 1.6 { continue; }
        let tt = most * (0.45 + 1.1 * noise(side * 0.33 + p.seed, q[1] * 0.05));
        if t >= len + tt || taped(s.sheet[i]) { continue; }
        let n = len.ceil().clamp(1., 12.) as usize;
        let share = len / n as f32 * 1.5 * (1. - (t - len) / tt * 0.667) / tt;
        let (mut ga, mut g0, mut g1) = (F4::ZERO, F4::ZERO, F4::ZERO);
        for j in 0..n {
            let a = len * (j as f32 + 0.5) / n as f32;
            let (cx, cy) = (x as f32 + 0.5 - ux * (t - a), y as f32 + 0.5 - uy * (t - a));
            if cx < 0. || cy < 0. || cx >= w as f32 || cy >= h as f32 { continue; }
            let c = cy as usize * w + cx as usize;
            let k = stay(s, c, side, q[1] + a);
            let (kf, kd, kc) = ((1. - k[0]) * share, (1. - k[1]) * share, (1. - k[2]) * share);
            ga = ga + s.a[c] * kf;
            if waxen { let o = coats(s, c); ga = ga + F4::new(o[0] * kd + o[1] * kc, 0., 0., 0.); }
            g0 = g0 + s.p0[c] * kf + s.d0[c] * kd + s.c0[c] * kc; g1 = g1 + s.p1[c] * kf + s.d1[c] * kd + s.c1[c] * kc;
        }
        s.a[i] = s.a[i] + F4::new(ga.x(), 0., ga.z(), ga.w());
        s.p0[i] = s.p0[i] + g0; s.p1[i] = s.p1[i] + g1;
        if !(s.a[i].is_zero() && s.p0[i].is_zero()) { s.span[y] = join(s.span[y], (x as i32, x as i32 + 1)); }
        s.dirty[y] = join(s.dirty[y], (x as i32, x as i32 + 1));
    } }
    let bare = F4::new(br, bg, bb, 0.);
    for y in y0..y1 { for x in x0..x1 {
        let (t, side) = place(x, y);
        let i = y * w + x;
        if side.abs() >= r || t <= -(0.15 * side.abs()).min(6.) || t > len || taped(s.sheet[i]) { continue; }
        let k = stay(s, i, side, q[1] + t);
        let o = coats(s, i);
        let off = 0.6 * (o[0] * (1. - k[1]) + o[1] * (1. - k[2]));
        let a = s.a[i];
        s.a[i] = F4::new(a.x() * k[0], a.y(), a.z() * k[0], a.w() * k[0]);
        s.p0[i] = s.p0[i] * k[0]; s.p1[i] = s.p1[i] * k[0]; s.d0[i] = s.d0[i] * k[1]; s.d1[i] = s.d1[i] * k[1]; s.c0[i] = s.c0[i] * k[2]; s.c1[i] = s.c1[i] * k[2];
        let b = s.base[i];
        s.base[i] = with_w(bare.mix(b, k[3]), (b.w().abs() * k[3] - off).max(0.).copysign(b.w()));
        bed_at(s, i);
        s.dirty[y] = join(s.dirty[y], (x as i32, x as i32 + 1));
    } }
}

fn km(k: F4, sc: F4) -> (F4, F4) {
    let sc = sc.max(F4::all(1e-4));
    let a = k.max(F4::all(1e-6)) / sc + 1.;
    let b = (a * a - 1.).sqrt();
    let e = (b * sc).min(F4::all(18.)).exp();
    let i = F4::all(1.) / e;
    let (sh, ch) = ((e - i) * 0.5, (e + i) * 0.5);
    let c = F4::all(1.) / (a * sh + b * ch);
    (sh * c, b * c)
}
fn with_w(v: F4, w: f32) -> F4 { F4::new(v.x(), v.y(), v.z(), w) }
#[inline(always)]
fn optics(s: &Sim, i: usize) -> (F4, F4) {
    let a = s.a[i];
    if s.p0[i].is_zero() && s.d0[i].is_zero() && s.c0[i].is_zero() { return (with_w(F4::ZERO, a.x()), with_w(F4::all(1.), a.y())); }
    let over = |(r1, t1): (F4, F4), k: F4, c: F4| if k.is_zero() && c.is_zero() { (r1, t1) } else {
        let (r2, t2) = km(k, c);
        let m = F4::all(1.) / (F4::all(1.) - r1 * r2);
        (r1 + t1 * t1 * r2 * m, t1 * t2 * m)
    };
    // wax lies on the last coat, wet paint mixes with it
    let top = if par().medium == 3. && !s.p0[i].is_zero() { over(km(s.p0[i], s.p1[i]), s.d0[i], s.d1[i]) } else { km(s.p0[i] + s.d0[i], s.p1[i] + s.d1[i]) };
    let (r, t) = over(top, s.c0[i], s.c1[i]);
    if (with_w(r + t, a.x())).bad() { return (F4::ZERO, with_w(F4::all(1.), 0.)); }
    (with_w(r, a.x()), with_w(t, a.y()))
}
#[inline(always)]
fn bed_at(s: &mut Sim, i: usize) {
    let (h, b, p) = (s.sheet[i].x(), s.base[i], par());
    let (wx, up) = if b.w() == 0. { (0., 0.) } else { (wax(b), b.w().abs()) };
    let on = |m: &Liquid| (m.relief + m.grit * wx) * h + m.crest * up;
    s.bed[i] = [on(&p.wet), on(&p.spirit)];
}
#[inline(always)]
fn optics_at(s: &mut Sim, i: usize) {
    bed_at(s, i);
    (s.r[i], s.t[i]) = optics(s, i);
    let (w, b) = (s.r[i].w(), s.base[i].w().abs());
    s.top[i] = if w == 0. || b == 0. { w + b } else { w + b * level(w) };
}
/// Dry everything in place: the film becomes the last coat, which is still pigment. A coat of wax
/// pushes the last one down, and the one below that into the ground. Where the last coat is gone, the one below takes its place.
#[no_mangle]
pub extern "C" fn bake() {
    let s = sim();
    let waxen = par().medium == 3.;
    for i in 0..s.w * s.h {
        let (p, had) = (s.p0[i], s.d0[i].w() >= 1e-3);
        if waxen && p.w() >= 1e-3 {
            if had {
                let b = s.base[i];
                if !s.c0[i].is_zero() { let (r, t) = km(s.c0[i], s.c1[i]); s.base[i] = with_w(r + t * t * b / (F4::all(1.) - b * r), b.w()); }
                (s.c0[i], s.c1[i]) = (s.d0[i], s.d1[i]);
            }
            let lift = s.a[i].x();
            if lift > 0.01 { s.base[i] = with_w(s.base[i], -s.base[i].w().abs() - lift * 0.6); }
            (s.d0[i], s.d1[i]) = (p, s.p1[i]);
        } else if had { s.d0[i] = s.d0[i] + p; s.d1[i] = s.d1[i] + s.p1[i]; }
        else { s.d0[i] = s.c0[i] + p; s.d1[i] = s.c1[i] + s.p1[i]; s.c0[i] = F4::ZERO; s.c1[i] = F4::ZERO; }
        for q in [(s.d0[i] + s.d1[i]).bad(), (s.c0[i] + s.c1[i]).bad()].iter().enumerate() { if *q.1 { if q.0 == 0 { s.d0[i] = F4::ZERO; s.d1[i] = F4::ZERO; } else { s.c0[i] = F4::ZERO; s.c1[i] = F4::ZERO; } } }
        if s.base[i].bad() { s.base[i] = with_w(F4::all(0.5), 0.); }
        for x in [&mut s.a, &mut s.p0, &mut s.p1] { x[i] = F4::ZERO; }
    }
    touch();
}

/// Draws what changed and packs the pixel rows it touched into `top << 16 | bottom`.
/// Interlaced, only every other row, and the next call the others.
#[no_mangle]
pub extern "C" fn draw(interlaced: bool) -> u32 {
    let s = sim();
    let (w, h) = (s.w, s.h);
    for y in 0..h { let (lo, hi) = s.dirty[y]; for x in lo.min(hi)..hi { optics_at(s, y * w + x as usize); } }
    if interlaced { s.odd ^= 1; }
    for y in 0..h { let d = s.dirty[y]; s.dirty[y] = join(d, s.left[y]); s.left[y] = if interlaced { d } else { (i32::MAX, 0) }; }
    let film = |x: f32, y: f32| { // bilinear film height
        let (x, y) = (fmax(0., fmin(w as f32 - 1.001, x)), fmax(0., fmin(h as f32 - 1.001, y)));
        let (c, r) = (x as usize, y as usize);
        let (i, tx, ty) = (r * w + c, x - c as f32, y - r as f32);
        let q = &s.top;
        let (a, b) = (q[i] + (q[i + 1] - q[i]) * tx, q[i + w] + (q[i + w + 1] - q[i + w]) * tx);
        a + (b - a) * ty
    };
    let (mut line, mut tops) = (vec![[F4::ZERO; 3]; w], vec![[0f32; 3]; w]);
    // and what all rows share: where each pixel column looks, B-spline weights over the nearest 3 cells, its part of the dither
    struct Col { c: usize, wx: [f32; 3], at: [(usize, f32); 3], a: f32 }
    let cols: Vec<Col> = (0..s.vw).map(|px| {
        let gx = (px as f32 + 0.5) * s.view - 0.5;
        let c = ((gx + 0.5).max(1.) as usize).min(w - 2);
        let tx = (gx - c as f32).clamp(-0.5, 0.5);
        let at = |x: f32| { let x = x.min(w as f32 - 1.001).max(0.); (x as usize, x.fract()) };
        Col { c, wx: [0.5 * (0.5 - tx) * (0.5 - tx), 0.75 - tx * tx, 0.5 * (0.5 + tx) * (0.5 + tx)], at: [at(gx), at(gx + 1.2), at(gx - 1.2)], a: (px as f32 * 0.1031).fract() }
    }).collect();
    let tooth = if s.paper == 0 { 0.17 } else { 0.05 };
    let (lx, ly, lz) = { let m = (0.5f32 * 0.5 + 0.62 * 0.62 + 0.95 * 0.95).sqrt(); (-0.5 / m, -0.62 / m, 0.95 / m) };
    let (hx, hy, hz) = { let m = (lx * lx + ly * ly + (lz + 1.) * (lz + 1.)).sqrt(); (lx / m, ly / m, (lz + 1.) / m) };
    let (mut top, mut bottom) = (s.vh, 0);
    for py in (if interlaced { s.odd } else { 0 }..s.vh).step_by(1 + interlaced as usize) {
        let gy = (py as f32 + 0.5) * s.view - 0.5;
        let near = (gy.max(0.) as usize).min(h - 1);
        let mut d = (i32::MAX, 0);
        for r in near.saturating_sub(3)..(near + 5).min(h) { d = join(d, s.dirty[r]); }
        if d.0 >= d.1 { continue; }
        (top, bottom) = (top.min(py), py + 1);
        let (px0, px1) = ((((d.0 - 4) as f32 / s.view).max(0.)) as usize, (((d.1 + 5) as f32 / s.view) as usize).min(s.vw));
        let iy = ((gy + 0.5).max(1.) as usize).min(h - 2);
        let ty = (gy - iy as f32).clamp(-0.5, 0.5);
        let wy = [0.5 * (0.5 - ty) * (0.5 - ty), 0.75 - ty * ty, 0.5 * (0.5 + ty) * (0.5 + ty)];
        // what all pixels of this row share: the cells above each other already mixed
        for x in (px0 as f32 * s.view - 2.).max(0.) as usize..((px1 as f32 * s.view) as usize + 4).min(w) {
            let i = (iy - 1) * w + x;
            let tap = |q: &Vec<F4>| q[i] * wy[0] + q[i + w] * wy[1] + q[i + 2 * w] * wy[2];
            line[x] = [tap(&s.r), tap(&s.t), tap(&s.base)];
            let at = |y: f32| { let y = fmax(0., fmin(h as f32 - 1.001, y)); let r = y as usize; let (a, b) = (s.top[r * w + x], s.top[r * w + w + x]); a + (b - a) * (y - r as f32) };
            tops[x] = [at(gy), at(gy + 1.2), at(gy - 1.2)];
        }
        let (fu, fd) = (if py > 0 { s.vw } else { 0 }, if py + 1 < s.vh { s.vw } else { 0 });
        let along = |(c, t): (usize, f32), k: usize| { let (a, b) = (tops[c][k], tops[c + 1][k]); a + (b - a) * t };
        let dither = (py as f32 * 0.1031).fract();
        for px in px0..px1 {
            let Col { c, wx, at, a } = &cols[px];
            let (c0, c1, c2) = (&line[c - 1], &line[*c], &line[c + 1]);
            let tap = |q: usize| c0[q] * wx[0] + c1[q] * wx[1] + c2[q] * wx[2];
            let (r, t, base) = (tap(0), tap(1), tap(2));
            let (film_w, bw) = (r.w(), base.w().abs() * level(r.w()));
            let wet = smooth(0.01, 0.12, film_w);
            let waxy = if par().medium == 3. { fmax(wet, wax(base)) } else { wax(base) * (1. - wet) };
            let all = film_w + bw;
            let j = py * s.vw + px;
            let fine = &s.fine;
            let fill = if all > 0. { F4::all(-all * 3.).exp().x() } else { 1. } * tooth;
            let mut nx = -(fine[(j + 1).min(fine.len() - 1)] - fine[j.saturating_sub(1)]) * fill;
            let mut ny = -(fine[j + fd] - fine[j - fu]) * fill;
            let mut occ = 0f32;
            if all > 0.004 {
                let g = if s.paper == 0 { 0.5 } else { 0.7 } * (1. + 0.5 * waxy);
                nx -= (along(at[1], 0) - along(at[2], 0)) * g;
                ny -= (along(at[0], 1) - along(at[0], 2)) * g;
                if all > 0.02 && (waxy > 0. || bw > 0.) {
                    let gx = (px as f32 + 0.5) * s.view - 0.5;
                    for k in 1..=5 { let q = (k * k) as f32 * 0.4 + 0.6; occ = fmax(occ, (film(gx - 0.76 * q, gy - 0.94 * q) - all) * 0.55 / q - 0.12); }
                }
            }
            let gg = nx * nx + ny * ny;
            if gg > 1e-4 { let f = 1. / (1. + 0.35 * gg / (1. + gg.sqrt())); nx *= f; ny *= f; }
            let m = 1. / (nx * nx + ny * ny + 1.).sqrt();
            let (nx, ny, nz) = (nx * m, ny * m, m);
            let shade = fmax(nx * lx + ny * ly + nz * lz, 0.) / lz;
            let sub = base * if s.paper == 0 { 1. - 0.07 * t.w() } else { 1. };
            let mut c = (r + t * t * sub / (F4::all(1.) - sub * r)) * (1. + (shade - 1.) * 0.85);
            c = c * (1. - fmin(occ * 0.6, 0.45));
            let shine = fmax(wet, smooth(0.02, 0.2, bw) * 0.6) * (1. - waxy);
            if waxy > 0. { let q = fmax(nx * hx + ny * hy + nz * hz, 0.); let q = q * q * q; let q = q * q; c = c + F4::all(waxy * 0.018 * q * q.max(0.).sqrt()); }
            if shine > 0. {
                let q = fmax(nx * hx + ny * hy + nz * hz, 0.);
                let q = q * q; let q = q * q; let q = q * q; let q8 = q; let q = q * q; let q = q * q; let q = q * q; // ^64, then ^72
                let sky = smooth(0.05, 0.5, (nx * -0.6 + ny * -0.8) * 2. * nz) * 0.07;
                c = c + F4::all(shine * (q * q8 * 0.35 + sky));
            }
            let c = c.max(F4::ZERO).min(F4::all(1.)).sqrt() * 4095.;
            let n = { let d = a * (dither + 33.33) + dither * (a + 33.33) + a * (a + 33.33); let n = (a + d + dither + d) * (a + d); n - n.floor() };
            let [x, y, z] = c.trunc();
            s.img[j] = (F4::new(s.lut[x & 4095], s.lut[y & 4095], s.lut[z & 4095], 0.) + n).bytes() | 0xff000000;
        }
    }
    s.dirty.fill((i32::MAX, 0));
    if top >= bottom { 0 } else { (top << 16 | bottom) as u32 }
}
