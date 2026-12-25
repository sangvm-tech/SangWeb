"""Private file store. Never pass a client-supplied path to a subprocess."""

from .core import *
from io import BytesIO
import subprocess, tempfile, html, zipfile, shutil, math, struct

EXT = {
    "txt": "text",
    "md": "text",
    "csv": "text",
    "json": "text",
    "srt": "text",
    "svg": "design",
    "pdf": "document",
    "pptx": "document",
    "docx": "document",
    "xlsx": "document",
    "jpeg": "image",
    "jpg": "image",
    "png": "image",
    "webp": "image",
    "mp4": "video",
    "mov": "video",
    "webm": "video",
    "mkv": "video",
    "stl": "cad",
    "3mf": "cad",
    "step": "cad",
    "scad": "cad",
    "zip": "archive",
}


def path(space, sha):
    check(re.fullmatch("[a-f0-9]{64}", sha), "Sai mã băm")
    return HOME / "files" / key(space) / sha


def verify(db, i):
    x = db.get("assets", i)
    file = path(db.s, x["sha"])
    return file.is_file() and file.stat().st_size == x["size"] > 0 and digest(file.read_bytes()) == x["sha"]


def cmd(args, timeout=90):
    proc = subprocess.run(
        args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout
    )
    check(proc.returncode == 0, "Công cụ không xử lý được tệp · " + args[0])
    return proc.stdout


def probe(p):
    info = json.loads(
        cmd(
            [
                "ffprobe",
                "-v",
                "error",
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov,matroska,webm",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(p),
            ]
        )
    )
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    check(video and float(info["format"]["duration"]) > 0, "Tệp không có hình ảnh")
    return dict(
        width=video["width"],
        height=video["height"],
        duration=float(info["format"]["duration"]),
        audio=any(s["codec_type"] == "audio" for s in info["streams"]),
    )


def inspect(f, ext):
    if EXT[ext] == "video":
        return "", probe(f)
    if EXT[ext] == "text":
        return f.read_text(encoding="utf-8-sig")[:50000], {}
    if ext in ("png", "jpg", "jpeg", "webp"):
        from PIL import Image

        with Image.open(f) as img:
            check(img.width * img.height <= 35000000, "Ảnh quá lớn")
            size = img.size
            img.verify()
        value = ""
        if shutil.which("tesseract"):
            try:
                value = cmd(
                    ["tesseract", str(f), "stdout", "-l", os.getenv("OCR_LANG", "eng")], 30
                ).decode()[:12000]
            except (Problem, subprocess.TimeoutExpired):
                pass
        return value, dict(width=size[0], height=size[1], ocr=bool(value))
    if ext == "pdf":
        import fitz

        with fitz.open(f, filetype="pdf") as doc:
            return "\n".join(doc[i].get_text() for i in range(min(len(doc), 80)))[:50000], dict(
                pages=len(doc)
            )
    if ext in ("pptx", "xlsx", "docx", "3mf", "zip"):
        from xml.etree import ElementTree

        with zipfile.ZipFile(f) as z:
            check(
                sum(e.file_size for e in z.infolist()) < 80000000 and len(z.namelist()) < 5000,
                "Gói nén quá lớn",
            )
            words = []
            for item in z.namelist():
                if item.endswith(".xml") and item.startswith(
                    ("word/document", "xl/sharedStrings", "xl/worksheets/sheet", "ppt/slides/slide")
                ):
                    root = ElementTree.fromstring(z.read(item))
                    words.extend(
                        e.text for e in root.iter() if e.text and e.tag.split("}")[-1] in ("t", "v")
                    )
            return " ".join(words)[:50000], {"entries": len(z.namelist())}
    return "", {}


