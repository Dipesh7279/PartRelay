"""Render submission files from images and timings captured by Chromium."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


PACKAGE = Path("output/shortlisting")
SHOTS = PACKAGE / "screenshots"
PDF = Path("output/pdf/partrelay-shortlisting.pdf")
VIDEO = PACKAGE / "partrelay-walkthrough.mp4"
FONTS = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
INK = "#142F30"
ACCENT = "#076B57"
MINT = "#9DE2CC"
TEXT = "#304D4D"
PALE = "#ECF6F1"


def measured_times():
    data = json.loads((PACKAGE / "demo-measurements.json").read_text(encoding="utf-8"))
    times = tuple(f"{data[key] * 60:.1f} s" for key in (
        "usableOfferMinutes", "handoffMinutes", "receiptMinutes", "restartMinutes",
    ))
    return times, data["baseline_hours"], data["downtime_hourly_cost"]


def make_pdf():
    from reportlab.lib.colors import HexColor
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.utils import ImageReader
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen.canvas import Canvas

    times, baseline, cost = measured_times()
    PDF.parent.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont("Face", str(FONTS / "segoeui.ttf")))
    pdfmetrics.registerFont(TTFont("Bold", str(FONTS / "segoeuib.ttf")))
    pdf = Canvas(str(PDF), pagesize=A4)
    pdf.setTitle("PartRelay | The Missing Spare Part")
    pdf.setSubject("Nagpur Metro hackathon shortlisting summary")
    width, height = A4
    margin = 39
    interior = width - 2 * margin

    def box(x, y, w, h, color, radius=0):
        pdf.setFillColor(HexColor(color))
        pdf.roundRect(x, y, w, h, radius, fill=1, stroke=0)

    def text(value, x, y, size, color=INK, face="Face"):
        pdf.setFillColor(HexColor(color))
        pdf.setFont(face, size)
        pdf.drawString(x, y, value)

    def paragraph(value, x, y, line_width, size=10.4, leading=15.2):
        line = ""
        for word in value.split():
            candidate = (line + " " + word).strip()
            if pdfmetrics.stringWidth(candidate, "Face", size) > line_width:
                text(line, x, y, size, TEXT)
                y -= leading
                line = word
            else:
                line = candidate
        if line:
            text(line, x, y, size, TEXT)

    box(0, 0, width, height, "#FCFEFD")
    box(0, 689, width, height - 689, INK)
    box(margin, 806, 27, 4, MINT, 2)
    text("NAGPUR METRO HACKATHON  /  PROBLEM 2", margin + 37, 804, 9.5, MINT, "Bold")
    text("PartRelay", margin, 749, 42, "#FFFFFF", "Bold")
    text("Find the right spare, even before it is listed.", margin, 716, 14, "#E4F6EE", "Bold")

    text("A local shelf can hold the answer", margin, 656, 16, INK, "Bold")
    paragraph("When a stopped line needs a part missing from shared stock, the factory asks an opted-in supplier in the same cluster. The supplier checks the exact identifier and sends a private offer. The factory reserves the full quantity and tracks it through receipt.", margin, 635, interior)

    shot = Image.open(SHOTS / "04-private-offer.png").convert("RGB")
    cropped = shot.crop((267, 314, 1253, 654))
    image_height = interior * cropped.height / cropped.width
    pdf.drawImage(ImageReader(cropped), margin, 390, interior, image_height, mask="auto")
    text("Factory view from the simulation. A local shelf check found four pieces and produced a request-only offer.", margin, 373, 9, TEXT)

    text("Simulated digital workflow timings", margin, 344, 15, INK, "Bold")
    gap = 9
    cell = (interior - 3 * gap) / 4
    for i, (title, value) in enumerate(zip(("First usable offer", "Handoff", "Receipt", "Restart"), times)):
        x = margin + i * (cell + gap)
        box(x, 273, cell, 54, PALE, 7)
        text(value, x + 13, 296, 19, ACCENT, "Bold")
        text(title, x + 13, 282, 9.2, TEXT)
    paragraph(f"One automated run with fictional organizations. Illustrative cost = max(0, assumed {baseline:g} h minus receipt hours) × INR {cost:,.0f}/h. Physical verification, transport and actual savings require pilot measurement.", margin, 254, interior, 10.1, 14)

    text("Pilot in MIDC Hingna", margin, 201, 15, INK, "Bold")
    paragraph("Recruit five consenting organizations and name a stock verifier at each site. Onboard by spreadsheet or manual entry, then enable targeted shelf checks for willing suppliers. Compare time to first usable offer and receipt with a documented historical baseline.", margin, 179, interior)
    paragraph("Use the pilot results to decide whether to expand to Butibori and MIHAN. Record production restart separately from part receipt.", margin, 123, interior)
    box(margin, 66, interior, 1, "#D7E7E1")
    text("PARTRELAY  /  THE MISSING SPARE PART", margin, 44, 8.5, ACCENT, "Bold")
    text("CONTROLLED SIMULATION", width - margin - 110, 44, 8.5, TEXT, "Bold")
    pdf.showPage()
    pdf.save()


def make_video():
    import imageio_ffmpeg

    times, baseline, cost = measured_times()
    scenes = [
        (10, "01-no-listing", "An exact spare is missing from shared stock",
         "A fictional Hingna factory requests four pieces for its stopped line."),
        (10, "02-invitation", "Ask an opted-in supplier nearby",
         "Deccan selects Vidarbha Toolworks and sends an in-app shelf check."),
        (14, "03-supplier-shelf", "The shelf check finds four pieces",
         "The supplier verifies the exact part and prepares a private offer for Deccan."),
        (12, "04-private-offer", "A confirmed offer reaches the factory",
         "The offer appears automatically and is visible to the requesting factory."),
        (9, "05-reservation", "Reserve the whole requirement",
         "PartRelay holds all four pieces in a single stock transaction."),
        (9, "06-handoff", "Record the supplier handoff",
         "Vidarbha marks the reservation ready and records collection."),
        (10, "07-receipt", "Confirm full receipt",
         "The factory records receipt. Production restart remains a separate action."),
        (8, "07b-restart", "Record production restart separately",
         "Only record restart when production resumes. The simulation records a separate event."),
        (10, "08-impact", "Measure the digital workflow",
         f"Simulation: usable offer {times[0]} | handoff {times[1]} | receipt {times[2]} | restart {times[3]}."),
        (6, "support-spreadsheet-import", "Supporting proof: imperfect spreadsheets",
         "CSV and XLSX preview flags invalid and duplicate rows while preserving valid records."),
        (6, "support-technical-verification", "Supporting proof: technical verification",
         "Uncertain identifiers require documented human review; known conflicts block reservation."),
        (6, "support-handoff-recovery", "Supporting proof: recover after a failed handoff",
         "Linked recovery preserves the original timeline. A separate InnoDB race allowed one hold and one conflict."),
    ]
    recordings = json.loads(Path("test-results/partrelay-walkthrough-frames.json").read_text(encoding="utf-8"))
    regular = str(FONTS / "segoeui.ttf")
    bold = str(FONTS / "segoeuib.ttf")
    with TemporaryDirectory(prefix="partrelay-video-") as temp:
        root = Path(temp)
        frame_rate = 24
        frame_number = 0
        for index, (seconds, image, title, description) in enumerate(scenes):
            frame = Image.new("RGB", (1600, 1040), INK)
            draw = ImageDraw.Draw(frame)
            draw.text((52, 373), f"{index + 1:02}", font=ImageFont.truetype(bold, 58), fill=MINT)
            draw.text((208, 32), "PARTRELAY  /  CONTROLLED SIMULATION", font=ImageFont.truetype(bold, 22), fill=MINT)
            draw.text((208, 65), title, font=ImageFont.truetype(bold, 42), fill="white")
            y = 127
            caption_y = y + 800 + 9
            draw.rectangle((208, caption_y, 1488, caption_y + 79), fill=ACCENT)
            caption_font = ImageFont.truetype(bold, 22)
            line = ""
            offset = caption_y + 8
            for word in description.split():
                candidate = (line + " " + word).strip()
                if draw.textlength(candidate, font=caption_font) > 1238:
                    draw.text((229, offset), line, font=caption_font, fill="white")
                    offset += 27
                    line = word
                else:
                    line = candidate
            draw.text((229, offset), line, font=caption_font, fill="white")
            if image == "08-impact":
                draw.text((229, caption_y + 44), f"Hypothetical comparison uses a {baseline:g}-hour baseline and INR {cost:,.0f}/hour.",
                          font=ImageFont.truetype(regular, 18), fill="#E0F5EC")
            captures = recordings.get(image, [])
            if not captures and not image.startswith("support-"):
                raise ValueError(f"No live browser frames were captured for {image}.")
            stage_frames = seconds * frame_rate
            motion_frames = round(min(seconds * 0.68, max(2, len(captures) * 0.23)) * frame_rate) if captures else 0
            for number, source in enumerate([*captures, SHOTS / f"{image}.png"]):
                shot = Image.open(source).convert("RGB")
                shot.thumbnail((1280, 800), Image.Resampling.LANCZOS)
                frame.paste(shot, (208, y))
                still = root / f"scene-{index}-{number}.jpg"
                frame.save(still, quality=93)
                repeats = (round((number + 1) * motion_frames / len(captures))
                           - round(number * motion_frames / len(captures))) if number < len(captures) else stage_frames - motion_frames
                for _ in range(repeats):
                    target = root / f"timeline-{frame_number:04d}.jpg"
                    try:
                        os.link(still, target)
                    except OSError:
                        shutil.copyfile(still, target)
                    frame_number += 1
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
                        "-framerate", str(frame_rate), "-i", str(root / "timeline-%04d.jpg"), "-c:v", "libx264",
                        "-threads", "4", "-pix_fmt", "yuv420p", "-crf", "22", "-movflags", "+faststart",
                        str(VIDEO.resolve())], check=True)
    elapsed = 0
    storyboard = ["# PartRelay recorded walkthrough", "", f"**{sum(scene[0] for scene in scenes)} seconds.** Captioned Chromium recording and supporting test screenshots. All organizations, physical actions and cost assumptions are fictional. Timings measure the digital simulation.", "", "| Time | Screenshot | What to highlight |", "| --- | --- | --- |"]
    for seconds, image, title, description in scenes:
        end = elapsed + seconds
        timestamp = lambda value: f"{value // 60}:{value % 60:02}"
        escaped = description.replace("|", "\\|")
        storyboard.append(f"| {timestamp(elapsed)}–{timestamp(end)} | [{title}](screenshots/{image}.png) | {escaped} |")
        elapsed = end
    storyboard += ["", "[Recorded event timings](demo-measurements.json) · [Two-minute live fallback](../../docs/demo-script.md)", ""]
    (PACKAGE / "storyboard.md").write_text("\n".join(storyboard), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("format", choices=("pdf", "video"))
    job = parser.parse_args().format
    (make_pdf if job == "pdf" else make_video)()
