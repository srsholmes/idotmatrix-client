//! Line-based pixel streaming protocol (pure logic, no I/O).
//!
//! `idm stream` stays connected and reads one command per line from stdin:
//!
//! ```text
//! px X Y RRGGBB [X Y RRGGBB ...]   set one or more pixels
//! fill RRGGBB                      fill the whole screen
//! clear                            same as `fill 000000`
//! frame PATH                       load an image, resize to the display, send only changed pixels
//! raw HEX                          a full frame as SIZE*SIZE*3 hex bytes (row-major RGB), diffed
//! sleep MS                         pause
//! # comment / blank line           ignored
//! ```
//!
//! A `Canvas` remembers what is on the display so frames only send the pixels
//! that changed since the last one.

use crate::protocol::types::Color;

#[derive(Debug, Clone, PartialEq)]
pub enum StreamCmd {
    Pixels(Vec<(u8, u8, [u8; 3])>),
    Fill([u8; 3]),
    Frame(String),
    Raw(Vec<u8>),
    Sleep(u64),
}

fn parse_hex_color(s: &str) -> Result<[u8; 3], String> {
    let s = s.trim_start_matches('#');
    if s.len() != 6 || !s.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("invalid color '{}', expected RRGGBB", s));
    }
    let c = Color::from_hex(s);
    Ok([c.r, c.g, c.b])
}

fn parse_hex_bytes(s: &str) -> Result<Vec<u8>, String> {
    if s.len() % 2 != 0 {
        return Err("raw frame hex has odd length".into());
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(|_| "raw frame has invalid hex".to_string()))
        .collect()
}

/// Parse one input line. Returns `Ok(None)` for blank lines and comments.
pub fn parse_line(line: &str, size: u32) -> Result<Option<StreamCmd>, String> {
    let line = line.trim();
    if line.is_empty() || line.starts_with('#') {
        return Ok(None);
    }
    let (cmd, rest) = match line.split_once(char::is_whitespace) {
        Some((c, r)) => (c, r.trim()),
        None => (line, ""),
    };
    match cmd {
        "px" => {
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if parts.is_empty() || parts.len() % 3 != 0 {
                return Err("px expects groups of: X Y RRGGBB".into());
            }
            let mut pixels = Vec::with_capacity(parts.len() / 3);
            for g in parts.chunks(3) {
                let x: u32 = g[0].parse().map_err(|_| format!("invalid x '{}'", g[0]))?;
                let y: u32 = g[1].parse().map_err(|_| format!("invalid y '{}'", g[1]))?;
                if x >= size || y >= size {
                    return Err(format!("pixel ({}, {}) out of range for {}x{}", x, y, size, size));
                }
                pixels.push((x as u8, y as u8, parse_hex_color(g[2])?));
            }
            Ok(Some(StreamCmd::Pixels(pixels)))
        }
        "fill" => Ok(Some(StreamCmd::Fill(parse_hex_color(rest)?))),
        "clear" => Ok(Some(StreamCmd::Fill([0, 0, 0]))),
        "frame" => {
            if rest.is_empty() {
                return Err("frame expects a file path".into());
            }
            Ok(Some(StreamCmd::Frame(rest.to_string())))
        }
        "raw" => {
            let bytes = parse_hex_bytes(rest)?;
            let expected = (size * size * 3) as usize;
            if bytes.len() != expected {
                return Err(format!(
                    "raw frame is {} bytes, expected {} ({}x{}x3)",
                    bytes.len(),
                    expected,
                    size,
                    size
                ));
            }
            Ok(Some(StreamCmd::Raw(bytes)))
        }
        "sleep" => {
            let ms = rest.parse().map_err(|_| format!("invalid sleep '{}'", rest))?;
            Ok(Some(StreamCmd::Sleep(ms)))
        }
        other => Err(format!("unknown command '{}'", other)),
    }
}

/// What the display is believed to show. `None` = unknown (send unconditionally).
pub struct Canvas {
    size: u32,
    pixels: Vec<Option<[u8; 3]>>,
}

impl Canvas {
    pub fn new(size: u32) -> Self {
        Self { size, pixels: vec![None; (size * size) as usize] }
    }

    pub fn fill(&mut self, rgb: [u8; 3]) {
        self.pixels.iter_mut().for_each(|p| *p = Some(rgb));
    }

