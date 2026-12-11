//! SVG collection for VisionLint.
//!
//! Parses a design into the LayoutTree IR with usvg, so the same rules that
//! judge a web page can judge a vector file.
//!
//! Two things this crate is deliberate about:
//!
//! * **Text is never silently dropped.** usvg removes a `<text>` element
//!   entirely when no font resolves. A dropped text node makes every text
//!   check pass by absence, which reads as "no problems". So the font is
//!   bundled and the resolver ignores what the document asked for.
//! * **Coordinates are in user space.** `abs_bounding_box` is in canvas
//!   pixels, which is not the same thing as the viewBox the designer works
//!   in. Everything here is divided back into user space.

#[cfg(target_arch = "wasm32")]
mod wasm;

use serde::Serialize;

pub const IR_VERSION: u32 = 2;

/// The bundled face. Subset of Inter (SIL OFL 1.1), Latin plus common
/// punctuation — enough to measure most Latin designs reproducibly.
static BUNDLED_FONT: &[u8] = include_bytes!("../fonts/Inter-Regular-Subset.ttf");

const FONT_KEY: usvg::FontKey = usvg::FontKey(1);

/// A resolver that always hands back one face.
///
/// The document may ask for `Helvetica Neue` or `Noto Sans CJK`; we answer with
/// the one face we were given. That keeps text metrics identical on every
/// machine, which is the whole point of a deterministic tool.
pub struct OneFont {
    data: Vec<u8>,
}

impl Default for OneFont {
    fn default() -> Self {
        OneFont { data: BUNDLED_FONT.to_vec() }
    }
}

impl usvg::FontResolver for OneFont {
    fn select_font(&self, _font: &usvg::Font) -> Option<usvg::FontKey> {
        Some(FONT_KEY)
    }

    fn select_fallback(&self, _c: char, _font: &usvg::Font, _used: &[usvg::FontKey]) -> Option<usvg::FontKey> {
        Some(FONT_KEY)
    }

