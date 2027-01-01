//! Four floats at once: one RGBA texel of the shaders.
use core::arch::wasm32::*;
use core::ops::*;

#[derive(Clone, Copy)]
#[repr(transparent)]
pub struct F4(pub v128);

impl F4 {
    pub const ZERO: F4 = F4(f32x4(0., 0., 0., 0.));
    #[inline(always)] pub fn new(a: f32, b: f32, c: f32, d: f32) -> F4 { F4(f32x4(a, b, c, d)) }
    #[inline(always)] pub fn all(a: f32) -> F4 { F4(f32x4_splat(a)) }
    #[inline(always)] pub fn x(self) -> f32 { f32x4_extract_lane::<0>(self.0) }
    #[inline(always)] pub fn y(self) -> f32 { f32x4_extract_lane::<1>(self.0) }
    #[inline(always)] pub fn z(self) -> f32 { f32x4_extract_lane::<2>(self.0) }
    #[inline(always)] pub fn w(self) -> f32 { f32x4_extract_lane::<3>(self.0) }
    #[inline(always)] pub fn min(self, o: F4) -> F4 { F4(f32x4_pmin(self.0, o.0)) }
    #[inline(always)] pub fn max(self, o: F4) -> F4 { F4(f32x4_pmax(self.0, o.0)) }
    #[inline(always)] pub fn abs(self) -> F4 { F4(f32x4_abs(self.0)) }
    #[inline(always)] pub fn sqrt(self) -> F4 { F4(f32x4_sqrt(self.0)) }
    /// 0 where it is not clearly more than nothing. Also ends NaN, and the denormals that slow a processor down a hundredfold.
    #[inline(always)] pub fn some(self) -> F4 { F4(v128_and(self.0, f32x4_gt(self.0, f32x4_splat(1e-20)))) }
    /// smallest of the four
    #[inline(always)] pub fn least(self) -> f32 {
        let a = self.min(F4(i32x4_shuffle::<2, 3, 0, 1>(self.0, self.0)));
        a.min(F4(i32x4_shuffle::<1, 0, 3, 2>(a.0, a.0))).x()
    }
    /// adds up to something infinite, not a number or absurd
    #[inline(always)] pub fn bad(self) -> bool { !((self.x() + self.y() + self.z() + self.w()).abs() < 1e6) }
    /// the first three as whole numbers
    #[inline(always)] pub fn trunc(self) -> [usize; 3] { let i = i32x4_trunc_sat_f32x4(self.0); [i32x4_extract_lane::<0>(i) as usize, i32x4_extract_lane::<1>(i) as usize, i32x4_extract_lane::<2>(i) as usize] }
    /// four bytes, 0 to 255
    #[inline(always)] pub fn bytes(self) -> u32 { let i = i32x4_trunc_sat_f32x4(self.0); let i = i16x8_narrow_i32x4(i, i); i32x4_extract_lane::<0>(u8x16_narrow_i16x8(i, i)) as u32 }
    /// 1 where self <= o, else 0
    #[inline(always)] pub fn below(self, o: F4) -> F4 { F4(v128_and(f32x4_le(self.0, o.0), f32x4_splat(1.))) }
    #[inline(always)] pub fn is_zero(self) -> bool { !v128_any_true(self.0) }
    /// flips the sign wherever `s` is negative
    #[inline(always)] pub fn signed(self, s: F4) -> F4 { F4(v128_xor(self.0, v128_and(s.0, f32x4_splat(-0.)))) }
    #[inline(always)] pub fn mix(self, o: F4, t: f32) -> F4 { self + (o - self) * t }
    /// self where z is zero, else o
    #[inline(always)] pub fn where_zero(self, z: F4, o: F4) -> F4 { F4(v128_bitselect(self.0, o.0, f32x4_eq(z.0, f32x4_splat(0.)))) }
    pub fn ln(self) -> F4 {
        let e = F4(f32x4_convert_i32x4(i32x4_sub(i32x4_shr(self.0, 23), i32x4_splat(127))));
        let m = F4(v128_or(v128_and(self.0, i32x4_splat(0x7fffff)), i32x4_splat(0x3f800000)));
        let s = (m - F4::all(1.)) / (m + 1.);
        let q = s * s;
        e * core::f32::consts::LN_2 + s * 2. * ((((q * 0.1111 + F4::all(0.142857)) * q + F4::all(0.2)) * q + F4::all(0.333333)) * q + F4::all(1.))
    }
    pub fn exp(self) -> F4 {
        let x = F4(f32x4_pmax(f32x4_splat(-80.), f32x4_pmin(f32x4_splat(80.), self.0))) * core::f32::consts::LOG2_E;
        let i = f32x4_floor(x.0);
        let f = x - F4(i);
        let p = ((((f * 0.0018775767 + F4::all(0.0089893397)) * f + F4::all(0.0558263180)) * f + F4::all(0.2401536147)) * f
            + F4::all(0.6931530732)) * f + F4::all(0.9999999403);
        F4(f32x4_mul(p.0, i32x4_shl(i32x4_add(i32x4_trunc_sat_f32x4(i), i32x4_splat(127)), 23)))
    }
}
macro_rules! op { ($t:ident,$f:ident,$i:ident) => {
    impl $t for F4 { type Output = F4; #[inline(always)] fn $f(self, o: F4) -> F4 { F4($i(self.0, o.0)) } }
    impl $t<f32> for F4 { type Output = F4; #[inline(always)] fn $f(self, o: f32) -> F4 { F4($i(self.0, f32x4_splat(o))) } }
} }
op!(Add, add, f32x4_add); op!(Sub, sub, f32x4_sub); op!(Mul, mul, f32x4_mul); op!(Div, div, f32x4_div);
impl AddAssign for F4 { #[inline(always)] fn add_assign(&mut self, o: F4) { *self = *self + o } }
impl SubAssign for F4 { #[inline(always)] fn sub_assign(&mut self, o: F4) { *self = *self - o } }

// f32::min and max compile to jumps, which a processor cannot foresee in an inner loop; these do not.
#[inline(always)] pub fn fmin(a: f32, b: f32) -> f32 { F4::all(a).min(F4::all(b)).x() }
#[inline(always)] pub fn fmax(a: f32, b: f32) -> f32 { F4::all(a).max(F4::all(b)).x() }

pub fn hash(x: f32, y: f32) -> f32 {
    let f = |v: f32| v - v.floor();
    let (a, b, c) = (f(x * 0.1031), f(y * 0.1031), f(x * 0.1031));
    let d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    f((a + d + b + d) * (c + d))
}
pub fn noise(x: f32, y: f32) -> f32 {
    let (i, j) = (x.floor(), y.floor());
    let q = |f: f32| f * f * f * (f * (f * 6. - 15.) + 10.);
    let (u, v) = (q(x - i), q(y - j));
    let (a, b, c, d) = (hash(i, j), hash(i + 1., j), hash(i, j + 1.), hash(i + 1., j + 1.));
    let t = a + (b - a) * u;
    t + (c + (d - c) * u - t) * v
}
pub fn smooth(a: f32, b: f32, x: f32) -> f32 { let t = fmin(fmax((x - a) / (b - a), 0.), 1.); t * t * (3. - 2. * t) }