    /// Keep only pixels that differ from the canvas, and record them.
    pub fn diff_pixels(&mut self, pixels: &[(u8, u8, [u8; 3])]) -> Vec<(u8, u8, [u8; 3])> {
        let mut changed = Vec::new();
        for &(x, y, rgb) in pixels {
            let i = (y as u32 * self.size + x as u32) as usize;
            if self.pixels[i] != Some(rgb) {
                self.pixels[i] = Some(rgb);
                changed.push((x, y, rgb));
            }
        }
        changed
    }

    /// Diff a full row-major RGB frame (`size*size*3` bytes) against the canvas.
    pub fn diff_frame(&mut self, rgb: &[u8]) -> Vec<(u8, u8, [u8; 3])> {
        let all: Vec<(u8, u8, [u8; 3])> = rgb
            .chunks_exact(3)
            .enumerate()
            .map(|(i, p)| {
                let i = i as u32;
                ((i % self.size) as u8, (i / self.size) as u8, [p[0], p[1], p[2]])
            })
            .collect();
        self.diff_pixels(&all)
    }
}

/// Load an image file, resize (nearest neighbour, keeps pixel art crisp) to
/// `size`x`size`, composite transparency over black, and return row-major RGB.
pub fn load_frame(path: &str, size: u32) -> Result<Vec<u8>, String> {
    let img = image::open(path).map_err(|e| format!("cannot open '{}': {}", path, e))?;
    let img = img.resize_exact(size, size, image::imageops::FilterType::Nearest).to_rgba8();
    Ok(img
        .pixels()
        .flat_map(|p| {
            let a = p[3] as u16;
            [p[0], p[1], p[2]].map(|c| ((c as u16 * a) / 255) as u8)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pixels() {
        assert_eq!(
            parse_line("px 1 2 ff0000 3 4 #00ff00", 64).unwrap(),
            Some(StreamCmd::Pixels(vec![(1, 2, [255, 0, 0]), (3, 4, [0, 255, 0])]))
        );
    }

    #[test]
    fn rejects_bad_input() {
        assert!(parse_line("px 64 0 ff0000", 64).is_err());
        assert!(parse_line("px 1 2", 64).is_err());
        assert!(parse_line("fill red", 64).is_err());
        assert!(parse_line("raw 0000", 2).is_err());
        assert!(parse_line("dance", 64).is_err());
    }

    #[test]
    fn ignores_comments_and_blanks() {
        assert_eq!(parse_line("   ", 64).unwrap(), None);
        assert_eq!(parse_line("# hi", 64).unwrap(), None);
    }

    #[test]
    fn parses_fill_clear_sleep_frame_raw() {
        assert_eq!(parse_line("fill 0a0b0c", 64).unwrap(), Some(StreamCmd::Fill([10, 11, 12])));
        assert_eq!(parse_line("clear", 64).unwrap(), Some(StreamCmd::Fill([0, 0, 0])));
        assert_eq!(parse_line("sleep 250", 64).unwrap(), Some(StreamCmd::Sleep(250)));
        assert_eq!(
            parse_line("frame /tmp/a b.png", 64).unwrap(),
            Some(StreamCmd::Frame("/tmp/a b.png".into()))
        );
        assert_eq!(
            parse_line("raw 010203040506070809", 1).unwrap_err(),
            "raw frame is 9 bytes, expected 3 (1x1x3)"
        );
        assert_eq!(parse_line("raw 010203", 1).unwrap(), Some(StreamCmd::Raw(vec![1, 2, 3])));
    }

    #[test]
    fn canvas_sends_only_changes() {
        let mut c = Canvas::new(2);
        // Unknown canvas: every pixel is sent.
        let f1 = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4];
        assert_eq!(c.diff_frame(&f1).len(), 4);
        // Same frame again: nothing to send.
        assert!(c.diff_frame(&f1).is_empty());
        // One pixel changed at (1, 1).
        let mut f2 = f1;
        f2[9..12].copy_from_slice(&[9, 9, 9]);
        assert_eq!(c.diff_frame(&f2), vec![(1, 1, [9, 9, 9])]);
    }

    #[test]
    fn fill_makes_canvas_known() {
        let mut c = Canvas::new(2);
        c.fill([0, 0, 0]);
        assert!(c.diff_pixels(&[(0, 0, [0, 0, 0])]).is_empty());
        assert_eq!(c.diff_pixels(&[(1, 0, [5, 5, 5])]), vec![(1, 0, [5, 5, 5])]);
    }
}
