use crate::protocol::types::Color;

pub fn set_pixel(x: u8, y: u8, color: Color) -> Vec<u8> {
    vec![10, 0, 5, 1, 0, color.r, color.g, color.b, x, y]
}

/// One packet painting several pixels the same color: header, one color, then X Y pairs.
pub fn set_pixels(color: Color, coords: &[(u8, u8)]) -> Vec<u8> {
    let len = (8 + 2 * coords.len()) as u16;
    let mut buf = vec![len as u8, (len >> 8) as u8, 5, 1, 0, color.r, color.g, color.b];
    for &(x, y) in coords {
        buf.push(x);
        buf.push(y);
    }
    buf
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_set_pixels_same_color() {
        let color = Color::new(1, 2, 3);
        assert_eq!(
            set_pixels(color, &[(4, 5), (6, 7)]),
            vec![12, 0, 5, 1, 0, 1, 2, 3, 4, 5, 6, 7]
        );
        assert_eq!(set_pixels(color, &[(4, 5)]), set_pixel(4, 5, color));
    }

    #[test]
    fn test_set_pixel() {
        let color = Color::new(0, 255, 0);
        assert_eq!(set_pixel(10, 20, color), vec![10, 0, 5, 1, 0, 0, 255, 0, 10, 20]);
    }
}
