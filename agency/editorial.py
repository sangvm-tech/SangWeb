"""Plan, draft and audit posts in the same workspace as their source materials."""

from .core import *
from . import flow, files
from io import BytesIO
from collections import Counter


def rules(p):
    return "dreame" in norm(p["title"] + " " + p["brief"])


def inspect_post(body, discussion):
    errors = []
    if not 0 < len(body.split()) < 180:
        errors.append("Bài DREAME cần 1–179 từ")
    if (
        not 3 <= len(discussion) <= 5
        or len(set(norm(q) for q in discussion)) != len(discussion)
        or any(len(q.strip()) < 6 for q in discussion)
    ):
        errors.append("Cần 3–5 gợi ý thảo luận riêng biệt")
    return errors


def asset(db, project, k):
    a = db.get("assets", k)
    check(
        a["project"] == project and a["kind"] == "image" and a["rights"] and files.verify(db, k),
        "Cần ảnh cùng dự án đã xác nhận quyền sử dụng",
        403,
    )
    return a


def queue_posts(db, d):
    db.ceo()
    p = db.get("projects", d["project"])
    check(p["state"] == "active", "Tiếp tục dự án trước khi giao viết bài")
    wanted = d["slots"]
    check(
        isinstance(wanted, list) and 1 <= len(wanted) <= 25 and len(set(wanted)) == len(wanted),
        "Mỗi đợt chọn 1–25 mục khác nhau",
    )
    entries = [db.get("content", k) for k in wanted]
    check(
        all(
            e["project"] == p["id"] and not e.get("task") and e.get("status") == "planned" for e in entries
        ),
        "Chỉ nhận mục kế hoạch chưa được giao trong dự án",
        409,
    )
    result = []
    for e in entries:
        if e.get("asset"):
            asset(db, p["id"], e["asset"])
        target = (
            "Viết một bài tiếng Việt cho "
            + e["title"][:110]
            + ". Góc "
            + e.get("angle", "")[:80]
            + ". Kênh "
            + e.get("platform", "")[:60]
            + ". Không giả danh khách hoặc tự bịa trải nghiệm, thông số. Ghi rõ quan hệ thương mại nếu có."
        )
        n = dict(
            agent=23,
            type="Generate Content",
            key=uid(),
            title=e["title"][:190],
            expected=target,
            deps=[],
            deadline=e.get("date"),
            slot=e["id"],
        )
        t = flow.add_task(db, p, n, {n["key"]: uid()}, True)
        result.append(t["id"])
        db.put("content", dict(e, task=t["id"], status="queued", author=23, reviewer=t["reviewer"]))
    flow.advance(db, p)
    return dict(tasks=result)


def package(db, project, entries=None):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
    from openpyxl.utils import get_column_letter

    p = db.get("projects", project)
    if entries is None:
        entries = db.all("content", project)
    check(entries, "Chưa có lịch nội dung")
    book = Workbook()
    book.remove(book.active)

    def sheet(title, rows, widths):
        tab = book.create_sheet(title)
        for r in rows:
            tab.append([files.safe_cell(x) if x != None else "" for x in r])
        tab.freeze_panes = "B2"
        tab.auto_filter.ref = tab.dimensions
        for i, w in enumerate(widths, 1):
            tab.column_dimensions[get_column_letter(i)].width = w
        for i, cells in enumerate(tab.iter_rows()):
            tab.row_dimensions[i + 1].height = 30 if not i else 56
            for c in cells:
                c.alignment = Alignment(vertical="center", wrap_text=True)
                c.font = Font(name="Arial", size=11, bold=not i, color="FFFFFF" if not i else "24203D")
                c.fill = PatternFill(
                    "solid", fgColor="573AB7" if not i else ("F2F0FF" if i % 2 else "FAFAFE")
                )

    posts = [e for e in entries if e.get("status") != "monitor"]
    groups = Counter(
        (e.get("model") or p["title"], e.get("phase") or "—", e.get("angle") or "—") for e in posts
    )
    sheet(
        "Overall Content Plan",
        [["Sản phẩm / dự án", "Phase", "Góc tiếp cận", "Số mục"]] + [[*k, v] for k, v in groups.items()],
        [42, 13, 42, 15],
    )
    sheet(
        "Content Detail",
        [["Ngày", "Tiêu đề", "Kênh", "Góc tiếp cận", "Nội dung", "Thảo luận", "Mã ảnh", "Trạng thái"]]
        + [
            [
                date.fromisoformat(e["date"]).strftime("%d/%m/%Y") if e.get("date") else "",
                e["title"],
                e.get("platform"),
                e.get("angle"),
                e.get("body"),
                "\n".join(e.get("discussion", [])),
                e.get("asset"),
                e.get("status"),
            ]
            for e in posts
        ],
        [17, 38, 22, 32, 74, 50, 28, 20],
    )
    counts = Counter(e.get("date") or "" for e in posts)
    sheet(
        "Lịch triển khai",
        [["Ngày", "Số bài", "Hoạt động"]]
        + [
            [
                date.fromisoformat(k).strftime("%d/%m/%Y") if k else "Chưa đặt",
                counts[k],
                "Lên kế hoạch" if counts[k] else "Theo dõi",
            ]
            for k in sorted({e.get("date") or "" for e in entries})
        ],
        [20, 15, 38],
    )
    sheet(
        "Báo cáo",
        [["Dự án", "Trạng thái làm việc", "Số mục", "Ghi chú"]]
        + [
            [p["title"], state, v, "Kế hoạch nội bộ. Chưa ghi nhận xuất bản."]
            for state, v in Counter(e.get("status") or "draft" for e in posts).items()
        ],
        [38, 26, 18, 55],
    )
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()
