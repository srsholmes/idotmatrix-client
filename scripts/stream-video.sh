#!/usr/bin/env bash
# Play a video on an iDotMatrix display by streaming pixels.
#
#   ./scripts/stream-video.sh clip.mp4 [fps] [extra idm stream args...]
#   ./scripts/stream-video.sh clip.mp4 6 --batch 20
#
# Needs ffmpeg. Uses IDOTMATRIX_ADDRESS (or pass -a NAME after fps).
# ffmpeg -re reads at real-time speed; idm drops frames it can't send in time.
set -euo pipefail

video="${1:?usage: stream-video.sh VIDEO [FPS] [idm stream args...]}"
fps="${2:-8}"
shift $(( $# >= 2 ? 2 : 1 ))
size="${IDM_SIZE:-64}"

here="$(cd "$(dirname "$0")/.." && pwd)"
idm="$here/rust-cli/target/release/idm"

ffmpeg -loglevel error -re -i "$video" \
  -vf "fps=$fps,scale=$size:$size:force_original_aspect_ratio=decrease:flags=area,pad=$size:$size:(ow-iw)/2:(oh-ih)/2" \
  -f rawvideo -pix_fmt rgb24 - |
  "$idm" stream --rawvideo --size "$size" --fps "$fps" "$@"