    fn load(&self, _key: usvg::FontKey) -> Option<usvg::FontData> {
        Some(usvg::FontData::new(self.data.clone(), 0))
    }
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrRect {
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: f32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrNode {
    pub index: usize,
    pub id: String,
    pub kind: String,
    pub rect: IrRect,
    pub parent: Option<usize>,
    pub children: Vec<usize>,
    pub z: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<IrColor>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<IrColor>,
    /// 描边宽度(用户空间)。None = 没有描边。
    /// 细笔画在 24px 的格子里等于没有 —— 图标那族规则要看它。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_width: Option<f32>,
    /// 描边颜色。只描边不填色的形状,颜色在这里 —— 色相那族规则要看它。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_color: Option<IrColor>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrCapabilities {
    pub text_metrics: bool,
    pub computed_style: bool,
    pub semantics: bool,
    pub scrollers: bool,
    pub transform: bool,
    pub occlusion: bool,
}

#[derive(Serialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrCanvas {
    pub width: f32,
    pub height: f32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IrTree {
    pub version: u32,
    pub channel: String,
    pub canvas: IrCanvas,
    pub capabilities: IrCapabilities,
    pub nodes: Vec<IrNode>,
}

/// Parse an SVG document and return the IR, measuring text with the bundled
/// face.
pub fn parse_svg(data: &[u8]) -> Result<IrTree, String> {
    parse_svg_with_font(data, None)
}

/// Parse an SVG document, measuring text with a given font.
///
/// The bundled face is Latin only, so Chinese or Japanese text would be
/// measured as empty boxes without this. Pass the bytes of a font that
/// covers the script you care about.
pub fn parse_svg_with_font(data: &[u8], font: Option<&[u8]>) -> Result<IrTree, String> {
    let opt = usvg::Options::default();
    let resolver = OneFont {
        data: font.map(|f| f.to_vec()).unwrap_or_else(|| BUNDLED_FONT.to_vec()),
    };
    let resolvers = usvg::Resolvers {
        font: &resolver,
        ..usvg::Resolvers::default()
    };

    let tree = usvg::Tree::from_data(data, &opt, &resolvers).map_err(|e| format!("SVG 解析失败:{e}"))?;
    Ok(extract(&tree))
}

/// Turn a parsed tree into the IR.
pub fn extract(tree: &usvg::Tree) -> IrTree {
    // The root transform is the viewBox -> viewport mapping. Dividing by it
    // puts every coordinate back into the space the designer works in.
    let root = tree.root().abs_transform();
    let sx = if root.sx != 0.0 { root.sx } else { 1.0 };
    let sy = if root.sy != 0.0 { root.sy } else { 1.0 };

    let size = tree.size();

    let mut nodes: Vec<IrNode> = Vec::new();
    let mut z = 0usize;

    // The root group is the document itself, not a design element.
    for child in tree.root().children() {
        walk(child, None, &mut nodes, &mut z, sx, sy);
    }

    IrTree {
        version: IR_VERSION,
        channel: "svg".to_string(),
        canvas: IrCanvas {
            width: size.width() / sx,
            height: size.height() / sy,
        },
        capabilities: IrCapabilities {
            text_metrics: true,
            computed_style: true,
            semantics: false,
            // A vector design has no scroll containers; the canvas is the bound.
            scrollers: true,
            transform: true,
            occlusion: true,
        },
        nodes,
    }
}

fn walk(
    node: &usvg::Node,
    parent: Option<usize>,
    out: &mut Vec<IrNode>,
    z: &mut usize,
    sx: f32,
    sy: f32,
) {
    let index = out.len();
    let my_z = *z;
    *z += 1;

    match node {
        usvg::Node::Group(group) => {
            out.push(IrNode {
                index,
                id: group.id().to_string(),
                kind: "group".to_string(),
                rect: IrRect { x: 0.0, y: 0.0, width: 0.0, height: 0.0 },
                parent,
                children: Vec::new(),
                z: my_z,
                text: None,
                color: None,
                background: None,
                stroke_width: None,
                stroke_color: None,
            });
            for child in group.children() {
                walk(child, Some(index), out, z, sx, sy);
            }
        }
        usvg::Node::Path(path) => {
            let Some(bbox) = path.abs_stroke_bounding_box() else {
                return;
            };
            let fill = path.fill().and_then(|f| match f.paint() {
                usvg::Paint::Color(c) => Some(IrColor {
                    r: c.red,
                    g: c.green,
                    b: c.blue,
                    a: f.opacity().to_u8() as f32 / 255.0,
                }),
                _ => None,
            });
            out.push(IrNode {
                index,
                id: path.id().to_string(),
                kind: "path".to_string(),
                rect: to_user_space(bbox, sx, sy),
                parent,
                children: Vec::new(),
                z: my_z,
                text: None,
                color: None,
                background: fill,
                // 描边宽度也量 —— 细笔画是「缩到 24px 就没了」的主因
                stroke_width: path.stroke().map(|s| s.width().get() / sx),
                stroke_color: path.stroke().and_then(|s| match s.paint() {
                    usvg::Paint::Color(c) => Some(IrColor {
                        r: c.red,
                        g: c.green,
                        b: c.blue,
                        a: s.opacity().to_u8() as f32 / 255.0,
                    }),
                    _ => None,
                }),
            });
        }
        usvg::Node::Image(image) => {
            let bbox = image.abs_bounding_box();
            out.push(IrNode {
                index,
                id: image.id().to_string(),
                kind: "image".to_string(),
                rect: to_user_space(bbox, sx, sy),
                parent,
                children: Vec::new(),
                z: my_z,
                text: None,
                color: None,
                background: None,
                stroke_width: None,
                stroke_color: None,
            });
        }
        usvg::Node::Text(text) => {
            let bbox = text.abs_stroke_bounding_box();
            let content: String = text.chunks().iter().map(|c| c.text()).collect();
            let fill = first_fill(text.flattened());
            out.push(IrNode {
                index,
                id: text.id().to_string(),
                kind: "text".to_string(),
                rect: to_user_space(bbox, sx, sy),
                parent,
                children: Vec::new(),
                z: my_z,
                text: Some(content),
                color: fill,
                background: None,
                stroke_width: None,
                stroke_color: None,
            });
        }
    }

    if let Some(p) = parent {
        if let Some(parent_node) = out.get_mut(p) {
            parent_node.children.push(index);
        }
    }
}

fn to_user_space(bbox: usvg::tiny_skia_path::Rect, sx: f32, sy: f32) -> IrRect {
    IrRect {
        x: bbox.left() / sx,
        y: bbox.top() / sy,
        width: bbox.width() / sx,
        height: bbox.height() / sy,
    }
}

/// The fill of the first coloured shape in a group.
///
/// usvg turns text into glyph outlines, so the text's own colour lives on
/// those outlines rather than on the text node.
fn first_fill(group: &usvg::Group) -> Option<IrColor> {
    for child in group.children() {
        if let usvg::Node::Path(path) = child {
            if let Some(color) = path.fill().and_then(|f| match f.paint() {
                usvg::Paint::Color(c) => Some(IrColor {
                    r: c.red,
                    g: c.green,
                    b: c.blue,
                    a: f.opacity().to_u8() as f32 / 255.0,
                }),
                _ => None,
            }) {
                return Some(color);
            }
        }
    }
    None
}