def put(db, name, data, project="", rights=False, source="", client="", brand="", internal=False):
    name = Path(text(name, 230)).name
    ext = name.split(".")[-1].lower()
    check(ext in EXT and 0 < len(data) <= 256 * 1024 * 1024, "Định dạng chưa hỗ trợ hoặc quá 256 MiB")
    if project:
        p = db.get("projects", project)
        client = p["client"]
        brand = p["brand"]
    sha = digest(data)
    f = path(db.s, sha)
    f.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not f.exists():
        tmp = f.with_name(uid())
        tmp.write_bytes(data)
        tmp.replace(f)
    extracted, meta = inspect(f, ext)
    duplicates = []
    if not internal:
        if ext in ("png", "jpg", "jpeg", "webp"):
            from PIL import Image

            with Image.open(f) as src:
                values = list(src.convert("L").resize((9, 8)).get_flattened_data())
            meta["dhash"] = format(
                sum(
                    1 << (8 * y + x)
                    for y in range(8)
                    for x in range(8)
                    if values[9 * y + x] > values[9 * y + x + 1]
                ),
                "016x",
            )
        for a in db.all("assets", project):
            if a["project"] != project or a.get("internal") or a["client"] != client or a["brand"] != brand:
                continue
            old = a["meta"].get("dhash")
            if a["sha"] == sha:
                duplicates.append(dict(id=a["id"], match="Trùng nội dung"))
            elif old and meta.get("dhash") and (int(old, 16) ^ int(meta["dhash"], 16)).bit_count() <= 5:
                duplicates.append(dict(id=a["id"], match="Có thể giống bố cục"))
    return db.put(
        "assets",
        dict(
            name=name,
            kind=EXT[ext],
            sha=sha,
            size=len(data),
            rights=rights,
            source=source,
            client=client,
            brand=brand,
            text=extracted,
            meta=meta,
            duplicates=duplicates[:10],
            internal=internal,
        ),
        project=project,
    )


def safe_cell(v):
    s = str(v) if not isinstance(v, (int, float)) else v
    return "'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s


def export(ext, title, rows):
    import csv, io

    if not rows:
        rows = [{"Trạng thái": "Chưa có dữ liệu"}]
    fields = list(dict.fromkeys(k for row in rows for k in row))
    data = [fields] + [
        [
            safe_cell(
                dump(x[k])
                if isinstance(x.get(k), (dict, list))
                else x.get(k, "")
                if x.get(k) != None
                else "Chưa có dữ liệu"
            )
            for k in fields
        ]
        for x in rows
    ]
    out = BytesIO()
    if ext == "csv":
        s = io.StringIO()
        csv.writer(s).writerows(data)
        return s.getvalue().encode("utf-8-sig")
    if ext == "xlsx":
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill, Alignment
        from openpyxl.utils import get_column_letter

        w = Workbook()
        sheet = w.active
        sheet.title = "Báo cáo"
        sheet.freeze_panes = "B2"
        for row in data:
            sheet.append(row)
        sheet.auto_filter.ref = sheet.dimensions
        for i, col in enumerate(sheet.iter_cols(), 1):
            sheet.column_dimensions[get_column_letter(i)].width = max(
                16, min(65, max(len(str(x.value)) for x in col) + 4)
            )
            for cell in col:
                cell.alignment = Alignment(wrap_text=True, vertical="top")
                if cell.row == 1:
                    cell.fill = PatternFill("solid", fgColor="732740")
                    cell.font = Font(color="FFFFFF", bold=True)
        w.save(out)
    elif ext == "docx":
        from docx import Document

        doc = Document()
        doc.add_heading(title, 0)
        for i, row in enumerate(data[1:], 1):
            doc.add_heading(str(i), 2)
            for k, v in zip(fields, row):
                doc.add_paragraph(k + " · " + str(v))
        doc.save(out)
    elif ext == "pptx":
        from pptx import Presentation
        from pptx.util import Pt

        pres = Presentation()
        for row in data[1:]:
            s = "\n".join(k + " · " + str(v) for k, v in zip(fields, row))
            for start in range(0, len(s), 430):
                slide = pres.slides.add_slide(pres.slide_layouts[1])
                slide.shapes.title.text = title[:56]
                frame = slide.placeholders[1].text_frame
                frame.text = s[start : start + 430]
                for paragraph in frame.paragraphs:
                    paragraph.font.size = Pt(17)
        pres.save(out)
    elif ext == "pdf":
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

        pdfmetrics.registerFont(TTFont("Sang", str(ROOT / "web/font4.ttf")))
        normal = ParagraphStyle("normal", fontName="Sang", fontSize=10, leading=15)
        head = ParagraphStyle("title", fontName="Sang", fontSize=19, leading=24, textColor="#742541")
        story = [Paragraph(html.escape(title), head), Spacer(1, 15)]
        for row in data[1:]:
            for k, v in zip(fields, row):
                story.append(Paragraph(html.escape(k + " · " + str(v)).replace("\n", "<br/>"), normal))
            story.append(Spacer(1, 14))
        SimpleDocTemplate(out).build(story)
    else:
        raise Problem("Định dạng không khả dụng")
    return out.getvalue()


