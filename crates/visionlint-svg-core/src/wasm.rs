//! A tiny C ABI for the wasm build.
//!
//! No wasm-bindgen: the surface is one function that takes bytes and returns
//! JSON, so hand-rolling it is less machinery than a build step we would have
//! to install everywhere.
//!
//! The returned buffer starts with a 4-byte little-endian length, followed by
//! the UTF-8 JSON. Release it with `vlint_svg_free`.

use std::alloc::{alloc, dealloc, Layout};

/// Parse an SVG and return JSON as a length-prefixed buffer.
///
/// # Safety
/// `ptr` must point to `len` readable bytes.
#[no_mangle]
pub unsafe extern "C" fn vlint_svg_parse(ptr: *const u8, len: usize) -> *mut u8 {
    let data = std::slice::from_raw_parts(ptr, len);

    let json = match crate::parse_svg(data) {
        Ok(tree) => serde_json::to_string(&tree).unwrap_or_else(|e| error_json(&e.to_string())),
        Err(e) => error_json(e.as_str()),
    };

    let bytes = json.into_bytes();
    let total = 4 + bytes.len();
    let layout = match Layout::from_size_align(total, 1) {
        Ok(l) => l,
        Err(_) => return std::ptr::null_mut(),
    };

    let out = alloc(layout);
    if out.is_null() {
        return std::ptr::null_mut();
    }

    std::ptr::copy_nonoverlapping((bytes.len() as u32).to_le_bytes().as_ptr(), out, 4);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out.add(4), bytes.len());
    out
}

/// Parse an SVG with a caller-supplied font, for scripts the bundled face
/// does not cover.
///
/// # Safety
/// `ptr` must point to `len` readable bytes, and `font_ptr` to `font_len`
/// readable bytes.
#[no_mangle]
pub unsafe extern "C" fn vlint_svg_parse_with_font(
    ptr: *const u8,
    len: usize,
    font_ptr: *const u8,
    font_len: usize,
) -> *mut u8 {
    let data = std::slice::from_raw_parts(ptr, len);
    let font = if font_len == 0 {
        None
    } else {
        Some(std::slice::from_raw_parts(font_ptr, font_len))
    };

    let json = match crate::parse_svg_with_font(data, font) {
        Ok(tree) => serde_json::to_string(&tree).unwrap_or_else(|e| error_json(&e.to_string())),
        Err(e) => error_json(e.as_str()),
    };

    let bytes = json.into_bytes();
    let total = 4 + bytes.len();
    let layout = match Layout::from_size_align(total, 1) {
        Ok(l) => l,
        Err(_) => return std::ptr::null_mut(),
    };

    let out = alloc(layout);
    if out.is_null() {
        return std::ptr::null_mut();
    }

    std::ptr::copy_nonoverlapping((bytes.len() as u32).to_le_bytes().as_ptr(), out, 4);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out.add(4), bytes.len());
    out
}

/// Release a buffer returned by `vlint_svg_parse`.
///
/// # Safety
/// `ptr` must come from `vlint_svg_parse` and not have been freed already.
#[no_mangle]
pub unsafe extern "C" fn vlint_svg_free(ptr: *mut u8) {
    if ptr.is_null() {
        return;
    }
    let len = u32::from_le_bytes([*ptr, *ptr.add(1), *ptr.add(2), *ptr.add(3)]) as usize;
    if let Ok(layout) = Layout::from_size_align(4 + len, 1) {
        dealloc(ptr, layout);
    }
}

/// Rasterise an SVG into a length-prefixed RGBA buffer.
///
/// The bytes are `size * size * 4`, row by row, premultiplied — the same
/// layout the canvas API uses.
///
/// # Safety
/// `ptr` must point to `len` readable bytes.
#[no_mangle]
pub unsafe extern "C" fn vlint_svg_raster(ptr: *const u8, len: usize, size: u32) -> *mut u8 {
    let data = std::slice::from_raw_parts(ptr, len);

    let bytes = match crate::rasterize(data, size) {
        Ok(r) => r.data,
        Err(e) => error_json(e.as_str()).into_bytes(),
    };

    let total = 4 + bytes.len();
    let layout = match Layout::from_size_align(total, 1) {
        Ok(l) => l,
        Err(_) => return std::ptr::null_mut(),
    };

    let out = alloc(layout);
    if out.is_null() {
        return std::ptr::null_mut();
    }

    std::ptr::copy_nonoverlapping((bytes.len() as u32).to_le_bytes().as_ptr(), out, 4);
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out.add(4), bytes.len());
    out
}

fn error_json(message: &str) -> String {
    format!("{{\"error\":{}}}", serde_json::to_string(message).unwrap_or_else(|_| "\"unknown\"".into()))
}
