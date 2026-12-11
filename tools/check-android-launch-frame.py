"""Check a recorded Android cold start for the exact official Breezze mark.

The input is real emulator video; the expected shape is derived from the
owner's original SVG. This does not assert physical-device performance.
"""
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

WIDTH, HEIGHT = 360, 640
TOP, BOTTOM = 96, 544


def polygons():
    svg = ET.parse("public/brand/breezze-symbol-white.svg").getroot()
    shapes = []
    for path in svg.iter("{http://www.w3.org/2000/svg}path"):
        commands = re.findall(r"([MLZ])([^MLZ]*)", path.get("d", ""))
        contour = []
        for command, args in commands:
            if command == "M":
                if contour:
                    raise ValueError("Unclosed official SVG contour")
                contour = [tuple(map(float, args.strip().split(",")))]
            elif command == "L":
                contour.append(tuple(map(float, args.strip().split(","))))
            elif command == "Z":
                shapes.append(contour)
                contour = []
        if contour:
            raise ValueError("Unclosed official SVG contour")
    return shapes


def inside(x, y, contours):
    hit = False
    for contour in contours:
        for (ax, ay), (bx, by) in zip(contour, contour[1:] + contour[:1]):
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                hit = not hit
    return hit


def matching_frame(frame, contours):
    # Exclude the system bars, which are not application branding.
    bright = []
    nonblack = 0
    for y in range(TOP, BOTTOM):
        for x in range(WIDTH):
            value = frame[y * WIDTH + x]
            if value > 180:
                bright.append((x, y))
            if value > 24:
                nonblack += 1
    if not bright or nonblack > 0.045 * WIDTH * (BOTTOM - TOP):
        return False
    x0, x1 = min(x for x, _ in bright), max(x for x, _ in bright)
    y0, y1 = min(y for _, y in bright), max(y for _, y in bright)
    w, h = x1 - x0 + 1, y1 - y0 + 1
    if not 20 <= w <= 110 or not 32 <= h <= 180:
        return False
    if abs(w / h - 222 / 363) > 0.10:
        return False
    if abs((x0 + x1) / 2 - WIDTH / 2) > 8 or abs((y0 + y1) / 2 - HEIGHT / 2) > 12:
        return False
    intersection = union = 0
    for y in range(60):
        for x in range(36):
            expected = inside((x + 0.5) * 222 / 36, (y + 0.5) * 363 / 60, contours)
            actual = frame[(y0 + int((y + 0.5) * h / 60)) * WIDTH + x0 + int((x + 0.5) * w / 36)] > 128
            intersection += expected and actual
            union += expected or actual
    return union > 0 and intersection / union >= 0.80


def main():
    contours = polygons()
    video, output = sys.argv[1:]
    frames = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", video, "-vf", "fps=15,scale=360:640,format=gray",
         "-f", "rawvideo", "-pix_fmt", "gray", "-"],
        stdout=subprocess.PIPE,
    )
    match = None
    index = 0
    with frames.stdout:
        while True:
            frame = frames.stdout.read(WIDTH * HEIGHT)
            if not frame:
                break
            if len(frame) != WIDTH * HEIGHT:
                raise RuntimeError("Truncated decoded video frame")
            if match is None and matching_frame(frame, contours):
                match = frame
                print(f"BREEZZE_ANDROID_LAUNCH PASS frame={index} time={index / 15:.3f}s")
            index += 1
    if frames.wait() != 0:
        raise RuntimeError("Unable to decode emulator recording")
    if match is None:
        raise SystemExit("No centered official white Breezze mark on an OLED black splash was captured")
    with open(output, "wb") as image:
        image.write(f"P5\n{WIDTH} {HEIGHT}\n255\n".encode() + match)


if __name__ == "__main__":
    main()