def design(title, caption):
    from textwrap import wrap

    lines = wrap(title, 23)[:3]
    subtitle = wrap(caption, 46)[:5]

    def labels(lines, y, size, gap):
        return "".join(
            f'<text x="82" y="{y + i * gap}" font-family="sans-serif" font-size="{size}" fill="#691c38">{html.escape(s)}</text>'
            for i, s in enumerate(lines)
        )

    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1350" width="1080" height="1350"><rect width="1080" height="1350" fill="#f8ecdc"/><rect x="47" y="45" width="986" height="1260" rx="54" fill="#fffdf7"/><path d="M47 99Q47 45 101 45H979Q1033 45 1033 99V500Q530 810 47 500Z" fill="#711d3d"/><g transform="translate(540 328)" fill="#ffdfc0">'
        + "".join(f'<ellipse cy="-116" rx="84" ry="111" transform="rotate({i * 45})"/>' for i in range(8))
        + '</g><circle cx="540" cy="328" r="80" fill="#fa9891"/>'
        + labels(lines, 745, 68, 82)
        + labels(subtitle, 1010, 34, 49)
        + "</svg>"
    ).encode()


def model(dims):
    check(
        isinstance(dims, list) and len(dims) == 3 and all(0 < dec(v) <= 400 for v in dims),
        "Cần kích thước mm từ 0 đến 400",
    )
    with tempfile.TemporaryDirectory() as folder:
        f = Path(folder)
        src = ("// Khối kiểm kích thước, mm\ncube([" + ",".join(map(str, dims)) + "]);\n").encode()
        (f / "part.scad").write_bytes(src)
        cmd(["openscad", "--export-format", "binstl", "-o", str(f / "part.stl"), str(f / "part.scad")])
        b = (f / "part.stl").read_bytes()
        check(len(b) > 84 and struct.unpack_from("<I", b, 80)[0] * 50 + 84 == len(b), "STL không hợp lệ")
        return [("part.scad", src), ("part.stl", b)]


def render(clips, scenes, ratio="9:16", cta="", logo=None):
    import shutil

    w, h = {"9:16": (720, 1280), "16:9": (1280, 720), "1:1": (900, 900), "4:5": (800, 1000)}[ratio]
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        length = 0
        subs = []
        timeline = []
        parts = []
        font = folder / "font.ttf"
        shutil.copy(ROOT / "web/font4.ttf", font)

        def stamp(t):
            ms = round(t * 1000)
            return "%02d:%02d:%02d,%03d" % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)

        check(0 < len(scenes) <= 40, "Cần 1–40 cảnh")
        for i, s in enumerate(scenes):
            asset = clips[s["file"]]
            meta = probe(asset)
            start = float(dec(s.get("start", 0)))
            stop = float(dec(s.get("end", round(meta["duration"], 3))))
            check(
                0 <= start < stop <= meta["duration"] + 0.02
                and 0.2 <= stop - start
                and length + stop - start <= 900,
                "Mốc cắt không hợp lệ",
            )
            duration = stop - start
            end = length + duration
            caption = text(s.get("caption", ""), 140, True)
            check(
                all(len(l) <= 38 for l in caption.splitlines()) and len(caption.splitlines()) <= 3,
                "Phụ đề quá rộng, tối đa 38 ký tự mỗi dòng, 3 dòng",
            )
            ff = [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-y",
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov,matroska,webm",
                "-ss",
                str(start),
                "-t",
                str(duration),
                "-i",
                str(asset),
            ]
            if not meta["audio"]:
                ff += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
            vf = f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0x211b27,fps=25,setsar=1"
            for j, txt in enumerate((caption, cta if i == len(scenes) - 1 else "")):
                if not txt:
                    continue
                label = folder / f"c{j}.txt"
                label.write_text(txt)
                vf += f",drawtext=fontfile={font}:textfile={label}:expansion=none:fontsize={int(w * 0.036)}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=9:x=(w-tw)/2:y=h*{0.83 if j == 0 else 0.12}"
            if caption:
                subs.append(f"{len(subs) + 1}\n{stamp(length)} --> {stamp(end)}\n{caption}\n")
            vf += ",format=yuv420p"
            if logo:
                idx = 1 if meta["audio"] else 2
                ff += [
                    "-i",
                    str(logo),
                    "-filter_complex",
                    f"[0:v]{vf}[v];[{idx}:v]scale={w // 7}:-1[l];[v][l]overlay=W-w-22:22[out]",
                    "-map",
                    "[out]",
                ]
            else:
                ff += ["-map", "0:v:0", "-vf", vf]
            part = folder / f"{i}.mp4"
            ff += [
                "-map",
                "0:a:0" if meta["audio"] else "1:a:0",
                "-af",
                "aresample=48000,apad",
                "-ac",
                "2",
                "-t",
                str(duration),
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-preset",
                "veryfast",
                "-crf",
                "21",
                "-c:a",
                "aac",
                str(part),
            ]
            cmd(ff, 300)
            parts.append("file '" + part.name + "'")
            timeline.append(dict(s, scene=i + 1, output_start=length, output_end=end))
            length = end
        listing = folder / "list.txt"
        listing.write_text("\n".join(parts))
        out = folder / "final.mp4"
        jpg = folder / "thumbnail.jpg"
        cmd(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "concat",
                "-safe",
                "1",
                "-i",
                str(listing),
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(out),
            ],
            120,
        )
        info = probe(out)
        check(
            (info["width"], info["height"]) == (w, h)
            and abs(info["duration"] - length) < 0.3 + 0.05 * len(parts),
            "Sai tỷ lệ hoặc thời lượng",
        )
        qc = subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-hide_banner",
                "-xerror",
                "-i",
                str(out),
                "-vf",
                "blackdetect=d=0.5:pix_th=0.10",
                "-f",
                "null",
                "-",
            ],
            stderr=subprocess.PIPE,
            timeout=300,
        )
        errors = [
            l.split("]")[-1].strip()
            for l in qc.stderr.decode(errors="replace").splitlines()
            if "black_start:" in l
        ]
        check(qc.returncode == 0 and not errors, "Lỗi giải mã hoặc cảnh đen · " + str(errors[:5]))
        cmd(["ffmpeg", "-v", "error", "-i", str(out), "-frames:v", "1", str(jpg)])
        return [
            ("final.mp4", out.read_bytes()),
            ("thumbnail.jpg", jpg.read_bytes()),
            ("timeline.json", dump(dict(scenes=timeline, qc=info, cta=cta)).encode()),
        ] + ([("subtitle.srt", "\n".join(subs).encode())] if subs else [])


def archive(db, project):
    p = db.get("projects", project)
    stream = BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("project.json", dump(p))
        for k in (
            "tasks",
            "sources",
            "reviews",
            "approvals",
            "reports",
            "messages",
            "content",
            "deliverables",
            "meetings",
        ):
            z.writestr(k + ".json", dump(db.all(k, project)))
        for x in db.all("assets", project):
            check(verify(db, x["id"]), "Thiếu tệp " + x["name"])
            z.writestr(
                "assets/" + x["id"] + "-" + x["name"].replace("\\", "_"), path(db.s, x["sha"]).read_bytes()
            )
    return stream.getvalue()


def approved_archive(db, project):
    """Only immutable files from the exact revision signed off by this CEO."""
    db.ceo()
    p = db.get("projects", project)
    ok = {(a["task"], a["version"]) for a in db.all("approvals", project) if a.get("decision") == "approve"}
    items = []
    stream = BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
        for t in db.all("tasks", project):
            if t["status"] != "COMPLETED" or (t["id"], t["version"]) not in ok:
                continue
            check(
                len(t["output_files"]) == len(t["evidence"]) and t["quality_score"] >= 90,
                "Chưa đủ bằng chứng",
            )
            for i, sha in zip(t["output_files"], t["evidence"]):
                a = db.get("assets", i)
                check(
                    a["project"] == project and a["sha"] == sha and a["internal"] and verify(db, i),
                    "Tệp đã thay đổi, cần kiểm tra lại",
                    409,
                )
                name = str(len(items) + 1).zfill(3) + "-" + re.sub(r"[^\w. -]", "_", a["name"])
                z.writestr(name, path(db.s, sha).read_bytes())
                items.append(
                    dict(name=name, sha256=sha, task=t["title"], version=t["version"], bytes=a["size"])
                )
        check(items, "Chưa có tệp phiên bản hiện tại được CEO phê duyệt")
        z.writestr("manifest.json", dump(dict(project=p["title"], files=items)))
    return stream.getvalue()
